-- QUESTLINE server logic: the calls in docs/tech spec tap contract.md section 5, plus the ops
-- and read helpers they need. All writes from the app go through these functions.
-- Times are server times (now()); a phone's clock is only used for the skew check.
--
-- Spec calls:   tap, quest_accept, quest_decline, ops_approve, ops_close_quest, sim_write_state
-- Extras:       public_snapshot / ops_snapshot (read models), ops_verify, ops_claim_host,
--               ops_set_emergency, ops_set_speed, ops_set_running, ops_reset, set_ops_passcode

-- ---------------------------------------------------------------- helpers (internal)

create function ms(t timestamptz) returns bigint
language sql immutable as $$ select (extract(epoch from t) * 1000)::bigint $$;

create function zone_name(p_zone text) returns text
language sql stable set search_path = public as $$
  select coalesce((select name from zones where zone_id = p_zone), p_zone)
$$;

-- Density = occupancy / capacity (spec 4.4)
create function zone_fill(p_zone text) returns real
language sql stable set search_path = public as $$
  select coalesce((select zs.occupancy::real / nullif(z.capacity, 0)
                     from zone_state zs join zones z using (zone_id) where zs.zone_id = p_zone), 0)
$$;

create function quest_json(q quests) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_zone', q.from_zone, 'to_zone', q.to_zone, 'reward_lei', q.reward_lei,
    'window_min', q.window_min, 'cap', q.cap, 'accepts', q.accepts + q.sim_accepts,
    'status', q.status, 'risk_tier', q.risk_tier, 'expires_at', ms(q.expires_at),
    'completed', q.completed + q.sim_completed, 'declined', q.declined,
    'created_at', ms(q.created_at), 'closed_at', ms(q.closed_at), 'closed_reason', q.closed_reason)
$$;

-- The quest as shown on a card (spec 5.2, variant B)
create function quest_card_json(q quests, p_expires timestamptz) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_zone', q.from_zone, 'to_zone', q.to_zone, 'reward_lei', q.reward_lei,
    'window_min', q.window_min, 'expires_at', p_expires)   -- ISO 8601, as in the spec example
$$;

create function offer_json(o quest_offers) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'offer_id', o.offer_id, 'quest_id', o.quest_id, 'band_id', o.band_id, 'state', o.state,
    'shown_at', ms(o.shown_at), 'accepted_at', ms(o.accepted_at), 'completed_at', ms(o.completed_at),
    'deadline_at', ms(o.deadline_at), 'expires_at', ms(o.expires_at))
$$;

create function add_alert(p_level text, p_text text, p_quest uuid default null) returns void
language sql set search_path = public as $$
  insert into alerts (sim_clock, level, text, quest_id)
  values (coalesce((select clock from sim_state where id = 1), 0), p_level, p_text, p_quest)
$$;

-- Closing a quest does not cancel offers already accepted (spec 7); it only expires cards not yet answered.
create function close_quest(p_quest uuid, p_status text, p_reason text, p_level text default 'info') returns void
language plpgsql set search_path = public as $$
declare q quests;
begin
  update quests set status = p_status, closed_reason = p_reason, closed_at = now()
   where quest_id = p_quest and status in ('proposed', 'approved') returning * into q;
  if not found then return; end if;
  update quest_offers set state = 'expired' where quest_id = p_quest and state = 'shown';
  perform add_alert(p_level, format('Quest to %s closed: %s', zone_name(q.to_zone), p_reason), q.quest_id);
end $$;

-- Closes quests that timed out, filled up, or point at a zone that became too full.
create function run_quest_lifecycle() returns void
language plpgsql set search_path = public as $$
declare q quests; cfg game_config;
begin
  select * into cfg from game_config where id = 1;
  for q in select * from quests where status = 'proposed' and expires_at < now() loop
    perform close_quest(q.quest_id, 'closed_expired', format('approval expired (%s min)', cfg.approval_s / 60));
  end loop;
  for q in select * from quests where status = 'approved' loop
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

-- ---------------------------------------------------------------- ops passcode (spec section 10)

create function ops_check(p_passcode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ops_config where id = 1) then
    raise exception 'ops passcode not set' using errcode = '55000';
  end if;
  if not exists (
    select 1 from ops_config
     where id = 1 and passcode_hash = encode(sha256(convert_to(coalesce(p_passcode, ''), 'utf8')), 'hex')
  ) then
    raise exception 'invalid ops passcode' using errcode = '28000';
  end if;
