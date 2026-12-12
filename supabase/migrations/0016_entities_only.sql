-- There are only entities: each zone's settings move onto its entity, live numbers are kept per entity,
-- and entity_id is the entity's UUID (stored as text, as it travels in the tap message).

alter table entities
  add column kind text check (kind in ('bar', 'stage', 'gate', 'activation', 'rest', 'stand')),
  add column capacity int,
  add column service_rate real,                          -- people served per minute (bars, gates)
  add column quest_allowed boolean not null default true,
  add column polygon text,                               -- SVG path of the building footprint
  add column display_name text,                          -- only where screens use a shorter name than "name"
  add column short_name text,                            -- label on the map
  add column sort_order int not null default 0,
  add column idle_fill real check (idle_fill between 0 and 1);
alter table entities alter column id type text using id::text;

update entities e set kind = z.kind, capacity = z.capacity, service_rate = z.service_rate, quest_allowed = z.quest_allowed,
       polygon = z.polygon, display_name = nullif(z.name, e.name), short_name = z.short_name, sort_order = z.sort_order,
       idle_fill = z.idle_fill
  from zones z where z.zone_id = e.public_id;
-- an entity with no settings was never in the game (the seed removes these too)
delete from entities where kind is null;
alter table entities alter column kind set not null, alter column capacity set not null, alter column short_name set not null;

alter table zone_state drop constraint zone_state_zone_id_fkey;
alter table zone_history drop constraint zone_history_zone_id_fkey;
alter table taps drop constraint taps_zone_id_fkey;
alter table quests drop constraint quests_from_zone_fkey, drop constraint quests_to_zone_fkey;
alter table scenario drop constraint scenario_headliner_zone_fkey, drop constraint scenario_hot_bar_zone_fkey,
  drop constraint scenario_quiet_zone_fkey;

-- every stored reference changes from the readable slug to the UUID
update zone_state x set zone_id = e.id from entities e where e.public_id = x.zone_id;
update zone_history x set zone_id = e.id from entities e where e.public_id = x.zone_id;
update taps x set zone_id = e.id from entities e where e.public_id = x.zone_id;
update quests x set from_zone = e.id from entities e where e.public_id = x.from_zone;
update quests x set to_zone = e.id from entities e where e.public_id = x.to_zone;
update scenario x set headliner_zone = e.id from entities e where e.public_id = x.headliner_zone;
update scenario x set hot_bar_zone = e.id from entities e where e.public_id = x.hot_bar_zone;
update scenario x set quiet_zone = e.id from entities e where e.public_id = x.quiet_zone;
update demo_fans x set zone_id = e.id from entities e where e.public_id = x.zone_id;
update place_history x set zone_id = e.id from entities e where e.public_id = x.zone_id;
update campaigns x set stand_id = e.id from entities e where e.public_id = x.stand_id;
update campaigns x set brief = jsonb_set(x.brief, '{stand_id}', to_jsonb(x.stand_id)) where x.brief ? 'stand_id';
update demo_campaigns x set brief = jsonb_set(x.brief, '{stand_id}', to_jsonb(e.id))
  from entities e where e.public_id = x.brief ->> 'stand_id';
