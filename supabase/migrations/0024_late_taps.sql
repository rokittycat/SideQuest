-- Late taps from devices that were offline (audit-1 P1-7, audit-2 P1-3).
-- Taps are stored on the phone or the wristband reader and sent when there is signal again. Before
-- this migration a tap more than 10 minutes old was rejected as "clock_skew", and a quest completion
-- made in time but synced after the deadline was lost.
--
-- Now the sender also sends p_sent_at, its own clock when this attempt was sent:
--   - the clock check is on p_sent_at (still 10 minutes), not on ts;
--   - a tap may be up to max_late_s (12 h) old; its capture time is moved onto the server clock by
--     the sender's offset and stored in taps.ts_client;
--   - a late tap (captured more than late_tap_s ago) is logged and can complete a quest accepted in
--     time, but never starts a quest and does not count as being at the place now;
--   - a completion counts when the tap was made before the deadline, even if the offer was expired by
--     the host in the meantime (docs/tap-contract.md test 8 still holds: a tap made after it is plain).
-- Without p_sent_at (older clients) the old rule stays: ts must be within 10 minutes of the server.

alter table game_config add column max_late_s int not null default 43200;

drop function tap(text, text, text, text, text, text);

create function tap(p_event_id text, p_band_id text, p_entity_id text, p_type text, p_ts text, p_source text,
                    p_sent_at text default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg game_config; z entities; b bands; q quests; o quest_offers;
  v_event uuid; v_band uuid; v_ts timestamptz; v_now timestamptz := now();
  v_tap uuid; v_prev jsonb; v_n int; v_emerg text; v_hype int; v_card timestamptz; v_reply jsonb; v_partner jsonb;
  v_sent timestamptz; v_at timestamptz; v_late boolean;
begin
  select * into cfg from game_config where id = 1;

  -- 1. validate. bad_request and unknown_entity are not stored.
  begin
    v_event := p_event_id::uuid;
    v_band := p_band_id::uuid;
    v_ts := p_ts::timestamptz;
    v_sent := p_sent_at::timestamptz;
  exception when others then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end;
  if v_event is null or v_band is null or v_ts is null or coalesce(p_entity_id, '') = ''
     or p_type is null or p_type not in ('pos', 'gate', 'totem', 'redeem')
     or p_source is null or p_source not in ('audience', 'sim', 'nfc') then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end if;
  select * into z from entities where id = p_entity_id;
  if not found then
    return jsonb_build_object('result', 'rejected', 'reason', 'unknown_entity');
  end if;

  -- 3. de-duplicate (checked first so a late resend of an accepted tap is still just a duplicate)
  select result into v_prev from taps where event_id = v_event;
  if found then
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;

  -- 2. clock check. The sender's clock may be wrong, but not by more than 10 minutes (sim is exempt).
  -- With p_sent_at (the sender's clock when this attempt was sent), the check is on that: a tap kept
  -- offline (a phone without signal, a reader without Wi-Fi) is accepted late, up to max_late_s after
  -- it was made. Its capture time is moved onto the server clock by the sender's offset.
  -- Without p_sent_at a late tap cannot be told from a wrong clock, so ts itself must be within 10 min.
  v_at := least(v_now, v_ts + coalesce(v_now - v_sent, interval '0'));
  if p_source <> 'sim' and (
       (v_sent is null and abs(extract(epoch from v_now - v_ts)) > cfg.skew_s)
    or (v_sent is not null and (abs(extract(epoch from v_now - v_sent)) > cfg.skew_s
                                or v_ts > v_sent + make_interval(secs => cfg.skew_s)))) then
    insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
    values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, 'rejected',
            jsonb_build_object('result', 'rejected', 'reason', 'clock_skew'))
    on conflict (event_id) do nothing;
    return jsonb_build_object('result', 'rejected', 'reason', 'clock_skew');
  end if;
  if p_source <> 'sim' and v_now - v_at > make_interval(secs => cfg.max_late_s) then
    insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
    values (v_event, v_band, p_entity_id, p_type, p_source, v_at, 'rejected',
            jsonb_build_object('result', 'rejected', 'reason', 'too_old'))
    on conflict (event_id) do nothing;
    return jsonb_build_object('result', 'rejected', 'reason', 'too_old');
  end if;
  -- a late tap is logged and can complete a quest made in time, but never starts one or counts as presence
  v_late := p_source <> 'sim' and extract(epoch from v_now - v_at) > cfg.late_tap_s;

  -- 4. rate limit: more than 5 taps from one band in 10 seconds
  if p_source <> 'sim' then
    select count(*) into v_n from taps
     where band_id = v_band and outcome <> 'rejected'
       and received_at > v_now - make_interval(secs => cfg.rate_window_s);
    if v_n >= cfg.rate_limit_n then
      insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
      values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, 'rejected',
              jsonb_build_object('result', 'rejected', 'reason', 'rate_limited'))
      on conflict (event_id) do nothing;
      return jsonb_build_object('result', 'rejected', 'reason', 'rate_limited');
    end if;
  end if;

  -- 5. insert
  insert into taps (event_id, band_id, entity_id, type, source, ts_client, received_at)
  values (v_event, v_band, p_entity_id, p_type, p_source, case when p_source = 'sim' then v_ts else v_at end, v_now)
  on conflict (event_id) do nothing returning tap_id into v_tap;
  if v_tap is null then  -- a concurrent request with the same event_id won the race
    select result into v_prev from taps where event_id = v_event;
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;
  insert into bands (band_id, source) values (v_band, case when p_source = 'sim' then 'sim' else 'audience' end)
  on conflict do nothing;
  select * into b from bands where band_id = v_band for update;
  if p_source <> 'sim' and not v_late then
    update entity_state set audience_taps = audience_taps + 1 where entity_id = p_entity_id;
  end if;

  -- 6. completion check: an accepted offer for this entity, tapped (captured) before its deadline.
  -- A tap made in time but synced later still counts, also when the host has expired the offer since:
  -- an offer that was accepted (accepted_at set) and expired is still completed by a tap made in time.
  update quest_offers set state = 'expired' where band_id = v_band and state = 'accepted' and deadline_at < v_now;
  select o2.* into o
    from quest_offers o2 join quests qq on qq.quest_id = o2.quest_id
   where o2.band_id = v_band and o2.state in ('accepted', 'expired') and o2.accepted_at is not null
     and v_at >= o2.accepted_at - make_interval(secs => cfg.skew_s)
     and v_at <= o2.deadline_at and qq.to_entity = p_entity_id
   order by o2.shown_at limit 1
     for update of o2;
  if found then
    select * into q from quests where quest_id = o.quest_id;
    -- only eligible fans complete a partner quest
    if q.campaign_id is not null and not exists (
         select 1 from profiles p join campaigns c on c.campaign_id = q.campaign_id
          where p.band_id = v_band and partner_eligible(p, c.interests, c.language)) then
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
      return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
        'entity', jsonb_build_object('entity_id', p_entity_id,
                                   'wait_min', (select round(wait_min)::int from entity_state where entity_id = p_entity_id))), 'ok');
    end if;
    -- accepting reserves nothing: the campaign must still be on and in stock when the fan arrives
    if q.campaign_id is not null then
      perform 1 from campaigns where campaign_id = q.campaign_id for update;
      if not exists (select 1 from campaigns k where k.campaign_id = q.campaign_id and k.status = 'live'
                      and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
        update quest_offers set state = 'expired' where offer_id = o.offer_id;
        return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
          'entity', jsonb_build_object('entity_id', p_entity_id, 'wait_min', 0), 'note', 'ran_out'), 'ok', q.quest_id);
      end if;
    end if;
    -- a fan at a brand stand is already there: the density rule is for sending people, not for arriving
    if q.campaign_id is null and entity_fill(p_entity_id) >= cfg.density_cap then
      -- the destination is over density: the reward stays pending (spec 7, assumption)
      return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
        'entity', jsonb_build_object('entity_id', p_entity_id,
                                   'wait_min', (select round(wait_min)::int from entity_state where entity_id = p_entity_id)),
        'note', 'reward_pending_entity_full'), 'ok');
    end if;
    update quest_offers set state = 'completed', completed_at = v_now where offer_id = o.offer_id;
    update quests set completed = completed + 1 where quest_id = q.quest_id;
    update bands set hype_level = least(5, hype_level + 1) where band_id = v_band returning hype_level into v_hype;
    return finish_tap(v_tap, jsonb_build_object('result', 'quest_complete', 'tap_id', v_tap,
      'hype_level', v_hype, 'quest_id', q.quest_id), 'ok', q.quest_id);
  end if;

  -- 7. interrupt check
  select emergency into v_emerg from sim_state where id = 1;
  if p_source in ('audience', 'sim') and v_emerg is null and z.quest_allowed
     and not v_late then
    -- a partner quest the fan's profile fits comes first; otherwise the crowd quest
    if p_source = 'audience' then
      v_partner := partner_offer(v_band, array[p_entity_id]);
      if v_partner is not null then
        return finish_tap(v_tap, jsonb_build_object('result', 'quest', 'tap_id', v_tap) || v_partner, 'interrupted',
                          (v_partner #>> '{quest,quest_id}')::uuid);
      end if;
    end if;
    select * into q from quests
     where campaign_id is null and status = 'approved' and from_entity = p_entity_id and expires_at > v_now
     order by created_at limit 1 for update;
    if found then
      if not (select quest_allowed from entities where id = q.to_entity) or entity_fill(q.to_entity) >= cfg.density_cap then
        perform close_quest(q.quest_id, 'closed_full', format('%s is full now', entity_name(q.to_entity)), 'warn');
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
    'entity', jsonb_build_object('entity_id', p_entity_id,
                               'wait_min', (select round(wait_min)::int from entity_state where entity_id = p_entity_id))), 'ok');