end $$;

create function ops_verify(p_passcode text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return true;
exception when sqlstate '28000' then
  return false;
end $$;

-- Run once from the SQL editor (it is not callable from the browser):
--   select set_ops_passcode('your-passcode');
create function set_ops_passcode(p_passcode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(coalesce(p_passcode, '')) < 4 then raise exception 'passcode must be at least 4 characters'; end if;
  insert into ops_config (id, passcode_hash) values (1, encode(sha256(convert_to(p_passcode, 'utf8')), 'hex'))
  on conflict (id) do update set passcode_hash = excluded.passcode_hash;
end $$;

-- ---------------------------------------------------------------- tap() (spec sections 5.1, 5.2, 6)

-- Stores the reply with the tap so a resend returns it again with duplicate: true.
create function finish_tap(p_tap uuid, p_reply jsonb, p_outcome text, p_quest uuid default null) returns jsonb
language sql set search_path = public as $$
  update taps set result = p_reply, outcome = p_outcome, quest_id = p_quest where tap_id = p_tap returning p_reply
$$;

create function tap(
  p_event_id text, p_band_id text, p_zone_id text, p_type text, p_ts text, p_source text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg game_config; z zones; b bands; q quests; o quest_offers;
  v_event uuid; v_band uuid; v_ts timestamptz; v_now timestamptz := now();
  v_tap uuid; v_prev jsonb; v_n int; v_emerg text; v_hype int; v_card timestamptz; v_reply jsonb;
begin
  select * into cfg from game_config where id = 1;

  -- 1. validate. bad_request and unknown_zone are not stored.
  begin
    v_event := p_event_id::uuid;
    v_band := p_band_id::uuid;
    v_ts := p_ts::timestamptz;
  exception when others then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end;
  if v_event is null or v_band is null or v_ts is null or coalesce(p_zone_id, '') = ''
     or p_type is null or p_type not in ('pos', 'gate', 'totem', 'redeem')
     or p_source is null or p_source not in ('audience', 'sim', 'nfc') then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end if;
  select * into z from zones where zone_id = p_zone_id;
  if not found then
    return jsonb_build_object('result', 'rejected', 'reason', 'unknown_zone');
  end if;

  -- 3. de-duplicate (checked first so a late resend of an accepted tap is still just a duplicate)
  select result into v_prev from taps where event_id = v_event;
  if found then
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;

  -- 2. clock check: the sender's clock may be wrong, but not by more than 10 minutes (sim is exempt)
  if p_source <> 'sim' and abs(extract(epoch from v_now - v_ts)) > cfg.skew_s then
    insert into taps (event_id, band_id, zone_id, type, source, ts_client, outcome, result)
    values (v_event, v_band, p_zone_id, p_type, p_source, v_ts, 'rejected',
            jsonb_build_object('result', 'rejected', 'reason', 'clock_skew'))
    on conflict (event_id) do nothing;
    return jsonb_build_object('result', 'rejected', 'reason', 'clock_skew');
  end if;

  -- 4. rate limit: more than 5 taps from one band in 10 seconds
  if p_source <> 'sim' then
    select count(*) into v_n from taps
     where band_id = v_band and outcome <> 'rejected'
       and received_at > v_now - make_interval(secs => cfg.rate_window_s);
    if v_n >= cfg.rate_limit_n then
      insert into taps (event_id, band_id, zone_id, type, source, ts_client, outcome, result)
      values (v_event, v_band, p_zone_id, p_type, p_source, v_ts, 'rejected',
              jsonb_build_object('result', 'rejected', 'reason', 'rate_limited'))
      on conflict (event_id) do nothing;
      return jsonb_build_object('result', 'rejected', 'reason', 'rate_limited');
    end if;
  end if;

  -- 5. insert
  insert into taps (event_id, band_id, zone_id, type, source, ts_client, received_at)
  values (v_event, v_band, p_zone_id, p_type, p_source, v_ts, v_now)
  on conflict (event_id) do nothing returning tap_id into v_tap;
  if v_tap is null then  -- a concurrent request with the same event_id won the race
    select result into v_prev from taps where event_id = v_event;
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;
  insert into bands (band_id, source) values (v_band, case when p_source = 'sim' then 'sim' else 'audience' end)
  on conflict do nothing;
  select * into b from bands where band_id = v_band for update;
  if p_source <> 'sim' then
    update zone_state set audience_taps = audience_taps + 1 where zone_id = p_zone_id;
  end if;

  -- 6. completion check: an accepted offer for this zone, before its deadline
  update quest_offers set state = 'expired' where band_id = v_band and state = 'accepted' and deadline_at < v_now;
  select o2.* into o
    from quest_offers o2 join quests qq on qq.quest_id = o2.quest_id
   where o2.band_id = v_band and o2.state = 'accepted' and o2.deadline_at >= v_now and qq.to_zone = p_zone_id
   order by o2.shown_at limit 1
     for update of o2;
  if found then
    select * into q from quests where quest_id = o.quest_id;
    if zone_fill(p_zone_id) >= cfg.density_cap then
      -- the destination is over density: the reward stays pending (spec 7, assumption)
      return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
        'zone', jsonb_build_object('zone_id', p_zone_id,
                                   'wait_min', (select round(wait_min)::int from zone_state where zone_id = p_zone_id)),
        'note', 'reward_pending_zone_full'), 'ok');
    end if;
    update quest_offers set state = 'completed', completed_at = v_now where offer_id = o.offer_id;
    update quests set completed = completed + 1 where quest_id = q.quest_id;
    update bands set hype_level = least(5, hype_level + 1) where band_id = v_band returning hype_level into v_hype;
    return finish_tap(v_tap, jsonb_build_object('result', 'quest_complete', 'tap_id', v_tap,
      'reward_lei', q.reward_lei, 'hype_level', v_hype, 'quest_id', q.quest_id), 'ok', q.quest_id);
  end if;

  -- 7. interrupt check
  select emergency into v_emerg from sim_state where id = 1;
  if p_source in ('audience', 'sim') and v_emerg is null and z.quest_allowed
     and (p_source = 'sim' or abs(extract(epoch from v_now - v_ts)) <= cfg.late_tap_s) then
    select * into q from quests
     where status = 'approved' and from_zone = p_zone_id and expires_at > v_now
     order by created_at limit 1 for update;
    if found then
      if not (select quest_allowed from zones where zone_id = q.to_zone) or zone_fill(q.to_zone) >= cfg.density_cap then
        perform close_quest(q.quest_id, 'closed_full', format('%s is full now', zone_name(q.to_zone)), 'warn');
      elsif q.accepts + q.sim_accepts >= q.cap then
        perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
      elsif (b.last_interrupt_at is null or v_now - b.last_interrupt_at >= make_interval(secs => cfg.cooldown_s))
            and not exists (select 1 from quest_offers where quest_id = q.quest_id and band_id = v_band) then
        v_card := least(v_now + make_interval(mins => q.window_min), q.expires_at);
        insert into quest_offers (quest_id, band_id, shown_at, expires_at)
        values (q.quest_id, v_band, v_now, v_card) returning * into o;
        update bands set last_interrupt_at = v_now where band_id = v_band;
        return finish_tap(v_tap, jsonb_build_object('result', 'quest', 'tap_id', v_tap, 'offer_id', o.offer_id,
          'quest', quest_card_json(q, v_card)), 'interrupted', q.quest_id);
      end if;
    end if;
  end if;

  -- 8. plain tap
  return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
    'zone', jsonb_build_object('zone_id', p_zone_id,
                               'wait_min', (select round(wait_min)::int from zone_state where zone_id = p_zone_id))), 'ok');