-- stored tap replies are returned again for duplicates, so they take the new shape too
update taps x set result = (x.result - 'zone') || jsonb_build_object('entity',
         jsonb_build_object('entity_id', x.zone_id, 'wait_min', x.result #> '{zone,wait_min}'))
 where x.result ? 'zone';

alter table zone_state rename to entity_state;
alter table zone_history rename to entity_history;
alter table entity_state rename column zone_id to entity_id;
alter table entity_history rename column zone_id to entity_id;
alter table taps rename column zone_id to entity_id;
alter table quests rename column from_zone to from_entity;
alter table quests rename column to_zone to to_entity;
alter table scenario rename column headliner_zone to headliner_entity;
alter table scenario rename column hot_bar_zone to hot_bar_entity;
alter table scenario rename column quiet_zone to quiet_entity;
alter table demo_fans rename column zone_id to entity_id;
alter table place_history rename column zone_id to entity_id;

alter table entity_state add foreign key (entity_id) references entities (id) on delete cascade;
alter table entity_history add foreign key (entity_id) references entities (id) on delete cascade;
alter table taps add foreign key (entity_id) references entities (id) on delete cascade;
alter table quests add foreign key (from_entity) references entities (id) on delete cascade,
  add foreign key (to_entity) references entities (id) on delete cascade;
alter table scenario add foreign key (headliner_entity) references entities (id) on delete cascade,
  add foreign key (hot_bar_entity) references entities (id) on delete cascade,
  add foreign key (quiet_entity) references entities (id) on delete cascade;
drop table zones;

-- functions whose name or argument names change are dropped first
drop function zone_name(text), zone_fill(text), tap(text, text, text, text, text, text), partner_near_zones(text),
  partner_walk_min(text, text), partner_last_zone(uuid), partner_offer(uuid, text[]);

CREATE OR REPLACE FUNCTION public.entity_name(p_entity text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce((select coalesce(display_name, name) from entities where id = p_entity), p_entity)
$function$
;

CREATE OR REPLACE FUNCTION public.entity_fill(p_entity text)
 RETURNS real
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce((select zs.occupancy::real / nullif(z.capacity, 0)
                     from entity_state zs join entities z on z.id = zs.entity_id where zs.entity_id = p_entity), 0)
$function$
;

CREATE OR REPLACE FUNCTION public.partner_near_entities(p_stand text)
 RETURNS SETOF text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select z.id from entities z join entities e on e.id = p_stand
   where z.kind <> 'stand' and partner_metres(z.lat, z.lng, e.lat, e.lng) <= 150
$function$
;

CREATE OR REPLACE FUNCTION public.partner_walk_min(p_entity text, p_stand text)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select greatest(1, round(partner_metres(z.lat, z.lng, e.lat, e.lng) / 80))::int
    from entities z, entities e where z.id = p_entity and e.id = p_stand
$function$
;

CREATE OR REPLACE FUNCTION public.partner_last_entity(p_band uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select entity_id from taps where band_id = p_band and source = 'audience' and outcome <> 'rejected'
     and received_at >= now() - interval '15 minutes' order by received_at desc limit 1
$function$
;

CREATE OR REPLACE FUNCTION public.quest_json(q quests)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_entity', q.from_entity, 'to_entity', q.to_entity, 
    'window_min', q.window_min, 'cap', case when q.campaign_id is null then q.cap else 0 end, 'accepts', case when q.campaign_id is null then q.accepts + q.sim_accepts else 0 end,
    'status', q.status, 'risk_tier', q.risk_tier, 'expires_at', ms(q.expires_at),
    'completed', case when q.campaign_id is null then q.completed + q.sim_completed else 0 end, 'declined', case when q.campaign_id is null then q.declined else 0 end,
    'created_at', ms(q.created_at), 'closed_at', ms(q.closed_at), 'closed_reason', q.closed_reason,
    'campaign_id', q.campaign_id, 'partner', q.partner)
$function$
;

CREATE OR REPLACE FUNCTION public.quest_card_json(q quests, p_expires timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_entity', q.from_entity, 'to_entity', q.to_entity, 
    'window_min', q.window_min, 'expires_at', p_expires, 'campaign_id', q.campaign_id, 'partner', q.partner)
$function$
;

CREATE OR REPLACE FUNCTION public.close_quest(p_quest uuid, p_status text, p_reason text, p_level text DEFAULT 'info'::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare q quests;
begin
  update quests set status = p_status, closed_reason = p_reason, closed_at = now()
   where quest_id = p_quest and status in ('proposed', 'approved') returning * into q;
  if not found then return; end if;
  update quest_offers set state = 'expired' where quest_id = p_quest and state = 'shown';
  perform add_alert(p_level, format('Quest to %s closed: %s', entity_name(q.to_entity), p_reason), q.quest_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.run_quest_lifecycle()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare q quests; cfg game_config;
begin
  select * into cfg from game_config where id = 1;
  for q in select * from quests where status = 'proposed' and expires_at < now() loop
    perform close_quest(q.quest_id, 'closed_expired', format('approval expired (%s min)', cfg.approval_s / 60));
  end loop;
  for q in select * from quests where status = 'approved' and campaign_id is null loop
    if entity_fill(q.to_entity) >= cfg.density_cap then
      perform close_quest(q.quest_id, 'closed_full', format('%s is full now', entity_name(q.to_entity)), 'warn');
    elsif q.accepts + q.sim_accepts >= q.cap then
      perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
    elsif q.expires_at < now() then
      perform close_quest(q.quest_id, 'closed_expired', 'time window ended');
    end if;
  end loop;
  update quest_offers set state = 'expired' where state = 'shown' and expires_at < now();
  update quest_offers set state = 'expired' where state = 'accepted' and deadline_at < now();
end $function$
;

CREATE OR REPLACE FUNCTION public.tap(p_event_id text, p_band_id text, p_entity_id text, p_type text, p_ts text, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg game_config; z entities; b bands; q quests; o quest_offers;
  v_event uuid; v_band uuid; v_ts timestamptz; v_now timestamptz := now();
  v_tap uuid; v_prev jsonb; v_n int; v_emerg text; v_hype int; v_card timestamptz; v_reply jsonb; v_partner jsonb;
begin
  select * into cfg from game_config where id = 1;

  -- 1. validate. bad_request and unknown_entity are not stored.
  begin
    v_event := p_event_id::uuid;
    v_band := p_band_id::uuid;
    v_ts := p_ts::timestamptz;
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

  -- 2. clock check: the sender's clock may be wrong, but not by more than 10 minutes (sim is exempt)
  if p_source <> 'sim' and abs(extract(epoch from v_now - v_ts)) > cfg.skew_s then
    insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
    values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, 'rejected',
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
      insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
      values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, 'rejected',
              jsonb_build_object('result', 'rejected', 'reason', 'rate_limited'))
      on conflict (event_id) do nothing;
      return jsonb_build_object('result', 'rejected', 'reason', 'rate_limited');
    end if;
  end if;

  -- 5. insert
  insert into taps (event_id, band_id, entity_id, type, source, ts_client, received_at)
  values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, v_now)
  on conflict (event_id) do nothing returning tap_id into v_tap;
  if v_tap is null then  -- a concurrent request with the same event_id won the race
    select result into v_prev from taps where event_id = v_event;
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;
  insert into bands (band_id, source) values (v_band, case when p_source = 'sim' then 'sim' else 'audience' end)
  on conflict do nothing;
  select * into b from bands where band_id = v_band for update;
  if p_source <> 'sim' then
    update entity_state set audience_taps = audience_taps + 1 where entity_id = p_entity_id;
  end if;

  -- 6. completion check: an accepted offer for this entity, before its deadline
  update quest_offers set state = 'expired' where band_id = v_band and state = 'accepted' and deadline_at < v_now;
  select o2.* into o
    from quest_offers o2 join quests qq on qq.quest_id = o2.quest_id
   where o2.band_id = v_band and o2.state = 'accepted' and o2.deadline_at >= v_now and qq.to_entity = p_entity_id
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
     and (p_source = 'sim' or abs(extract(epoch from v_now - v_ts)) <= cfg.late_tap_s) then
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

CREATE OR REPLACE FUNCTION public.ops_approve(p_passcode text, p_quest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if q.risk_tier = 'high' or entity_fill(q.to_entity) >= cfg.density_cap
     or not (select quest_allowed from entities where id = q.to_entity) then
    perform close_quest(q.quest_id, 'closed_by_ops',
                        format('blocked: %s above density cap', entity_name(q.to_entity)), 'critical');
    return jsonb_build_object('result', 'refused', 'reason', 'density');
  end if;
  update quests set status = 'approved', expires_at = now() + make_interval(secs => cfg.quest_duration_s)
   where quest_id = q.quest_id;
  perform add_alert('info', format('Ops approved quest: %s → %s', entity_name(q.from_entity), entity_name(q.to_entity)), q.quest_id);
  return jsonb_build_object('result', 'approved', 'quest_id', q.quest_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.sim_write_state(p_passcode text, p_tab_id text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  for x in select * from jsonb_to_recordset(p_payload -> 'entities')
      as t(entity_id text, occupancy int, queue_len int, wait_min real, forecast_wait_10 real, flag text, confidence real) loop
    update entity_state set occupancy = x.occupancy, queue_len = x.queue_len, wait_min = x.wait_min,
           forecast_wait_10 = x.forecast_wait_10, flag = coalesce(x.flag, 'none'),
           confidence = coalesce(x.confidence, 0), updated_at = now()
     where entity_id = x.entity_id;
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
      as t(from_entity text, to_entity text, title text, body text, copy jsonb,
           risk_tier text, window_min int, cap int, alert text) loop
    -- the server re-checks everything: allowed entities, density below the cap, no open or recent quest
    if (select quest_allowed from entities where id = x.from_entity)
       and (select quest_allowed from entities where id = x.to_entity)
       and entity_fill(x.to_entity) < cfg.density_cap
       and not exists (select 1 from quests where campaign_id is null and from_entity = x.from_entity
                        and (status in ('proposed', 'approved') or created_at > now() - interval '60 seconds')) then
      v_tier := coalesce(x.risk_tier, 'medium');
      -- low risk auto-approves, medium waits for one click and expires after 2 minutes
      insert into quests (from_entity, to_entity, title, body, copy, window_min, cap, status, risk_tier, expires_at)
      values (x.from_entity, x.to_entity, x.title, x.body, coalesce(x.copy, '{}'), 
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
end $function$
;

CREATE OR REPLACE FUNCTION public.snapshot_core(p_band uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'server_now', ms(now()),
    'sim', (select jsonb_build_object('clock', clock, 'speed', speed, 'running', running, 'agents', agents, 'epoch', epoch)
              from sim_state where id = 1),
    'emergency', (select emergency from sim_state where id = 1),
    'entities', (select coalesce(jsonb_object_agg(zs.entity_id, jsonb_build_object(
                'entity_id', zs.entity_id, 'occupancy', zs.occupancy, 'queue_len', zs.queue_len,
                'wait_min', zs.wait_min, 'forecast_wait_10', zs.forecast_wait_10, 'flag', zs.flag,
                'confidence', zs.confidence, 'audience_taps', zs.audience_taps,
                'fill', zs.occupancy::real / nullif(z.capacity, 0))), '{}')
                from entity_state zs join entities z on z.id = zs.entity_id),
    'quests', (select coalesce(jsonb_agg(quest_json(q) order by q.created_at), '[]')
                 from quests q where q.quest_id in (
                   -- crowd quests: every open one and the last 30 closed
                   select quest_id from quests where campaign_id is null and status in ('proposed', 'approved')
                   union all
                   (select quest_id from quests where campaign_id is null and status not in ('proposed', 'approved')
                     order by created_at desc limit 30)
                   union all
                   -- partner quests: one launched per campaign is enough for a screen
                   (select distinct on (campaign_id) quest_id from quests
                     where campaign_id is not null and status = 'approved' order by campaign_id, created_at, quest_id)
                   union all
                   -- and whatever this fan was offered
                   select quest_id from quest_offers where p_band is not null and band_id = p_band
                                                       and shown_at > now() - interval '30 minutes')),
    'offers', (select coalesce(jsonb_agg(offer_json(o)), '[]') from quest_offers o
                where p_band is not null and o.band_id = p_band and o.shown_at > now() - interval '30 minutes'),
    'bands', (select coalesce(jsonb_object_agg(b.band_id, jsonb_build_object(
                'band_id', b.band_id, 'hype_level', b.hype_level, 'last_interrupt_at', ms(b.last_interrupt_at))), '{}')
                from bands b where p_band is not null and b.band_id = p_band)
  )
$function$
;

CREATE OR REPLACE FUNCTION public.ops_snapshot(p_passcode text, p_band_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'audience', (select coalesce(jsonb_agg(jsonb_build_object('band_id', md5(t.band_id::text), 'entity_id', t.entity_id,
                'ts', ms(t.received_at), 'own', t.band_id = v_band) order by t.received_at), '[]')
                   from (select * from taps where source <> 'sim' and outcome <> 'rejected'
                            and received_at > now() - interval '90 seconds'
                          order by received_at desc limit 400) t),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'actual', h.actual,
                'forecast_no_quest', h.forecast_no_quest) order by h.id), '[]')
                  from (select * from sim_history order by id desc limit 120) h));
end $function$
;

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

CREATE OR REPLACE FUNCTION public.partner_brief_errors(b jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare errors text[] := '{}'; lang text; k text; v jsonb; t text;
begin
  if jsonb_typeof(b -> 'partner_name') is distinct from 'string'
     or not exists (select 1 from entities where id = b ->> 'stand_id' and name = b ->> 'partner_name') then
    errors := errors || 'Choose a partner and a stand.'::text; end if;
  if coalesce(b ->> 'reward', '') not in ('none', 'fast_lane', 'sample', 'merch', 'ride_pass') then
    errors := errors || 'Choose a reward.'::text; end if;
  if partner_bad_interests(b -> 'interests') then errors := errors || 'Choose up to 5 interests.'::text; end if;
  if coalesce(b ->> 'language', '') not in ('any', 'ro', 'en', 'other') then errors := errors || 'Choose a language.'::text; end if;
  if not partner_int_between(b -> 'cap', 50, 1000) then errors := errors || 'The cap must be 50 to 1000.'::text; end if;
  foreach lang in array array['en', 'ro'] loop
    foreach k in array array['title', 'body', 'disclaimer'] loop
      v := b #> array['copy', lang, k];
      t := trim(coalesce(v #>> '{}', ''));
      if jsonb_typeof(v) is distinct from 'string' or (t = '' and k <> 'disclaimer')
         or length(t) > (case k when 'title' then 40 when 'body' then 140 else 200 end) then
        errors := errors || format('Check the %s %s.', upper(lang), k);
      end if;
    end loop;
  end loop;
  if exists (select 1 from entities where id = b ->> 'stand_id' and quest_allowed = false and kind <> 'stand') then
    errors := errors || 'No quest can send people to that place (no-quest entity).'::text; end if;
  if coalesce(b ->> 'type', '') not in ('sample', 'merch', 'challenge') then
    errors := errors || 'Choose a campaign type.'::text; end if;
  return errors;
end $function$
;

CREATE OR REPLACE FUNCTION public.partner_estimate(p_partner_id text, p_input jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_partner uuid := p_partner_id::uuid; v_stand text := p_input ->> 'stand_id'; v_interests text[];
begin
  if partner_bad_interests(p_input -> 'interests') or not partner_int_between(p_input -> 'cap', 50, 1000)
     or coalesce(p_input ->> 'language', '') not in ('any', 'ro', 'en', 'other')
     or not exists (select 1 from entities where id = v_stand) then
    raise exception 'invalid estimate request' using errcode = '22023';
  end if;
  insert into partner_estimates (partner_id, at) values (v_partner, now())
  on conflict (partner_id) do update set at = excluded.at where partner_estimates.at <= now() - interval '10 seconds';
  if not found then return to_jsonb('too_soon'::text); end if;
  v_interests := partner_interest_set(p_input -> 'interests');
  return partner_make_estimate(partner_audience(v_stand, v_interests, p_input ->> 'language'),
    coalesce((select max(entity_fill(z)) from partner_near_entities(v_stand) z), 0), (p_input ->> 'cap')::int,
    (select salt from partner_secret) || v_stand || array_to_string(v_interests, ',') || (p_input ->> 'language'));
end $function$
;

CREATE OR REPLACE FUNCTION public.ops_campaigns(p_passcode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_agg(partner_campaign_json(c) || jsonb_build_object('estimate', partner_make_estimate(
            partner_audience(c.stand_id, c.interests, c.language),
            coalesce((select max(entity_fill(z)) from partner_near_entities(c.stand_id) z), 0), c.cap,
            (select salt from partner_secret) || c.campaign_id::text)) order by c.seq desc), '[]') from campaigns c);
end $function$
;

CREATE OR REPLACE FUNCTION public.ops_campaign_decide(p_passcode text, p_campaign_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c campaigns; q quests;
begin
  perform ops_check(p_passcode);
  select * into c from campaigns where campaign_id = p_campaign_id for update;
  if not found or coalesce(p_action, '') not in ('approve', 'reject', 'end')
     or c.status <> all (case when p_action = 'end' then array['live', 'paused'] else array['pending'] end) then
    return jsonb_build_object('result', 'refused');
  end if;
  if p_action = 'approve' then
    update campaigns set status = 'live', approved_at = now() where campaign_id = c.campaign_id;
  else
    update campaigns set status = case when p_action = 'end' then 'closed' else 'rejected' end
     where campaign_id = c.campaign_id;
    for q in select * from quests where campaign_id = c.campaign_id and status = 'approved' loop
      perform close_quest(q.quest_id, 'closed_by_ops', 'ended by ops');
    end loop;
  end if;
  return jsonb_build_object('result', 'ok');
end $function$
;

CREATE OR REPLACE FUNCTION public.partner_tick(p_passcode text, p_tab_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h sim_host; c campaigns; bar record; q quests; v_accepts int; v_walk int; v_ok boolean; v_name text;
        v_emergency boolean; v_clock real; v_want jsonb;
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then return; end if;
  select emergency is not null, clock into v_emergency, v_clock from sim_state where id = 1;

  -- the campaign's cap ends it
  update campaigns k set status = 'closed'
   where k.status = 'live' and k.cap <= (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id);

  -- where each campaign should be live right now: a crowded place (never a no-quest entity), a short walk
  -- from a stand with room. A launched quest holds a little longer (70%) so it does not flicker.
  select coalesce(jsonb_agg(w), '[]') into v_want from (

    select k.campaign_id, z.id as from_entity, k.stand_id, partner_walk_min(z.id, k.stand_id) as walk
      from campaigns k
      join entities z on z.quest_allowed and z.id <> k.stand_id
      join entity_state s on s.entity_id = z.id
      left join quests e on e.campaign_id = k.campaign_id and e.from_entity = z.id and e.status = 'approved'
     where k.status = 'live' and not v_emergency
       and (entity_fill(z.id) >= case when e.quest_id is null then 0.8 else 0.7 end - 0.0001
            or s.wait_min >= case when e.quest_id is null then 12 else 10.5 end
            or s.flag = 'bottleneck')
       and partner_walk_min(z.id, k.stand_id) <= 5
       and entity_fill(k.stand_id) < case when e.quest_id is null then 0.6 else 0.7 end - 0.0001
       and not exists (select 1 from partner_near_entities(k.stand_id) n where n <> z.id and entity_fill(n) >= 0.8)
  ) w;

  update quest_offers set state = 'expired' where state = 'shown' and quest_id in (
    select pq.quest_id from quests pq where pq.campaign_id is not null and pq.status = 'approved'
       and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
                        where w.campaign_id = pq.campaign_id and w.from_entity = pq.from_entity));
  update quests pq set status = 'closed_expired', closed_reason = 'paused', closed_at = now()
   where pq.campaign_id is not null and pq.status = 'approved'
     and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
                      where w.campaign_id = pq.campaign_id and w.from_entity = pq.from_entity);

  -- relaunching reopens the same record: one per campaign and place, however often the crowd moves
  update quests pq set status = 'approved', closed_reason = null, closed_at = null, expires_at = now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
   where pq.campaign_id = w.campaign_id and pq.from_entity = w.from_entity and pq.status <> 'approved'
     and pq.quest_id = (select x.quest_id from quests x where x.campaign_id = w.campaign_id and x.from_entity = w.from_entity
                          order by x.created_at desc, x.quest_id limit 1)
     and not exists (select 1 from quests y where y.campaign_id = w.campaign_id and y.from_entity = w.from_entity and y.status = 'approved');

  insert into quests (from_entity, to_entity, campaign_id, partner, title, body, copy, window_min, cap, status, risk_tier, expires_at)
  select w.from_entity, w.stand_id, k.campaign_id,
         jsonb_build_object('name', en.name, 'demo', k.demo, 'reward', k.brief -> 'reward', 'disclaimer', jsonb_build_object(
           'en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         1000000, 'approved', 'low', now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text, stand_id text, walk int)
    join campaigns k using (campaign_id)
    join entities en on en.id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_entity = w.from_entity);

  perform demo_fans_step();

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from entity_history where clock > v_clock - 1) then
    insert into entity_history (entity_id, clock, fill, wait_min)
    select s.entity_id, v_clock, entity_fill(s.entity_id), s.wait_min from entity_state s;
    delete from entity_history where clock < v_clock - 120;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.partner_simulated(p_stand text, p_interests text[], p_language text)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(sum(floor(zs.occupancy * 0.3::numeric
           * case when cardinality(p_interests) = 0 then 1 else 1 - power(0.75::numeric, cardinality(p_interests)) end
           * case p_language when 'any' then 1 when 'ro' then 0.7 when 'en' then 0.25 else 0.05 end)), 0)::int
    from entity_state zs where zs.entity_id in (select partner_near_entities(p_stand))
$function$
;

CREATE OR REPLACE FUNCTION public.partner_audience(p_stand text, p_interests text[], p_language text)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select (select count(*)::int from profiles p
           where partner_eligible(p, p_interests, p_language)
             and partner_last_entity(p.band_id) in (select partner_near_entities(p_stand)))
       + partner_simulated(p_stand, p_interests, p_language)
$function$
;

CREATE OR REPLACE FUNCTION public.partner_offer(p_band uuid, p_entities text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare cfg game_config; b bands; q quests; o quest_offers; v_expires timestamptz;
begin
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select * into cfg from game_config where id = 1;
  select * into b from bands where band_id = p_band for update;
  if b.last_interrupt_at is not null and now() - b.last_interrupt_at < make_interval(secs => cfg.cooldown_s) then
    return null;
  end if;
  select qq.* into q from quests qq
    join campaigns c using (campaign_id)
    join profiles p on p.band_id = p_band
   where c.status = 'live' and qq.status = 'approved' and qq.expires_at > now() and qq.from_entity = any (p_entities)
     and partner_eligible(p, c.interests, c.language)
     and not exists (select 1 from quest_offers x join quests y using (quest_id)
                      where x.band_id = p_band and y.campaign_id = c.campaign_id)
   order by (select sum(completed) from quests where campaign_id = c.campaign_id), c.seq
   limit 1;
  if not found then return null; end if;
  v_expires := least(now() + make_interval(mins => q.window_min), q.expires_at);
  insert into quest_offers (quest_id, band_id, shown_at, expires_at) values (q.quest_id, p_band, now(), v_expires)
  returning * into o;
  update bands set last_interrupt_at = now() where band_id = p_band;
  return jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, v_expires));
end $function$
;

CREATE OR REPLACE FUNCTION public.partner_pop(p_band_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_band uuid := p_band_id::uuid; v_entity text; v_open jsonb; v_entities text[];
begin
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at)) into v_open
    from quest_offers o join quests q using (quest_id) join campaigns c using (campaign_id)
    join profiles p on p.band_id = o.band_id
   where c.status = 'live' and o.band_id = v_band and o.state = 'shown' and o.expires_at > now() and q.status = 'approved'
     and partner_eligible(p, c.interests, c.language)
   order by o.shown_at desc limit 1;
  if v_open is not null then return v_open; end if;
  v_entity := partner_last_entity(v_band);
  if v_entity is null then return null; end if;
  -- near: at the crowded bar or within 150 m of it; never from a no-quest entity
  v_entities := array(select distinct q.from_entity from quests q
                     join entities bar on bar.id = q.from_entity
                     join entities me on me.id = v_entity and me.quest_allowed
                    where q.campaign_id is not null and q.status = 'approved'
                      and partner_metres(me.lat, me.lng, bar.lat, bar.lng) <= 150);
  return partner_offer(v_band, v_entities);
end $function$
;

CREATE OR REPLACE FUNCTION public.partner_patterns(p_stand_id text, p_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('entity_id', s.entity_id, 'fill', entity_fill(s.entity_id), 'wait_min', s.wait_min,
    'past', (select coalesce(jsonb_agg(p.fill order by (p.hour < 6), p.hour), '[]') from place_history p
              where p.entity_id = s.entity_id and p.day = (select max(day) from place_history)),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'fill', h.fill, 'wait_min', h.wait_min)
                  order by h.clock), '[]') from entity_history h
                 where h.entity_id = s.entity_id and h.clock >= (select clock from sim_state where id = 1) - 30))
    order by s.entity_id), '[]')
    from campaigns c, entity_state s
   where c.campaign_id = p_campaign_id and c.stand_id = p_stand_id
     and s.entity_id in (select partner_near_entities(c.stand_id))
