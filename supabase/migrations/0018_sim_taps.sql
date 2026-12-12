-- The simulation runs from /admin and only sends taps; /ops works the crowd numbers out from them.
-- One row per place per batch: `taps` simulated taps arrived there.

create table sim_taps (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  entity_id text not null,
  taps int not null check (taps >= 0)
);
create index sim_taps_latest on sim_taps (entity_id, id desc);
alter table sim_taps enable row level security;
revoke all on sim_taps from anon, authenticated;

-- which admin tab is sending: a second one is refused for 5 seconds after the last batch
alter table sim_state add column feeder_tab text, add column feeder_at timestamptz;

create function sim_feed(p_passcode text, p_tab_id text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v sim_state; x record;
begin
  perform ops_check(p_passcode);
  select * into v from sim_state where id = 1 for update;
  if v.feeder_tab <> p_tab_id and v.feeder_at > now() - interval '5 seconds' then
    return jsonb_build_object('ok', false, 'reason', 'other_feeder');
  end if;
  update sim_state set feeder_tab = p_tab_id, feeder_at = now() where id = 1;
  if not v.running or not p_payload ? 'taps' then
    return jsonb_build_object('ok', true);
  end if;

  update sim_state set clock = (p_payload ->> 'clock')::real,
         people_moved = (p_payload #>> '{impact,people_moved}')::real,
         queue_min_saved = (p_payload #>> '{impact,queue_min_saved}')::real
   where id = 1;

  insert into sim_taps (entity_id, taps) select t.key, t.value::int from jsonb_each_text(p_payload -> 'taps') t;
  delete from sim_taps where at < now() - interval '2 minutes';

  if jsonb_typeof(p_payload -> 'history') = 'object' then
    insert into sim_history (clock, actual, forecast_no_quest)
    values ((p_payload #>> '{history,clock}')::real, (p_payload #>> '{history,actual}')::real,
            (p_payload #>> '{history,forecast_no_quest}')::real);
    delete from sim_history where id < (select max(id) - 300 from sim_history);
  end if;

  -- simulated fans following a quest
  for x in select * from jsonb_to_recordset(p_payload -> 'quest_progress')
      as t(quest_id uuid, sim_accepts_delta int, sim_completed_delta int) loop
    update quests set
      sim_accepts = least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)),
      sim_completed = least(sim_completed + x.sim_completed_delta,
                            least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)))
     where quest_id = x.quest_id and status = 'approved';
  end loop;

  return jsonb_build_object('ok', true);
end $$;

-- the latest batch for each place
create function sim_counts(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_object_agg(k.entity_id, k.taps), '{}')
            from (select distinct on (entity_id) entity_id, taps from sim_taps order by entity_id, id desc) k);
end $$;

revoke execute on function sim_feed(text, text, jsonb), sim_counts(text) from public, anon, authenticated;
grant execute on function sim_feed(text, text, jsonb), sim_counts(text) to anon, authenticated;

-- The simulation is stopped until START is pressed on /admin.
update sim_state set running = false where id = 1;

-- a reset also empties the simulated taps
CREATE OR REPLACE FUNCTION public.reset_live_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from entity_history where true;
  delete from campaigns where true;
  delete from partner_estimates where true;
  delete from consent_log where true;
  delete from profiles where true;
  delete from quest_offers where true;
  delete from quests where true;
  delete from alerts where true;
  delete from taps where true;
  delete from sim_taps where true;
  delete from bands where true;
  delete from sim_history where true;
  update entity_state zs set
    occupancy = round(z.capacity * case when z.id = s.headliner_entity then 0.92
                                        when z.id = s.quiet_entity then 0.22 else coalesce(z.idle_fill, 0.45) end),
    wait_min = case when z.kind = 'bar' then 4 else 1 end,
    forecast_wait_10 = case when z.kind = 'bar' then 5 else 1 end,
    queue_len = case when z.kind = 'bar' then round(4 * coalesce(z.service_rate, 0)) else 0 end,
    flag = 'none', confidence = 0, audience_taps = 0, updated_at = now()
   from entities z where z.id = zs.entity_id;
  update sim_state set clock = s.start_clock, speed = 1, running = true, emergency = null,
         people_moved = 0, queue_min_saved = 0, epoch = epoch + 1 where id = 1;
  perform restore_demo();
end $function$
;