end $function$
;

-- Presence counts only taps made recently, not late ones that arrived recently.
create or replace function fan_counts(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg game_config; v_window_s double precision;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  -- the simulation runs 30 festival minutes per real minute at 1x (0.5 per second); a real event runs in real time
  select cfg.fan_window_min / (case when cfg.crowd_source = 'fans' then 1.0 / 60 else 0.5 * speed end)
    into v_window_s from sim_state where id = 1;

  return jsonb_build_object(
    'source', cfg.crowd_source,
    'people_per_fan', cfg.people_per_fan,
    'counts', (select coalesce(jsonb_object_agg(c.entity_id, c.fans), '{}') from (
        select latest.entity_id, count(*) as fans from (
          select distinct on (band_id) band_id, entity_id from taps
           where source <> 'sim' and outcome <> 'rejected'
             and received_at > now() - make_interval(secs => v_window_s)
             and ts_client > now() - make_interval(secs => v_window_s)
           order by band_id, received_at desc) latest
         group by latest.entity_id) c));
end $$;

create or replace function partner_last_entity(p_band uuid) returns text
language sql stable set search_path = public as $$
  select entity_id from taps where band_id = p_band and source = 'audience' and outcome <> 'rejected'
     and received_at >= now() - interval '15 minutes' and ts_client >= now() - interval '15 minutes'
   order by received_at desc limit 1
$$;

revoke execute on function tap(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function tap(text, text, text, text, text, text, text) to anon, authenticated;
revoke execute on function fan_counts(text) from public, anon, authenticated;
grant execute on function fan_counts(text) to anon, authenticated;
revoke execute on function partner_last_entity(uuid) from public, anon, authenticated;
