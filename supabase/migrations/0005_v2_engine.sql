-- QUESTLINE v2 engine (src/engine/v2) next to the scripted v1 night.
--
--  * sim_state.scenario / engine: which demo night runs (NIBIRU or Beach, Please!) and with which
--    engine. v1 (the scripted night) only exists for NIBIRU. ops_set_mode() switches and restarts.
--  * quests.kind: substitute (another bar now) or time_shift (an activation now, the bar later).
--  * quests.created_clock / live_from_clock: sim-clock bookkeeping. The v2 engine plans in sim
--    minutes, so a quest's planned life and the "no new quest right after the last one" guard use
--    the sim clock, not wall time (at 10x speed 60 s of wall time is 10 sim minutes).
--  * sim_write_state accepts `close: [{quest_id, reason}]`, applied before new proposals in the
--    same transaction, so the engine can end a quest and open its replacement in one tick.
--  * Low risk (auto-approve) only for quests that move fewer than game_config.auto_approve_cap
--    people (50). The server downgrades a larger "low" proposal to medium.

alter table sim_state
  add column scenario    text not null default 'nibiru' check (scenario in ('nibiru', 'beach-please')),
  add column engine      text not null default 'v2' check (engine in ('v1', 'v2')),
  add column start_clock real,   -- set by ops_set_mode; null = scenario.start_clock (the NIBIRU night)
  add constraint sim_state_v1_nibiru_only check (engine = 'v2' or scenario = 'nibiru');

alter table game_config
  add column auto_approve_cap int not null default 50;  -- low risk only below this many people

alter table quests
  add column kind            text check (kind in ('substitute', 'time_shift')),  -- (extra) null for v1 quests
  add column created_clock   real,                                               -- (extra) sim clock at creation
  add column live_from_clock real;                                               -- (extra) sim clock when approved

create or replace function quest_json(q quests) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_zone', q.from_zone, 'to_zone', q.to_zone, 'reward_lei', q.reward_lei,
    'window_min', q.window_min, 'cap', q.cap, 'accepts', q.accepts + q.sim_accepts,
    'status', q.status, 'risk_tier', q.risk_tier, 'kind', q.kind, 'expires_at', ms(q.expires_at),
    'completed', q.completed + q.sim_completed, 'declined', q.declined,
    'created_at', ms(q.created_at), 'created_clock', q.created_clock, 'live_from_clock', q.live_from_clock,
    'closed_at', ms(q.closed_at), 'closed_reason', q.closed_reason)
$$;

