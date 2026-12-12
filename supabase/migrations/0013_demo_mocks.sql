-- The demo set: invented fans, campaigns for the 15 brands and two earlier evenings. Reference data
-- (filled by seed.sql), copied into the live tables by restore_demo(), which every reset calls.

create table demo_fans (band_id uuid primary key, age_band text not null, interests text[] not null,
  language text not null, partner_offers boolean not null, zone_id text not null);
create table demo_campaigns (campaign_id uuid primary key, brief jsonb not null);
create table campaign_history (campaign_id uuid not null, day date not null, hour int not null,
  offered int not null, accepted int not null, declined int not null, completed int not null);
create table place_history (zone_id text not null, day date not null, hour int not null, fill real not null);
alter table campaigns add column demo boolean not null default false;

alter table demo_fans enable row level security;
alter table demo_campaigns enable row level security;
alter table campaign_history enable row level security;
alter table place_history enable row level security;
revoke all on demo_fans, demo_campaigns, campaign_history, place_history from anon, authenticated;

-- Only adds what is missing, so re-seeding never undoes a switch made during the demo.
create function restore_demo() returns void
language sql security definer set search_path = public as $$
  insert into profiles (band_id, age_band, interests, language, partner_offers)
  select band_id, age_band, interests, language, partner_offers from demo_fans
  on conflict (band_id) do nothing;
  insert into campaigns (campaign_id, partner_id, brief, stand_id, interests, language, cap, status, approved_at, demo)
  select campaign_id, md5(brief ->> 'stand_id')::uuid, brief, brief ->> 'stand_id',
         array(select jsonb_array_elements_text(brief -> 'interests')), brief ->> 'language', (brief ->> 'cap')::int,
         'live', now(), true
    from demo_campaigns
  on conflict (campaign_id) do nothing;
$$;

-- Simulated fans: a few are offered a quest each tick, six in ten accept, and seven in ten of those
-- walk to the stand (10 real seconds per walking minute). The others never arrive.
create function demo_fans_step() returns void
language plpgsql security definer set search_path = public as $$
declare f demo_fans; offer jsonb; o record; n int := 0; v_roll int;
begin
  if (select emergency from sim_state where id = 1) is not null then return; end if;

  for f in select d.* from demo_fans d join profiles p using (band_id)
            where p.partner_offers and exists (select 1 from quests q where q.campaign_id is not null
                                                 and q.status = 'approved' and q.from_zone = d.zone_id)
            order by md5(d.band_id::text) loop
    exit when n >= 5;
    insert into bands (band_id, source) values (f.band_id, 'sim') on conflict do nothing;
    offer := partner_offer(f.band_id, array[f.zone_id]);
    continue when offer is null;
    n := n + 1;
    v_roll := abs(hashtext(f.band_id::text || (offer #>> '{quest,campaign_id}'))::bigint) % 10;
    if v_roll < 6 then
      update quest_offers x set state = 'accepted', accepted_at = now(), deadline_at = now() + make_interval(mins => q.window_min)
        from quests q where q.quest_id = x.quest_id and x.offer_id = (offer ->> 'offer_id')::uuid;
      update quests set accepts = accepts + 1 where quest_id = (offer #>> '{quest,quest_id}')::uuid;
    else
      update quest_offers set state = 'declined' where offer_id = (offer ->> 'offer_id')::uuid;
      update quests set declined = declined + 1 where quest_id = (offer #>> '{quest,quest_id}')::uuid;
    end if;
  end loop;

  for o in select x.offer_id, q.quest_id, q.campaign_id
             from quest_offers x join quests q using (quest_id) join demo_fans d on d.band_id = x.band_id
            where x.state = 'accepted' and q.campaign_id is not null
              and x.accepted_at <= now() - make_interval(secs => partner_walk_min(q.from_zone, q.to_zone) * 10)
              and abs(hashtext('arrive' || x.band_id::text || q.campaign_id::text)::bigint) % 10 < 7 loop
    if exists (select 1 from campaigns k where k.campaign_id = o.campaign_id and k.status = 'live'
                and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
      update quest_offers set state = 'completed', completed_at = now() where offer_id = o.offer_id;
      update quests set completed = completed + 1 where quest_id = o.quest_id;
    else
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
    end if;
  end loop;
end $$;

revoke execute on function restore_demo(), demo_fans_step() from public, anon, authenticated;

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
    'results', (select jsonb_build_object(
      'offered', partner_count(offered, s || 'offered'), 'accepted', partner_count(accepted, s || 'accepted'),
      'declined', partner_count(declined, s || 'declined'), 'completed', partner_count(completed, s || 'completed'))
      from total, seed))
$$;

create or replace function partner_patterns(p_stand_id text, p_campaign_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('zone_id', s.zone_id, 'fill', zone_fill(s.zone_id), 'wait_min', s.wait_min,
    'past', (select coalesce(jsonb_agg(p.fill order by (p.hour < 6), p.hour), '[]') from place_history p
              where p.zone_id = s.zone_id and p.day = (select max(day) from place_history)),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'fill', h.fill, 'wait_min', h.wait_min)
                  order by h.clock), '[]') from zone_history h
                 where h.zone_id = s.zone_id and h.clock >= (select clock from sim_state where id = 1) - 30))
    order by s.zone_id), '[]')
    from campaigns c, zone_state s
   where c.campaign_id = p_campaign_id and c.stand_id = p_stand_id
     and s.zone_id in (select partner_near_zones(c.stand_id))
