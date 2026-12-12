-- QUESTLINE server logic. All writes from the app go through these functions.
-- Rules mirror docs/ai-engine.md. Times are server times (now()); phones never supply a clock.

-- ---------------------------------------------------------------- helpers (internal)

create function ms(t timestamptz) returns bigint
language sql immutable as $$ select (extract(epoch from t) * 1000)::bigint $$;

create function zone_name(p_zone text) returns text
language sql stable set search_path = public as $$ select coalesce((select name from zones where id = p_zone), p_zone) $$;

create function quest_json(q quests) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', q.id, 'from_zone', q.from_zone, 'to_zone', q.to_zone,
    'reward_lei', q.reward_lei, 'reward_kind', q.reward_kind,
    'title_en', q.title_en, 'body_en', q.body_en, 'body_ro', q.body_ro,
    'status', q.status, 'risk', q.risk, 'window_min', q.window_min, 'cap', q.cap,
    'sent', q.sent + q.sim_sent, 'completed', q.completed + q.sim_completed, 'declined', q.declined,
    'created_at', ms(q.created_at), 'approve_by', ms(q.approve_by), 'expires_at', ms(q.expires_at),
    'closed_reason', q.closed_reason)
$$;

create function offer_json(o quest_offers) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', o.id, 'quest_id', o.quest_id, 'band_id', o.band_id, 'status', o.status,
    'offered_at', ms(o.offered_at), 'expires_at', ms(o.expires_at))
$$;

create function add_alert(p_level text, p_text text, p_quest uuid default null) returns void
language sql set search_path = public as $$
  insert into alerts (sim_clock, level, text, quest_id)
  values (coalesce((select clock from sim_state where id = 1), 0), p_level, p_text, p_quest)
$$;

create function close_quest(p_quest uuid, p_reason text, p_level text default 'info') returns void
language plpgsql set search_path = public as $$
declare q quests;
begin
  update quests set status = 'closed', closed_reason = p_reason
   where id = p_quest and status <> 'closed' returning * into q;
  if not found then return; end if;
  update quest_offers set status = 'expired' where quest_id = p_quest and status = 'offered';
  perform add_alert(p_level, format('Quest to %s closed: %s', zone_name(q.to_zone), p_reason), q.id);
end $$;

-- Closes quests that timed out, hit their cap, or point at a zone that became too full.
create function run_quest_lifecycle() returns void
language plpgsql set search_path = public as $$
declare q quests; o quest_offers; cfg game_config; dest_fill real;
begin
  select * into cfg from game_config where id = 1;
  for q in select * from quests where status = 'proposed' and approve_by is not null and approve_by < now() loop
    perform close_quest(q.id, format('approval expired (%s min)', cfg.approval_s / 60), 'info');
  end loop;
  for q in select * from quests where status = 'active' loop
    select fill into dest_fill from zone_state where zone_id = q.to_zone;
    if dest_fill >= cfg.density_cap then
      perform close_quest(q.id, format('%s is full now', zone_name(q.to_zone)), 'warn');
    elsif q.sent + q.sim_sent >= q.cap then
      perform close_quest(q.id, 'cap reached', 'warn');
    elsif q.expires_at is not null and q.expires_at < now() then
      perform close_quest(q.id, 'time window ended', 'info');
    end if;
  end loop;
  for o in select * from quest_offers where status in ('offered', 'accepted') and expires_at < now() loop
    if o.status = 'accepted' then
      update bands set pending_lei = greatest(0, pending_lei - (select reward_lei from quests where id = o.quest_id))
       where band_id = o.band_id;
    end if;
    update quest_offers set status = 'expired' where id = o.id;
  end loop;
end $$;

-- ---------------------------------------------------------------- ops PIN

create function ops_check(p_pin text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from ops_config
     where id = 1 and pin_hash = encode(sha256(convert_to(coalesce(p_pin, ''), 'utf8')), 'hex')
  ) then
    raise exception 'invalid ops pin' using errcode = '28000';
  end if;
