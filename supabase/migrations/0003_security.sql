-- Row Level Security, grants and Realtime (spec section 10).
-- The anonymous key can: call tap / quest_accept / quest_decline, and read zone_state and quests.
-- Extras the screens need: public_snapshot() (emergency flag, clock, own band) and the
-- passcode-protected ops_* functions. Nobody writes tables directly.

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

-- The only public table reads (also what Realtime delivers). Everything else has no policy.
create policy read_all on zone_state for select to anon, authenticated using (true);
create policy read_all on quests     for select to anon, authenticated using (true);

-- Defence in depth: no direct writes, even if a policy is added by mistake later.
revoke all on all tables in schema public from anon, authenticated;
grant select on zone_state, quests to anon, authenticated;

-- Functions: nothing is callable by default; grant exactly what the app needs.
revoke execute on all functions in schema public from public, anon, authenticated;
-- spec calls
grant execute on function tap(text, text, text, text, text, text)  to anon, authenticated;
grant execute on function quest_accept(text, text)                  to anon, authenticated;
grant execute on function quest_decline(text, text)                 to anon, authenticated;
grant execute on function ops_approve(text, uuid)                   to anon, authenticated;
grant execute on function ops_close_quest(text, uuid, text)         to anon, authenticated;
grant execute on function sim_write_state(text, text, jsonb)        to anon, authenticated;
-- extras
grant execute on function public_snapshot(text)                     to anon, authenticated;
grant execute on function ops_snapshot(text, text)                  to anon, authenticated;
grant execute on function ops_verify(text)                          to anon, authenticated;
grant execute on function ops_claim_host(text, text, boolean)       to anon, authenticated;
grant execute on function ops_set_emergency(text, text)             to anon, authenticated;
grant execute on function ops_set_speed(text, int)                  to anon, authenticated;
grant execute on function ops_set_running(text, boolean)            to anon, authenticated;
grant execute on function ops_reset(text)                           to anon, authenticated;
-- set_ops_passcode() stays private: run it from the SQL editor.

-- Realtime: only non-sensitive live tables. Phones do not subscribe (they poll public_snapshot).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table zone_state, quests;
  end if;
end $$;