create or replace function ops_approve(p_passcode text, p_quest_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q quests; cfg game_config;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  select * into q from quests where quest_id = p_quest_id for update;
  if not found or q.status <> 'proposed' then
    return jsonb_build_object('result', 'refused', 'reason', 'not_proposed');
  end if;
  if q.expires_at < now() then
    perform close_quest(q.quest_id, 'closed_expired', format('approval expired (%s min)', cfg.approval_s / 60));
    return jsonb_build_object('result', 'refused', 'reason', 'expired');
  end if;
  -- high risk is never approved; a destination at or above the density cap is refused (spec 7, 8)
  if q.risk_tier = 'high' or zone_fill(q.to_zone) >= cfg.density_cap
     or not (select quest_allowed from zones where zone_id = q.to_zone) then
    perform close_quest(q.quest_id, 'closed_by_ops',
                        format('blocked: %s above density cap', zone_name(q.to_zone)), 'critical');
    return jsonb_build_object('result', 'refused', 'reason', 'density');
  end if;
  update quests set status = 'approved', expires_at = now() + make_interval(secs => cfg.quest_duration_s),
         live_from_clock = (select clock from sim_state where id = 1)
   where quest_id = q.quest_id;
  perform add_alert('info', format('Ops approved quest: %s → %s', zone_name(q.from_zone), zone_name(q.to_zone)), q.quest_id);
  return jsonb_build_object('result', 'approved', 'quest_id', q.quest_id);
end $$;

-- One batched write per tick from the sim host. Payload:
--   { clock, impact:{people_moved,queue_min_saved}, zones:[{zone_id,occupancy,queue_len,wait_min,forecast_wait_10,flag,confidence}],
--     history:{clock,actual,forecast_no_quest}, quest_progress:[{quest_id,sim_accepts_delta,sim_completed_delta}],
--     close:[{quest_id,reason}],
--     proposals:[{from_zone,to_zone,reward_lei,title,body,copy,risk_tier,kind,window_min,cap,alert}], alerts:[{level,text}] }
create or replace function sim_write_state(p_passcode text, p_tab_id text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h sim_host; cfg game_config; x record; v_qid uuid; v_tier text; v_clock real;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then
    return jsonb_build_object('ok', false, 'reason', 'not_host');
  end if;
  update sim_host set heartbeat = now() where id = 1;
  update sim_state set host_heartbeat = now() where id = 1;

  if p_payload ? 'clock' then
    update sim_state set clock = (p_payload ->> 'clock')::real,
           people_moved = coalesce((p_payload #>> '{impact,people_moved}')::real, people_moved),
           queue_min_saved = coalesce((p_payload #>> '{impact,queue_min_saved}')::real, queue_min_saved)
     where id = 1;
  end if;
  select clock into v_clock from sim_state where id = 1;

  for x in select * from jsonb_to_recordset(p_payload -> 'zones')
      as t(zone_id text, occupancy int, queue_len int, wait_min real, forecast_wait_10 real, flag text, confidence real) loop
    update zone_state set occupancy = x.occupancy, queue_len = x.queue_len, wait_min = x.wait_min,
           forecast_wait_10 = x.forecast_wait_10, flag = coalesce(x.flag, 'none'),
           confidence = coalesce(x.confidence, 0), updated_at = now()
     where zone_id = x.zone_id;
  end loop;

  if jsonb_typeof(p_payload -> 'history') = 'object' then
    insert into sim_history (clock, actual, forecast_no_quest)
    values ((p_payload #>> '{history,clock}')::real, (p_payload #>> '{history,actual}')::real,
            (p_payload #>> '{history,forecast_no_quest}')::real);
    delete from sim_history where id < (select max(id) - 300 from sim_history);
  end if;

  for x in select * from jsonb_to_recordset(p_payload -> 'quest_progress')
      as t(quest_id uuid, sim_accepts_delta int, sim_completed_delta int) loop
    update quests set
      sim_accepts = least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)),
      sim_completed = least(sim_completed + x.sim_completed_delta,
                            least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)))
     where quest_id = x.quest_id and status = 'approved';
  end loop;

  -- quests the engine ends itself (planned window done, queue back to normal, better destination)
  for x in select * from jsonb_to_recordset(p_payload -> 'close') as t(quest_id uuid, reason text) loop
    perform close_quest(x.quest_id, 'closed_expired', coalesce(nullif(x.reason, ''), 'ended by the engine'));
  end loop;

  -- lifecycle first so proposals see which quests are really still open
  perform run_quest_lifecycle();

  for x in select * from jsonb_to_recordset(p_payload -> 'proposals')
      as t(from_zone text, to_zone text, reward_lei int, title text, body text, copy jsonb,
           risk_tier text, kind text, window_min int, cap int, alert text) loop
    -- the server re-checks everything: allowed zones, density below the cap, no open or recent quest
    if (select quest_allowed from zones where zone_id = x.from_zone)
       and (select quest_allowed from zones where zone_id = x.to_zone)
       and zone_fill(x.to_zone) < cfg.density_cap
       and not exists (select 1 from quests where from_zone = x.from_zone
                        and (status in ('proposed', 'approved') or coalesce(created_clock, -1e9) > v_clock - 0.5)) then
      -- low risk auto-approves, but only below auto_approve_cap people; medium waits for one click
      -- and expires after 2 minutes
      v_tier := coalesce(x.risk_tier, 'medium');
      if v_tier = 'low' and coalesce(x.cap, 0) >= cfg.auto_approve_cap then v_tier := 'medium'; end if;
      insert into quests (from_zone, to_zone, title, body, copy, reward_lei, window_min, cap, status, risk_tier,
                          kind, created_clock, live_from_clock, expires_at)
      values (x.from_zone, x.to_zone, x.title, x.body, coalesce(x.copy, '{}'), x.reward_lei,
              coalesce(x.window_min, 5), x.cap,
              case when v_tier = 'low' then 'approved' else 'proposed' end, v_tier,
              x.kind, v_clock, case when v_tier = 'low' then v_clock end,
              now() + make_interval(secs => case when v_tier = 'low' then cfg.quest_duration_s else cfg.approval_s end))
      returning quest_id into v_qid;
      perform add_alert('warn', x.alert, v_qid);
    end if;
  end loop;

  for x in select * from jsonb_to_recordset(p_payload -> 'alerts') as t(level text, text text) loop
    if not exists (select 1 from alerts where text = x.text and ts > now() - interval '60 seconds') then
      perform add_alert(coalesce(x.level, 'info'), x.text);
    end if;
  end loop;

  return jsonb_build_object('ok', true);
end $$;

-- Restarts the current demo night (see 0004_reset.sql for what is wiped and what is kept).
create or replace function reset_live_data() returns void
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
  update sim_state set clock = coalesce(start_clock, s.start_clock), speed = 1, running = true, emergency = null,
         people_moved = 0, queue_min_saved = 0, epoch = epoch + 1 where id = 1;
end $$;

-- Switches the demo night and engine, then restarts it. The start clock and the crowd label come
-- from the app's scenario list (src/engine/scenarios.ts).
create function ops_set_mode(p_passcode text, p_scenario text, p_engine text, p_start_clock real, p_agents int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  if p_scenario not in ('nibiru', 'beach-please') or p_engine not in ('v1', 'v2') then
    raise exception 'unknown scenario or engine' using errcode = '22023';
  end if;
  if p_engine = 'v1' and p_scenario <> 'nibiru' then
    raise exception 'the v1 engine only runs the NIBIRU night' using errcode = '22023';
  end if;
  update sim_state set scenario = p_scenario, engine = p_engine, start_clock = p_start_clock,
         agents = coalesce(p_agents, agents) where id = 1;
  perform reset_live_data();
end $$;

revoke execute on function ops_set_mode(text, text, text, real, int) from public;
grant execute on function ops_set_mode(text, text, text, real, int) to anon, authenticated;

-- The snapshot also reports the demo night and engine.
create or replace function snapshot_core(p_band uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'server_now', ms(now()),
    'sim', (select jsonb_build_object('clock', clock, 'speed', speed, 'running', running, 'agents', agents, 'epoch', epoch,
                                      'scenario', scenario, 'engine', engine)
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
