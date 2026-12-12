-- Promoted = pushed to a screen: a 10 minute LED slot and a one-time pop-up in the app. Otherwise a
-- campaign is only active. The slot's end is kept on the launched quest (partner.promo_until).

CREATE OR REPLACE FUNCTION public.partner_tick(p_passcode text, p_tab_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h sim_host; c campaigns; bar record; q quests; v_accepts int; v_walk int; v_ok boolean; v_name text;
        v_emergency boolean; v_clock real; v_want jsonb;
        v_on uuid[];
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then return; end if;
  select emergency is not null, clock into v_emergency, v_clock from sim_state where id = 1;

  -- the campaign's cap ends it
  update campaigns k set status = 'closed'
   where k.status = 'live' and k.cap <= (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id);

  -- where each campaign should be live right now: a crowded place (never a no-quest entity), a short walk
  -- from a stand with room. A launched quest holds a little longer (70%) so it does not flicker.
  select coalesce(jsonb_agg(w), '[]') into v_want from (

    select k.campaign_id, z.id as from_entity, k.stand_id, partner_walk_min(z.id, k.stand_id) as walk
      from campaigns k
      join entities z on z.quest_allowed and z.id <> k.stand_id
      join entity_state s on s.entity_id = z.id
      left join quests e on e.campaign_id = k.campaign_id and e.from_entity = z.id and e.status = 'approved'
     where k.status = 'live' and not v_emergency
       and (entity_fill(z.id) >= case when e.quest_id is null then 0.8 else 0.7 end - 0.0001
            or s.wait_min >= case when e.quest_id is null then 12 else 10.5 end
            or s.flag = 'bottleneck')
       and partner_walk_min(z.id, k.stand_id) <= 5
       and entity_fill(k.stand_id) < case when e.quest_id is null then 0.6 else 0.7 end - 0.0001
       and not exists (select 1 from partner_near_entities(k.stand_id) n where n <> z.id and entity_fill(n) >= 0.8)
  ) w;

  -- the campaigns already on screen before this tick
  v_on := array(select distinct campaign_id from quests where campaign_id is not null and status = 'approved');

  update quest_offers set state = 'expired' where state = 'shown' and quest_id in (
    select pq.quest_id from quests pq where pq.campaign_id is not null and pq.status = 'approved'
       and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
                        where w.campaign_id = pq.campaign_id and w.from_entity = pq.from_entity));
  update quests pq set status = 'closed_expired', closed_reason = 'paused', closed_at = now()
   where pq.campaign_id is not null and pq.status = 'approved'
     and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
                      where w.campaign_id = pq.campaign_id and w.from_entity = pq.from_entity);

  -- relaunching reopens the same record: one per campaign and place, however often the crowd moves
  update quests pq set status = 'approved', closed_reason = null, closed_at = null, expires_at = now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
   where pq.campaign_id = w.campaign_id and pq.from_entity = w.from_entity and pq.status <> 'approved'
     and pq.quest_id = (select x.quest_id from quests x where x.campaign_id = w.campaign_id and x.from_entity = w.from_entity
                          order by x.created_at desc, x.quest_id limit 1)
     and not exists (select 1 from quests y where y.campaign_id = w.campaign_id and y.from_entity = w.from_entity and y.status = 'approved');

  insert into quests (from_entity, to_entity, campaign_id, partner, title, body, copy, window_min, cap, status, risk_tier, expires_at)
  select w.from_entity, w.stand_id, k.campaign_id,
         jsonb_build_object('name', en.name, 'demo', k.demo, 'reward', k.brief -> 'reward', 'disclaimer', jsonb_build_object(
           'en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         1000000, 'approved', 'low', now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text, stand_id text, walk int)
    join campaigns k using (campaign_id)
    join entities en on en.id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_entity = w.from_entity);

  -- a promotion is one 10 minute slot: it starts when a campaign with nothing on screen is switched on,
  -- and not again while the last slot is still running
  with k as (
    select campaign_id, max((partner ->> 'promo_until')::bigint) as last from quests
     where campaign_id in (select campaign_id from quests where campaign_id is not null and status = 'approved')
     group by campaign_id)
  update quests pq set partner = pq.partner || jsonb_build_object('promo_until',
           case when k.last > ms(now()) or (k.last is not null and pq.campaign_id = any(v_on)) then k.last
                else ms(now() + interval '10 minutes') end)
    from k where pq.campaign_id = k.campaign_id;

  perform demo_fans_step();

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from entity_history where clock > v_clock - 1) then
    insert into entity_history (entity_id, clock, fill, wait_min)
    select s.entity_id, v_clock, entity_fill(s.entity_id), s.wait_min from entity_state s;
    delete from entity_history where clock < v_clock - 120;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.partner_pop(p_band_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_band uuid := p_band_id::uuid; v_entity text; v_open jsonb; v_entities text[];
begin
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at)) into v_open
    from quest_offers o join quests q using (quest_id) join campaigns c using (campaign_id)
    join profiles p on p.band_id = o.band_id
   where c.status = 'live' and o.band_id = v_band and o.state = 'shown' and o.expires_at > now() and q.status = 'approved'
     and partner_eligible(p, c.interests, c.language)
   order by o.shown_at desc limit 1;
  if v_open is not null then return v_open; end if;
  v_entity := partner_last_entity(v_band);
  if v_entity is null then return null; end if;
  -- near: at the crowded bar or within 150 m of it; never from a no-quest entity
  v_entities := array(select distinct q.from_entity from quests q
                     join entities bar on bar.id = q.from_entity
                     join entities me on me.id = v_entity and me.quest_allowed
                    where q.campaign_id is not null and q.status = 'approved'
                      and (q.partner ->> 'promo_until')::bigint > ms(now())
                      and partner_metres(me.lat, me.lng, bar.lat, bar.lng) <= 150);
  return partner_offer(v_band, v_entities);