$$;

create or replace function partner_tick(p_passcode text, p_tab_id text) returns void
language plpgsql security definer set search_path = public as $$
declare h sim_host; c campaigns; bar record; q quests; v_accepts int; v_walk int; v_ok boolean; v_name text;
        v_emergency boolean; v_clock real;
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then return; end if;
  select emergency is not null, clock into v_emergency, v_clock from sim_state where id = 1;

  -- the campaign's cap ends it
  update campaigns k set status = 'closed'
   where k.status = 'live' and k.cap <= (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id);

  -- where each campaign should be live right now: a crowded place (never a no-quest zone), a short walk
  -- from a stand with room. A launched quest holds a little longer (70%) so it does not flicker.
  with want as (
    select k.campaign_id, z.zone_id as from_zone, k.stand_id, partner_walk_min(z.zone_id, k.stand_id) as walk
      from campaigns k
      join zones z on z.quest_allowed and z.zone_id <> k.stand_id
      join zone_state s on s.zone_id = z.zone_id
      left join quests e on e.campaign_id = k.campaign_id and e.from_zone = z.zone_id and e.status = 'approved'
     where k.status = 'live' and not v_emergency
       and (zone_fill(z.zone_id) >= case when e.quest_id is null then 0.8 else 0.7 end - 0.0001
            or s.wait_min >= case when e.quest_id is null then 12 else 10.5 end
            or s.flag = 'bottleneck')
       and partner_walk_min(z.zone_id, k.stand_id) <= 5
       and zone_fill(k.stand_id) < case when e.quest_id is null then 0.6 else 0.7 end - 0.0001
       and not exists (select 1 from partner_near_zones(k.stand_id) n where n <> z.zone_id and zone_fill(n) >= 0.8)
  ), paused as (
    update quests pq set status = 'closed_expired', closed_reason = 'paused', closed_at = now()
     where pq.campaign_id is not null and pq.status = 'approved'
       and not exists (select 1 from want w where w.campaign_id = pq.campaign_id and w.from_zone = pq.from_zone)
    returning pq.quest_id
  ), expired as (
    update quest_offers set state = 'expired' where state = 'shown' and quest_id in (select quest_id from paused)
  )
  insert into quests (from_zone, to_zone, campaign_id, partner, title, body, copy, window_min, cap, status, risk_tier, expires_at)
  select w.from_zone, w.stand_id, k.campaign_id,
         jsonb_build_object('name', en.name, 'demo', k.demo, 'reward', k.brief -> 'reward', 'disclaimer', jsonb_build_object(
           'en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         1000000, 'approved', 'low', now() + interval '1 day'
    from want w
    join campaigns k using (campaign_id)
    join entities en on en.public_id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_zone = w.from_zone and pq.status = 'approved');

  perform demo_fans_step();

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from zone_history where clock > v_clock - 1) then
    insert into zone_history (zone_id, clock, fill, wait_min)
    select s.zone_id, v_clock, zone_fill(s.zone_id), s.wait_min from zone_state s;
    delete from zone_history where clock < v_clock - 120;
  end if;
end $$;

create or replace function reset_live_data() returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from zone_history;
  delete from campaigns;
  delete from partner_estimates;
  delete from consent_log;
  delete from profiles;
  delete from quest_offers;
  delete from quests;
  delete from alerts;
  delete from taps;
  delete from bands;
  delete from sim_history;
  update zone_state zs set
    occupancy = round(z.capacity * case when z.zone_id = s.headliner_zone then 0.92
                                        when z.zone_id = s.quiet_zone then 0.22 else coalesce(z.idle_fill, 0.45) end),
    wait_min = case when z.kind = 'bar' then 4 else 1 end,
    forecast_wait_10 = case when z.kind = 'bar' then 5 else 1 end,
    queue_len = case when z.kind = 'bar' then round(4 * coalesce(z.service_rate, 0)) else 0 end,
    flag = 'none', confidence = 0, audience_taps = 0, updated_at = now()
   from zones z where z.zone_id = zs.zone_id;
  update sim_state set clock = s.start_clock, speed = 1, running = true, emergency = null,
         people_moved = 0, queue_min_saved = 0, epoch = epoch + 1 where id = 1;
  perform restore_demo();
end $$;