$function$
;

CREATE OR REPLACE FUNCTION public.demo_fans_step()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f demo_fans; offer jsonb; o record; n int := 0; v_roll int;
begin
  if (select emergency from sim_state where id = 1) is not null then return; end if;

  for f in select d.* from demo_fans d join profiles p using (band_id)
            where p.partner_offers and exists (select 1 from quests q where q.campaign_id is not null
                                                 and q.status = 'approved' and q.from_entity = d.entity_id)
            order by md5(d.band_id::text) loop
    exit when n >= 5;
    insert into bands (band_id, source) values (f.band_id, 'sim') on conflict do nothing;
    offer := partner_offer(f.band_id, array[f.entity_id]);
    continue when offer is null;
    n := n + 1;
    v_roll := abs(hashtext(f.band_id::text || (offer #>> '{quest,campaign_id}'))::bigint) % 10;
    if v_roll < 6 then
      update quest_offers x set state = 'accepted', accepted_at = now(), deadline_at = now() + make_interval(mins => q.window_min)
        from quests q where q.quest_id = x.quest_id and x.offer_id = (offer ->> 'offer_id')::uuid;
      update quests set accepts = accepts + 1 where quest_id = (offer #>> '{quest,quest_id}')::uuid;
    else
      update quest_offers set state = 'declined' where offer_id = (offer ->> 'offer_id')::uuid;
      update quests set declined = declined + 1 where quest_id = (offer #>> '{quest,quest_id}')::uuid;
    end if;
  end loop;

  for o in select x.offer_id, q.quest_id, q.campaign_id
             from quest_offers x join quests q using (quest_id) join demo_fans d on d.band_id = x.band_id
            where x.state = 'accepted' and q.campaign_id is not null
              and x.accepted_at <= now() - make_interval(secs => partner_walk_min(q.from_entity, q.to_entity) * 10)
              and abs(hashtext('arrive' || x.band_id::text || q.campaign_id::text)::bigint) % 10 < 7 loop
    if exists (select 1 from campaigns k where k.campaign_id = o.campaign_id and k.status = 'live'
                and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
      update quest_offers set state = 'completed', completed_at = now() where offer_id = o.offer_id;
      update quests set completed = completed + 1 where quest_id = o.quest_id;
    else
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
    end if;
  end loop;
end $function$
;

revoke execute on function entity_name(text), entity_fill(text), tap(text, text, text, text, text, text),
  partner_near_entities(text), partner_walk_min(text, text), partner_last_entity(uuid), partner_offer(uuid, text[])
  from public, anon, authenticated;
grant execute on function tap(text, text, text, text, text, text) to anon, authenticated;