end $$;

create function ops_verify(p_pin text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_pin);
  return true;
exception when sqlstate '28000' then
  return false;
end $$;

-- Run from the SQL editor (service role only):  select set_ops_pin('your-pin');
create function set_ops_pin(p_pin text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(coalesce(p_pin, '')) < 4 then raise exception 'pin must be at least 4 characters'; end if;
  insert into ops_config (id, pin_hash) values (1, encode(sha256(convert_to(p_pin, 'utf8')), 'hex'))
  on conflict (id) do update set pin_hash = excluded.pin_hash;
end $$;

-- Default demo PIN is "questline". Change it before a public demo with set_ops_pin().
select set_ops_pin('questline');

-- ---------------------------------------------------------------- tap()

create function tap(
  p_event_id text, p_band_id text, p_zone_id text, p_type text, p_source text default 'audience'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg game_config; b bands; q quests; o quest_offers;
  v_now timestamptz := now(); v_emerg text; v_rows int; v_fill real; v_wait int;
begin
  if coalesce(p_event_id, '') = '' or coalesce(p_band_id, '') = '' then
    raise exception 'event_id and band_id are required';
  end if;
  if length(p_event_id) > 80 or length(p_band_id) > 80 then raise exception 'id too long'; end if;
  select * into cfg from game_config where id = 1;

  -- 1. de-duplicate: replays from the offline outbox must not double count
  insert into taps (event_id, band_id, zone_id, type, source)
  values (p_event_id, p_band_id, p_zone_id, p_type, p_source)
  on conflict (event_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('kind', 'duplicate', 'event_id', p_event_id, 'server_now', ms(v_now));
  end if;

  insert into bands (band_id) values (p_band_id) on conflict do nothing;
  select * into b from bands where band_id = p_band_id for update;
  if p_source <> 'sim' then
    update zone_state set audience_taps = audience_taps + 1 where zone_id = p_zone_id;
  end if;

  -- 2. an emergency overrides everything
  select emergency into v_emerg from sim_state where id = 1;
  if v_emerg is not null then
    return jsonb_build_object('kind', 'emergency', 'message', v_emerg, 'server_now', ms(v_now));
  end if;

  -- 3. completing an accepted quest at its destination
  select o2.* into o
    from quest_offers o2 join quests qq on qq.id = o2.quest_id
   where o2.band_id = p_band_id and o2.status = 'accepted' and o2.expires_at > v_now and qq.to_zone = p_zone_id
   order by o2.offered_at limit 1
     for update of o2;
  if found then
    update quest_offers set status = 'completed' where id = o.id;
    update quests set completed = completed + 1 where id = o.quest_id returning * into q;
    update bands set pending_lei = greatest(0, pending_lei - q.reward_lei),
                     credit_lei  = credit_lei + q.reward_lei,
                     hype        = least(5, hype + 1)
     where band_id = p_band_id returning * into b;
    return jsonb_build_object('kind', 'complete', 'quest', quest_json(q), 'reward_lei', q.reward_lei,
      'hype', b.hype, 'message', format('Quest complete, +%s lei', q.reward_lei), 'server_now', ms(v_now));
  end if;

  -- 4. quest interrupt on a flagged zone (guards: density cap, quest cap, cooldown)
  select * into q from quests where status = 'active' and from_zone = p_zone_id order by created_at limit 1 for update;
  if found then
    select fill into v_fill from zone_state where zone_id = q.to_zone;
    if v_fill >= cfg.density_cap then
      perform close_quest(q.id, format('%s is full now', zone_name(q.to_zone)), 'warn');
    elsif q.sent + q.sim_sent >= q.cap then
      perform close_quest(q.id, 'cap reached', 'warn');
    elsif (b.last_offer_at is null or v_now - b.last_offer_at >= make_interval(secs => cfg.cooldown_s))
          and not exists (select 1 from quest_offers where quest_id = q.id and band_id = p_band_id) then
      insert into quest_offers (quest_id, band_id, expires_at)
      values (q.id, p_band_id, least(v_now + make_interval(secs => cfg.offer_window_s), coalesce(q.expires_at, 'infinity')))
      returning * into o;
      update bands set last_offer_at = v_now where band_id = p_band_id;
      return jsonb_build_object('kind', 'quest', 'quest', quest_json(q), 'offer', offer_json(o), 'server_now', ms(v_now));
    end if;
  end if;

  select round(wait_min)::int into v_wait from zone_state where zone_id = p_zone_id;
  return jsonb_build_object('kind', 'ok', 'zone_id', p_zone_id, 'wait_min', coalesce(v_wait, 0),
    'message', format('Tap OK · %s%s', zone_name(p_zone_id),
      case when coalesce(v_wait, 0) > 1 then format(' · ~%s min wait', v_wait) else '' end),
    'server_now', ms(v_now));
end $$;

create function respond_to_offer(p_offer_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o quest_offers; q quests; cfg game_config;
begin
  select * into cfg from game_config where id = 1;
  select * into o from quest_offers where id = p_offer_id for update;
  if not found then return null; end if;
  -- already settled (e.g. the quest was closed and the offer expired): report its current state
  if o.status <> 'offered' then return offer_json(o) || jsonb_build_object('server_now', ms(now())); end if;
  select * into q from quests where id = o.quest_id for update;

  if not p_accept then
    update quest_offers set status = 'declined' where id = o.id returning * into o;
    update quests set declined = declined + 1 where id = q.id;
  elsif q.status <> 'active' or o.expires_at < now() or q.sent + q.sim_sent >= q.cap then
    -- the quest closed, the offer timed out, or the cap filled while the card was open
    update quest_offers set status = 'expired' where id = o.id returning * into o;
  else
    update quest_offers set status = 'accepted' where id = o.id returning * into o;
    update quests set sent = sent + 1 where id = q.id;
    update bands set pending_lei = pending_lei + q.reward_lei where band_id = o.band_id;
  end if;
  return offer_json(o) || jsonb_build_object('server_now', ms(now()));
end $$;

-- ---------------------------------------------------------------- ops actions (PIN protected)

create function approve_quest(p_pin text, p_quest_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q quests; cfg game_config; v_fill real;
begin
  perform ops_check(p_pin);
  select * into cfg from game_config where id = 1;
  select * into q from quests where id = p_quest_id and status = 'proposed' for update;
  if not found then return; end if;
  select fill into v_fill from zone_state where zone_id = q.to_zone;
  if v_fill >= cfg.density_cap then
    perform close_quest(q.id, format('blocked: %s above density cap', zone_name(q.to_zone)), 'critical');
    return;
  end if;
  update quests set status = 'active', approve_by = null,
         expires_at = now() + make_interval(secs => cfg.quest_duration_s)
   where id = q.id;
  perform add_alert('info', format('Ops approved quest: %s → %s', zone_name(q.from_zone), zone_name(q.to_zone)), q.id);
end $$;

create function reject_quest(p_pin text, p_quest_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_pin);
  perform close_quest(p_quest_id, 'rejected by ops', 'info');
end $$;

create function end_quest(p_pin text, p_quest_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_pin);
  perform close_quest(p_quest_id, 'ended by ops', 'info');
end $$;

create function set_emergency(p_pin text, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare q quests;
begin
  perform ops_check(p_pin);
  update sim_state set emergency = nullif(trim(p_message), '') where id = 1;
  if nullif(trim(p_message), '') is not null then
    for q in select * from quests where status <> 'closed' loop
      perform close_quest(q.id, 'kill switch', 'critical');
    end loop;
    perform add_alert('critical', 'Emergency broadcast: ' || trim(p_message));
  else
    perform add_alert('info', 'Emergency broadcast cleared');
  end if;
end $$;

create function set_speed(p_pin text, p_speed int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_pin);
  update sim_state set speed = p_speed where id = 1;
end $$;

create function set_running(p_pin text, p_running boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_pin);
  update sim_state set running = p_running where id = 1;
end $$;

-- Back to the start of the scripted night. Clears all live game data (not reference data).
create function reset_scenario(p_pin text) returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  perform ops_check(p_pin);
  select * into s from scenario where id = 1;
  delete from quest_offers;
  delete from quests;
  delete from alerts;
  delete from taps;
  delete from bands;
  delete from sim_history;
  update zone_state zs set
    wait_min = case when z.kind = 'bar' then 4 else 1 end,
    forecast_min = case when z.kind = 'bar' then 5 else 1 end,
    fill = case when z.id = s.headliner_zone then 0.92 when z.id = s.quiet_zone then 0.22 else 0.45 end,
    flag = null, confidence = 0, audience_taps = 0
   from zones z where z.id = zs.zone_id;
  update sim_state set clock = s.start_clock, speed = 1, running = true, emergency = null,
         people_moved = 0, queue_min_saved = 0 where id = 1;
end $$;

-- ---------------------------------------------------------------- sim host

-- Returns a token if this tab may run the simulation, or null if another live host holds the lock.
create function claim_sim_host(p_pin text, p_tab_id text, p_force boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare h sim_host; cfg game_config; v_token uuid;
begin
  perform ops_check(p_pin);
  select * into cfg from game_config where id = 1;
  select * into h from sim_host where id = 1 for update;
  if found and h.tab_id = p_tab_id and not p_force then
    v_token := h.token;
    update sim_host set heartbeat = now() where id = 1;
  elsif not found or p_force or h.heartbeat < now() - make_interval(secs => cfg.host_stale_s) then
    v_token := gen_random_uuid();
    insert into sim_host (id, token, tab_id, heartbeat) values (1, v_token, p_tab_id, now())
    on conflict (id) do update set token = excluded.token, tab_id = excluded.tab_id, heartbeat = excluded.heartbeat;
  else
    return null;
  end if;
  update sim_state set host_tab = p_tab_id, host_heartbeat = now() where id = 1;
  return v_token;
end $$;

-- One batched write per tick from the sim host: zone state, quest progress, proposals, history.
-- Payload: { clock, impact:{people_moved,queue_min_saved}, zones:[...], history:{...},
--            quest_progress:[{id,sim_sent_delta,sim_completed_delta}], proposals:[...], alerts:[{level,text}] }
create function sim_publish(p_token uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h sim_host; cfg game_config; x record; v_fill real; v_dest_ok boolean; v_qid uuid;
begin
  select * into cfg from game_config where id = 1;
  select * into h from sim_host where id = 1 for update;
  if not found or h.token is distinct from p_token then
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

  for x in select * from jsonb_to_recordset(p_payload -> 'zones')
      as t(zone_id text, wait_min real, forecast_min real, fill real, flag text, confidence real) loop
    update zone_state set wait_min = x.wait_min, forecast_min = x.forecast_min, fill = x.fill,
           flag = x.flag, confidence = x.confidence
     where zone_id = x.zone_id;
  end loop;

  if p_payload -> 'history' is not null and jsonb_typeof(p_payload -> 'history') = 'object' then
    insert into sim_history (clock, actual, forecast_no_quest)
    values ((p_payload #>> '{history,clock}')::real, (p_payload #>> '{history,actual}')::real,
            (p_payload #>> '{history,forecast_no_quest}')::real);
    delete from sim_history where id < (select max(id) - 300 from sim_history);
  end if;

  for x in select * from jsonb_to_recordset(p_payload -> 'quest_progress')
      as t(id uuid, sim_sent_delta int, sim_completed_delta int) loop
    update quests set
      sim_sent = least(sim_sent + x.sim_sent_delta, greatest(cap - sent, sim_sent)),
      sim_completed = least(sim_completed + x.sim_completed_delta,
                            least(sim_sent + x.sim_sent_delta, greatest(cap - sent, sim_sent)))
     where id = x.id and status = 'active';
  end loop;

  -- lifecycle first so proposals see which quests are really still open
  perform run_quest_lifecycle();

  for x in select * from jsonb_to_recordset(p_payload -> 'proposals')
      as t(from_zone text, to_zone text, reward_lei int, reward_kind text, title_en text, body_en text,
           body_ro text, risk text, window_min int, cap int, alert text) loop
    select fill into v_fill from zone_state where zone_id = x.to_zone;
    v_dest_ok := coalesce(v_fill, 1) < cfg.density_cap;
    if v_dest_ok
       and not exists (select 1 from quests where from_zone = x.from_zone
                        and (status in ('proposed', 'active') or created_at > now() - interval '60 seconds')) then
      insert into quests (from_zone, to_zone, reward_lei, reward_kind, title_en, body_en, body_ro, risk,
                          window_min, cap, approve_by)
      values (x.from_zone, x.to_zone, x.reward_lei, coalesce(x.reward_kind, 'drink_credit'), x.title_en,
              x.body_en, x.body_ro, coalesce(x.risk, 'medium'), coalesce(x.window_min, 5), x.cap,
              now() + make_interval(secs => cfg.approval_s))
      returning id into v_qid;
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

-- ---------------------------------------------------------------- read model

-- One call returns everything a screen renders. Anonymous callers get aggregates only:
-- band ids of other phones are hashed, and only the caller's own band and offers are returned.
create function live_snapshot(p_band_id text default null) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'server_now', ms(now()),
    'sim', (select jsonb_build_object('clock', clock, 'speed', speed, 'running', running, 'agents', agents)
              from sim_state where id = 1),
    'host', (select case when host_tab is null then null
                         else jsonb_build_object('tab_id', host_tab,
                                'age_ms', (extract(epoch from now() - host_heartbeat) * 1000)::bigint) end
               from sim_state where id = 1),
    'emergency', (select emergency from sim_state where id = 1),
    'impact', (select jsonb_build_object('people_moved', people_moved, 'queue_min_saved', queue_min_saved)
                 from sim_state where id = 1),
    'zones', (select coalesce(jsonb_object_agg(zone_id, to_jsonb(zs)), '{}') from zone_state zs),
    'quests', (select coalesce(jsonb_agg(quest_json(q) order by q.created_at), '[]')
                 from quests q where q.id in (select id from quests order by created_at desc limit 30)),
    'offers', (select coalesce(jsonb_agg(offer_json(o)), '[]')
                 from quest_offers o
                where p_band_id is not null and o.band_id = p_band_id and o.offered_at > now() - interval '30 minutes'),
    'bands', (select coalesce(jsonb_object_agg(b.band_id, jsonb_build_object(
                'band_id', b.band_id, 'hype', b.hype, 'credit_lei', b.credit_lei,
                'pending_lei', b.pending_lei, 'last_offer_at', ms(b.last_offer_at))), '{}')
                from bands b where p_band_id is not null and b.band_id = p_band_id),
    'alerts', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'ts', ms(a.ts), 'sim_clock', a.sim_clock,
                'level', a.level, 'text', a.text, 'quest_id', a.quest_id) order by a.ts desc), '[]')
                 from alerts a where a.id in (select id from alerts order by ts desc limit 60)),
    'audience', (select coalesce(jsonb_agg(jsonb_build_object('band_id', md5(t.band_id), 'zone_id', t.zone_id,
                'ts', ms(t.ts), 'own', t.band_id = p_band_id) order by t.ts), '[]')
                   from (select * from taps where source <> 'sim' and ts > now() - interval '90 seconds'
                          order by ts desc limit 400) t),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'actual', h.actual,
                'forecast_no_quest', h.forecast_no_quest) order by h.id), '[]')
                  from (select * from sim_history order by id desc limit 120) h)
  )
$$;