end $$;

-- ---------------------------------------------------------------- quest_accept / quest_decline (spec 5.3)

create function quest_accept(p_offer_id text, p_band_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o quest_offers; q quests; v_offer uuid; v_band uuid; v_reason text;
begin
  begin
    v_offer := p_offer_id::uuid;
    v_band := p_band_id::uuid;
  exception when others then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end;
  select * into o from quest_offers where offer_id = v_offer and band_id = v_band for update;
  if not found then return jsonb_build_object('result', 'rejected', 'reason', 'bad_request'); end if;
  if o.state in ('accepted', 'declined', 'completed') then
    return jsonb_build_object('result', 'already_done', 'state', o.state);
  end if;
  select * into q from quests where quest_id = o.quest_id for update;

  -- the quest is already closed (this also expired the card)
  if q.status like 'closed%' then
    v_reason := case q.status when 'closed_full' then 'full' when 'closed_by_ops' then 'ops' else 'expired' end;
    update quest_offers set state = 'expired' where offer_id = o.offer_id and state = 'shown';
    return jsonb_build_object('result', 'closed', 'reason', v_reason);
  end if;
  if o.state = 'expired' or o.expires_at < now() or q.expires_at < now() then
    update quest_offers set state = 'expired' where offer_id = o.offer_id;
    if q.expires_at < now() then perform close_quest(q.quest_id, 'closed_expired', 'time window ended'); end if;
    return jsonb_build_object('result', 'closed', 'reason', 'expired');
  end if;
  -- the cap check and the increment happen in this one transaction, under the quest row lock
  if q.accepts + q.sim_accepts >= q.cap then
    update quest_offers set state = 'expired' where offer_id = o.offer_id;
    perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
    return jsonb_build_object('result', 'closed', 'reason', 'full');
  end if;

  update quest_offers set state = 'accepted', accepted_at = now(),
         deadline_at = now() + make_interval(mins => q.window_min)
   where offer_id = o.offer_id returning * into o;
  update quests set accepts = accepts + 1 where quest_id = q.quest_id;
  return jsonb_build_object('result', 'accepted', 'offer_id', o.offer_id, 'reward_lei', q.reward_lei,
                            'deadline_at', o.deadline_at);
end $$;

create function quest_decline(p_offer_id text, p_band_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o quest_offers; v_offer uuid; v_band uuid;
begin
  begin
    v_offer := p_offer_id::uuid;
    v_band := p_band_id::uuid;
  exception when others then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end;
  select * into o from quest_offers where offer_id = v_offer and band_id = v_band for update;
  if not found then return jsonb_build_object('result', 'rejected', 'reason', 'bad_request'); end if;
  if o.state <> 'shown' then
    return jsonb_build_object('result', 'already_done', 'state', o.state);
  end if;
  update quest_offers set state = 'declined' where offer_id = o.offer_id;
  update quests set declined = declined + 1 where quest_id = o.quest_id;
  return jsonb_build_object('result', 'declined', 'offer_id', o.offer_id);
end $$;

-- ---------------------------------------------------------------- ops calls (passcode checked inside)

create function ops_approve(p_passcode text, p_quest_id uuid) returns jsonb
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
  update quests set status = 'approved', expires_at = now() + make_interval(secs => cfg.quest_duration_s)
   where quest_id = q.quest_id;
  perform add_alert('info', format('Ops approved quest: %s → %s', zone_name(q.from_zone), zone_name(q.to_zone)), q.quest_id);
  return jsonb_build_object('result', 'approved', 'quest_id', q.quest_id);
end $$;

-- Kill switch for one quest. Also used for "reject" on a proposed quest.
create function ops_close_quest(p_passcode text, p_quest_id uuid, p_reason text default 'ended by ops') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  perform close_quest(p_quest_id, 'closed_by_ops', coalesce(nullif(p_reason, ''), 'ended by ops'));
end $$;

create function ops_set_emergency(p_passcode text, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare q quests;
begin
  perform ops_check(p_passcode);
  update sim_state set emergency = nullif(trim(p_message), '') where id = 1;
  if nullif(trim(p_message), '') is not null then
    for q in select * from quests where status in ('proposed', 'approved') loop
      perform close_quest(q.quest_id, 'closed_by_ops', 'kill switch', 'critical');
    end loop;
    perform add_alert('critical', 'Emergency broadcast: ' || trim(p_message));
  else
    perform add_alert('info', 'Emergency broadcast cleared');
  end if;
end $$;

create function ops_set_speed(p_passcode text, p_speed int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  update sim_state set speed = p_speed where id = 1;
end $$;

create function ops_set_running(p_passcode text, p_running boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  update sim_state set running = p_running where id = 1;
end $$;

-- Back to the start of the scripted night. Wipes live game data (not reference data): raw taps
-- are wiped by this call between rehearsals (spec section 10).
create function ops_reset(p_passcode text) returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  perform ops_check(p_passcode);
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
         people_moved = 0, queue_min_saved = 0 where id = 1;
end $$;

-- ---------------------------------------------------------------- sim host (lock row + batched writes)

-- true if this tab is now the sim host. A second tab stays read-only while the host is live.
create function ops_claim_host(p_passcode text, p_tab_id text, p_force boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare h sim_host; cfg game_config;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  select * into h from sim_host where id = 1 for update;
  if found and h.tab_id <> p_tab_id and not p_force
     and h.heartbeat >= now() - make_interval(secs => cfg.host_stale_s) then
    return false;
  end if;
  insert into sim_host (id, tab_id, heartbeat) values (1, p_tab_id, now())
  on conflict (id) do update set tab_id = excluded.tab_id, heartbeat = excluded.heartbeat;
  update sim_state set host_tab = p_tab_id, host_heartbeat = now() where id = 1;
  return true;
end $$;

-- One batched write per tick from the sim host. Payload:
--   { clock, impact:{people_moved,queue_min_saved}, zones:[{zone_id,occupancy,queue_len,wait_min,forecast_wait_10,flag,confidence}],
--     history:{clock,actual,forecast_no_quest}, quest_progress:[{quest_id,sim_accepts_delta,sim_completed_delta}],
--     proposals:[{from_zone,to_zone,reward_lei,title,body,copy,risk_tier,window_min,cap,alert}], alerts:[{level,text}] }
create function sim_write_state(p_passcode text, p_tab_id text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h sim_host; cfg game_config; x record; v_qid uuid; v_tier text;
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

  -- lifecycle first so proposals see which quests are really still open
  perform run_quest_lifecycle();

  for x in select * from jsonb_to_recordset(p_payload -> 'proposals')
      as t(from_zone text, to_zone text, reward_lei int, title text, body text, copy jsonb,
           risk_tier text, window_min int, cap int, alert text) loop
    -- the server re-checks everything: allowed zones, density below the cap, no open or recent quest
    if (select quest_allowed from zones where zone_id = x.from_zone)
       and (select quest_allowed from zones where zone_id = x.to_zone)
       and zone_fill(x.to_zone) < cfg.density_cap
       and not exists (select 1 from quests where from_zone = x.from_zone
                        and (status in ('proposed', 'approved') or created_at > now() - interval '60 seconds')) then
      v_tier := coalesce(x.risk_tier, 'medium');
      -- low risk auto-approves, medium waits for one click and expires after 2 minutes
      insert into quests (from_zone, to_zone, title, body, copy, reward_lei, window_min, cap, status, risk_tier, expires_at)
      values (x.from_zone, x.to_zone, x.title, x.body, coalesce(x.copy, '{}'), x.reward_lei,
              coalesce(x.window_min, 5), x.cap,
              case when v_tier = 'low' then 'approved' else 'proposed' end, v_tier,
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

-- ---------------------------------------------------------------- read models

-- What every screen needs. Only the caller's own band and offers are returned; no other band ids.
create function snapshot_core(p_band uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'server_now', ms(now()),
    'sim', (select jsonb_build_object('clock', clock, 'speed', speed, 'running', running, 'agents', agents)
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

create function public_snapshot(p_band_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_band uuid;
begin
  begin v_band := nullif(p_band_id, '')::uuid; exception when others then v_band := null; end;
  return snapshot_core(v_band);
end $$;

-- Adds the ops-only parts: alert feed, impact history, audience dots (hashed) and the host lock.
create function ops_snapshot(p_passcode text, p_band_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_band uuid;
begin
  perform ops_check(p_passcode);
  begin v_band := nullif(p_band_id, '')::uuid; exception when others then v_band := null; end;
  return snapshot_core(v_band) || jsonb_build_object(
    'host', (select case when host_tab is null then null
                         else jsonb_build_object('tab_id', host_tab,
                                'age_ms', (extract(epoch from now() - host_heartbeat) * 1000)::bigint) end
               from sim_state where id = 1),
    'impact', (select jsonb_build_object('people_moved', people_moved, 'queue_min_saved', queue_min_saved)
                 from sim_state where id = 1),
    'alerts', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'ts', ms(a.ts), 'sim_clock', a.sim_clock,
                'level', a.level, 'text', a.text, 'quest_id', a.quest_id) order by a.ts desc), '[]')
                 from alerts a where a.id in (select id from alerts order by ts desc limit 60)),
    'audience', (select coalesce(jsonb_agg(jsonb_build_object('band_id', md5(t.band_id::text), 'zone_id', t.zone_id,
                'ts', ms(t.received_at), 'own', t.band_id = v_band) order by t.received_at), '[]')
                   from (select * from taps where source <> 'sim' and outcome <> 'rejected'
                            and received_at > now() - interval '90 seconds'
                          order by received_at desc limit 400) t),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'actual', h.actual,
                'forecast_no_quest', h.forecast_no_quest) order by h.id), '[]')
                  from (select * from sim_history order by id desc limit 120) h));
end $$;
