-- Row Level Security, grants and Realtime.
-- The anonymous key can only: read public game state, call tap() / respond_to_offer() /
-- live_snapshot(), and call the PIN-protected ops functions. Nobody writes tables directly.

alter table locations    enable row level security;
alter table entities     enable row level security;
alter table events       enable row level security;
alter table zones        enable row level security;
alter table scenario     enable row level security;
alter table game_config  enable row level security;
alter table sim_state    enable row level security;
alter table sim_host     enable row level security;
alter table ops_config   enable row level security;
alter table zone_state   enable row level security;
alter table bands        enable row level security;
alter table taps         enable row level security;
alter table quests       enable row level security;
alter table quest_offers enable row level security;
alter table alerts       enable row level security;
alter table sim_history  enable row level security;

-- Public, read-only. (taps, bands, quest_offers, sim_host, ops_config, game_config have no policies.)
create policy read_all on locations   for select to anon, authenticated using (true);
create policy read_all on entities    for select to anon, authenticated using (true);
create policy read_all on events      for select to anon, authenticated using (true);
create policy read_all on zones       for select to anon, authenticated using (true);
create policy read_all on scenario    for select to anon, authenticated using (true);
create policy read_all on sim_state   for select to anon, authenticated using (true);
create policy read_all on zone_state  for select to anon, authenticated using (true);
create policy read_all on quests      for select to anon, authenticated using (true);
create policy read_all on alerts      for select to anon, authenticated using (true);
create policy read_all on sim_history for select to anon, authenticated using (true);

-- Defence in depth: no direct writes, even if a policy is added by mistake later.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on sim_host, ops_config, game_config, bands, taps, quest_offers from anon, authenticated;

-- Functions: nothing is callable by default; grant exactly what the app needs.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function tap(text, text, text, text, text)  to anon, authenticated;
grant execute on function respond_to_offer(uuid, boolean)    to anon, authenticated;
grant execute on function live_snapshot(text)                to anon, authenticated;
grant execute on function ops_verify(text)                   to anon, authenticated;
grant execute on function approve_quest(text, uuid)          to anon, authenticated;
grant execute on function reject_quest(text, uuid)           to anon, authenticated;
grant execute on function end_quest(text, uuid)              to anon, authenticated;
grant execute on function set_emergency(text, text)          to anon, authenticated;
grant execute on function set_speed(text, int)               to anon, authenticated;
grant execute on function set_running(text, boolean)         to anon, authenticated;
grant execute on function reset_scenario(text)               to anon, authenticated;
grant execute on function claim_sim_host(text, text, boolean) to anon, authenticated;
grant execute on function sim_publish(uuid, jsonb)           to anon, authenticated;
-- set_ops_pin() stays private: run it from the SQL editor.

-- Realtime: only non-sensitive live tables. Phones do not subscribe (they poll live_snapshot).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table zone_state, quests, alerts, sim_state;
  end if;
end $$;