end $function$
;

create or replace function partner_campaign_json(c campaigns) returns jsonb
language sql stable set search_path = public as $$
  with live as (
    select count(o.offer_id)::int as offered, count(o.accepted_at)::int as accepted,
           count(*) filter (where o.state = 'declined')::int as declined, count(o.completed_at)::int as completed
      from quests q join quest_offers o using (quest_id) where q.campaign_id = c.campaign_id
  ), past as (
    select coalesce(sum(offered), 0)::int as offered, coalesce(sum(accepted), 0)::int as accepted,
           coalesce(sum(declined), 0)::int as declined, coalesce(sum(completed), 0)::int as completed
      from campaign_history where campaign_id = c.campaign_id
  ), total as (
    select live.offered + past.offered as offered, live.accepted + past.accepted as accepted,
           live.declined + past.declined as declined, live.completed + past.completed as completed from live, past
  ), seed as (select salt || c.campaign_id as s from partner_secret)
  select c.brief || jsonb_build_object(
    'campaign_id', c.campaign_id, 'partner_id', c.partner_id, 'status', c.status,
    'demo', c.demo, 'created_at', ms(c.created_at),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('label', to_char(h.day, 'MM-DD') || ' ' || lpad(h.hour::text, 2, '0'),
                'offered', h.offered, 'completed', h.completed) order by h.day, (h.hour < 6), h.hour), '[]')
                from campaign_history h where h.campaign_id = c.campaign_id), 'approved_at', ms(c.approved_at),
    'launched', exists (select 1 from quests where campaign_id = c.campaign_id and status = 'approved'),
    'promoted', exists (select 1 from quests where campaign_id = c.campaign_id and status = 'approved'
                          and (partner ->> 'promo_until')::bigint > ms(now())),
    'results', (select jsonb_build_object(
      'offered', partner_count(offered, s || 'offered'), 'accepted', partner_count(accepted, s || 'accepted'),
      'declined', partner_count(declined, s || 'declined'), 'completed', partner_count(completed, s || 'completed'))
      from total, seed))
$$;
