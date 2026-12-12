-- Brands are permanent places with crowds, and any crowded place can launch a partner quest.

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
end $$;

create or replace function run_quest_lifecycle() returns void
language plpgsql set search_path = public as $$
declare q quests; cfg game_config;
begin
  select * into cfg from game_config where id = 1;
  for q in select * from quests where status = 'proposed' and expires_at < now() loop
    perform close_quest(q.quest_id, 'closed_expired', format('approval expired (%s min)', cfg.approval_s / 60));
  end loop;
  for q in select * from quests where status = 'approved' and campaign_id is null loop
    if zone_fill(q.to_zone) >= cfg.density_cap then
      perform close_quest(q.quest_id, 'closed_full', format('%s is full now', zone_name(q.to_zone)), 'warn');
    elsif q.accepts + q.sim_accepts >= q.cap then
      perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
    elsif q.expires_at < now() then
      perform close_quest(q.quest_id, 'closed_expired', 'time window ended');
    end if;
  end loop;
  update quest_offers set state = 'expired' where state = 'shown' and expires_at < now();
  update quest_offers set state = 'expired' where state = 'accepted' and deadline_at < now();
end $$;

create or replace function snapshot_core(p_band uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'server_now', ms(now()),
    'sim', (select jsonb_build_object('clock', clock, 'speed', speed, 'running', running, 'agents', agents, 'epoch', epoch)
              from sim_state where id = 1),
    'emergency', (select emergency from sim_state where id = 1),
    'zones', (select coalesce(jsonb_object_agg(zs.zone_id, jsonb_build_object(
                'zone_id', zs.zone_id, 'occupancy', zs.occupancy, 'queue_len', zs.queue_len,
                'wait_min', zs.wait_min, 'forecast_wait_10', zs.forecast_wait_10, 'flag', zs.flag,
                'confidence', zs.confidence, 'audience_taps', zs.audience_taps,
                'fill', zs.occupancy::real / nullif(z.capacity, 0))), '{}')
                from zone_state zs join zones z using (zone_id)),
    'quests', (select coalesce(jsonb_agg(quest_json(q) order by q.created_at), '[]')
                 from quests q where q.status in ('proposed', 'approved')
                    or q.quest_id in (select quest_id from quests where status not in ('proposed', 'approved')
                                        order by created_at desc limit 30)),
    'offers', (select coalesce(jsonb_agg(offer_json(o)), '[]') from quest_offers o
                where p_band is not null and o.band_id = p_band and o.shown_at > now() - interval '30 minutes'),
    'bands', (select coalesce(jsonb_object_agg(b.band_id, jsonb_build_object(
                'band_id', b.band_id, 'hype_level', b.hype_level, 'last_interrupt_at', ms(b.last_interrupt_at))), '{}')
                from bands b where p_band is not null and b.band_id = p_band)
  )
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
   where k.status = 'live' and k.cap <= (select coalesce(sum(accepts), 0) from quests where campaign_id = k.campaign_id);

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
         jsonb_build_object('name', en.name, 'reward', k.brief -> 'reward', 'disclaimer', jsonb_build_object(
           'en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         k.cap, 'approved', 'low', now() + interval '1 day'
    from want w
    join campaigns k using (campaign_id)
    join entities en on en.public_id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_zone = w.from_zone and pq.status = 'approved');

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from zone_history where clock > v_clock - 1) then
    insert into zone_history (zone_id, clock, fill, wait_min)
    select s.zone_id, v_clock, zone_fill(s.zone_id), s.wait_min from zone_state s;
    delete from zone_history where clock < v_clock - 120;
  end if;
end $$;
