-- Supabase rejects a DELETE without WHERE on calls that come through the API, so Reset on /ops failed with
-- "DELETE requires a WHERE clause".

create or replace function reset_live_data() returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from zone_history where true;
  delete from campaigns where true;
  delete from partner_estimates where true;
  delete from consent_log where true;
  delete from profiles where true;
  delete from quest_offers where true;
  delete from quests where true;
  delete from alerts where true;
  delete from taps where true;
  delete from bands where true;
  delete from sim_history where true;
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
