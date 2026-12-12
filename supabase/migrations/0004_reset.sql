-- Reset of live data, kept apart from the static venue data.
--
-- LIVE data (wiped by a reset):   taps, bands, quests, quest_offers, alerts, sim_history,
--                                 and the live numbers in zone_state and sim_state.
-- STATIC data (never touched):    locations, entities (stands, partners), events, zones, scenario,
--                                 game_config, ops_config (the passcode), sim_host (the lock).
--
-- reset_live_data() has no passcode check, so it is NOT granted to the browser: run it from the SQL
-- editor (`select reset_live_data();`). The app's Reset button and `npm run db:reset` call ops_reset(passcode).

-- Bumped on every reset so the sim host notices, even when the clock barely moved.
alter table sim_state add column epoch int not null default 0;

create function reset_live_data() returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from quest_offers;
  delete from quests;
  delete from alerts;
  delete from taps;
  delete from bands;
  delete from sim_history;
  update zone_state zs set
    occupancy = round(z.capacity * case when z.zone_id = s.headliner_zone then 0.92
                                        when z.zone_id = s.quiet_zone then 0.22 else 0.45 end),
    wait_min = case when z.kind = 'bar' then 4 else 1 end,
    forecast_wait_10 = case when z.kind = 'bar' then 5 else 1 end,
    queue_len = case when z.kind = 'bar' then round(4 * coalesce(z.service_rate, 0)) else 0 end,
    flag = 'none', confidence = 0, audience_taps = 0, updated_at = now()
   from zones z where z.zone_id = zs.zone_id;
  update sim_state set clock = s.start_clock, speed = 1, running = true, emergency = null,
         people_moved = 0, queue_min_saved = 0, epoch = epoch + 1 where id = 1;
end $$;

create or replace function ops_reset(p_passcode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  perform reset_live_data();
end $$;

-- New functions are executable by anon on Supabase by default: keep this one private.
revoke execute on function reset_live_data() from public, anon, authenticated;

-- The snapshot now also reports the reset counter.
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
                 from quests q where q.quest_id in (select quest_id from quests order by created_at desc limit 30)),
    'offers', (select coalesce(jsonb_agg(offer_json(o)), '[]') from quest_offers o
                where p_band is not null and o.band_id = p_band and o.shown_at > now() - interval '30 minutes'),
    'bands', (select coalesce(jsonb_object_agg(b.band_id, jsonb_build_object(
                'band_id', b.band_id, 'hype_level', b.hype_level, 'last_interrupt_at', ms(b.last_interrupt_at),
                -- rewards are pending until the destination tap is confirmed (spec 9)
                'credit_lei', coalesce((select sum(qq.reward_lei) from quest_offers o join quests qq using (quest_id)
                                         where o.band_id = b.band_id and o.state = 'completed'), 0),
                'pending_lei', coalesce((select sum(qq.reward_lei) from quest_offers o join quests qq using (quest_id)
                                          where o.band_id = b.band_id and o.state = 'accepted'
                                            and o.deadline_at >= now()), 0))), '{}')
                from bands b where p_band is not null and b.band_id = p_band)
  )
$$;

