-- Partner quests (docs/superpowers/specs/2026-12-12-partner-quests-design.md). A partner's activation is a
-- quest that launches when conditions are right. Replaces the offer cards of 0005 and 0006.

drop function partner_offer_answer(text, text, boolean);
drop function partner_allowed(partner_alerts);
drop function partner_campaign_json(campaigns) cascade;
drop function partner_block_reason(jsonb);
drop function partner_has_alcohol(jsonb);
drop function profile_get(text);
drop function profile_delete(text);
drop function partner_is_near(uuid, text);
drop function partner_audience(text, text[], text);
drop function partner_simulated(text, text[], text);
drop function partner_near_zones(text);
drop table partner_alerts;

delete from campaigns;
alter table campaigns drop column activation_zone, drop column alert_cap, drop column duration_min,
  drop column sim_sent, drop column block_reason;
alter table campaigns add column stand_id text not null, add column cap int not null;

alter table zones drop constraint zones_kind_check;
alter table zones add constraint zones_kind_check check (kind in ('bar', 'stage', 'gate', 'activation', 'rest', 'stand'));
alter table quests add column campaign_id uuid references campaigns (campaign_id) on delete cascade,
                   add column partner jsonb;

create table zone_history (zone_id text not null references zones (zone_id) on delete cascade,
  clock real not null, fill real not null, wait_min real not null);
alter table zone_history enable row level security;
revoke all on zone_history from anon, authenticated;

-- ---------------------------------------------------------------- distances (stands are entities)

create function partner_metres(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select sqrt(power((lat1 - lat2) * 110540, 2) + power((lng1 - lng2) * 111320 * cos(radians(lat2)), 2))
$$;

create function partner_near_zones(p_stand text) returns setof text
language sql stable set search_path = public as $$
  select z.zone_id from zones z join entities e on e.public_id = p_stand
   where z.kind <> 'stand' and partner_metres(z.lat, z.lng, e.lat, e.lng) <= 150
$$;

create function partner_walk_min(p_zone text, p_stand text) returns int
language sql stable set search_path = public as $$
  select greatest(1, round(partner_metres(z.lat, z.lng, e.lat, e.lng) / 80))::int
    from zones z, entities e where z.zone_id = p_zone and e.public_id = p_stand
$$;

-- The band's last tap, if it was in the last 15 minutes.
create function partner_last_zone(p_band uuid) returns text
language sql stable set search_path = public as $$
  select zone_id from taps where band_id = p_band and source = 'audience' and outcome <> 'rejected'
     and received_at >= now() - interval '15 minutes' order by received_at desc limit 1
$$;

create function partner_simulated(p_stand text, p_interests text[], p_language text) returns int
language sql stable set search_path = public as $$
  select coalesce(sum(floor(zs.occupancy * 0.3::numeric
           * case when cardinality(p_interests) = 0 then 1 else 1 - power(0.75::numeric, cardinality(p_interests)) end
           * case p_language when 'any' then 1 when 'ro' then 0.7 when 'en' then 0.25 else 0.05 end)), 0)::int
    from zone_state zs where zs.zone_id in (select partner_near_zones(p_stand))
$$;

create function partner_audience(p_stand text, p_interests text[], p_language text) returns int
language sql stable set search_path = public as $$
  select (select count(*)::int from profiles p
           where partner_eligible(p, p_interests, p_language)
             and partner_last_zone(p.band_id) in (select partner_near_zones(p_stand)))
       + partner_simulated(p_stand, p_interests, p_language)
$$;

-- ---------------------------------------------------------------- briefs

create or replace function partner_brief_errors(b jsonb) returns text[]
language plpgsql stable set search_path = public as $$
declare errors text[] := '{}'; lang text; k text; v jsonb; t text;
begin
  if jsonb_typeof(b -> 'partner_name') is distinct from 'string'
     or not exists (select 1 from entities where public_id = b ->> 'stand_id' and name = b ->> 'partner_name') then
    errors := errors || 'Choose a partner and a stand.'::text; end if;
  if coalesce(b ->> 'reward', '') not in ('none', 'fast_lane', 'sample', 'merch_discount', 'ride_pass') then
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
  return errors;
end $$;

create or replace function partner_submit(p_partner_id text, p_brief jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_partner uuid := p_partner_id::uuid; errors text[]; v_brief jsonb; c campaigns; v_copy jsonb;
begin
  errors := partner_brief_errors(p_brief);
  if cardinality(errors) > 0 then
    return jsonb_build_object('result', 'rejected', 'errors', to_jsonb(errors));
  end if;
  select jsonb_object_agg(l, jsonb_build_object('title', trim(p_brief #>> array['copy', l, 'title']),
           'body', trim(p_brief #>> array['copy', l, 'body']), 'disclaimer', trim(p_brief #>> array['copy', l, 'disclaimer'])))
    into v_copy from unnest(array['en', 'ro']) l;
  v_brief := jsonb_build_object('partner_name', p_brief -> 'partner_name', 'stand_id', p_brief -> 'stand_id',
    'interests', to_jsonb(partner_interest_set(p_brief -> 'interests')), 'language', p_brief -> 'language',
    'reward', p_brief -> 'reward', 'cap', p_brief -> 'cap', 'copy', v_copy);
  insert into campaigns (partner_id, brief, stand_id, interests, language, cap, status)
  values (v_partner, v_brief, v_brief ->> 'stand_id', partner_interest_set(v_brief -> 'interests'),
          v_brief ->> 'language', (v_brief ->> 'cap')::int, 'pending')
  returning * into c;
  return jsonb_build_object('result', 'pending', 'campaign_id', c.campaign_id);
end $$;

create or replace function partner_estimate(p_partner_id text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_partner uuid := p_partner_id::uuid; v_stand text := p_input ->> 'stand_id'; v_interests text[];
begin
  if partner_bad_interests(p_input -> 'interests') or not partner_int_between(p_input -> 'cap', 50, 1000)
     or coalesce(p_input ->> 'language', '') not in ('any', 'ro', 'en', 'other')
     or not exists (select 1 from entities where public_id = v_stand) then
    raise exception 'invalid estimate request' using errcode = '22023';
  end if;
  insert into partner_estimates (partner_id, at) values (v_partner, now())
  on conflict (partner_id) do update set at = excluded.at where partner_estimates.at <= now() - interval '10 seconds';
  if not found then return to_jsonb('too_soon'::text); end if;
  v_interests := partner_interest_set(p_input -> 'interests');
  return partner_make_estimate(partner_audience(v_stand, v_interests, p_input ->> 'language'),
    coalesce((select max(zone_fill(z)) from partner_near_zones(v_stand) z), 0), (p_input ->> 'cap')::int,
    (select salt from partner_secret) || v_stand || array_to_string(v_interests, ',') || (p_input ->> 'language'));
end $$;

-- ---------------------------------------------------------------- quest JSON carries the partner

create or replace function quest_card_json(q quests, p_expires timestamptz) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_zone', q.from_zone, 'to_zone', q.to_zone, 'reward_lei', q.reward_lei,
    'window_min', q.window_min, 'expires_at', p_expires, 'campaign_id', q.campaign_id, 'partner', q.partner)
$$;

create or replace function quest_json(q quests) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_zone', q.from_zone, 'to_zone', q.to_zone, 'reward_lei', q.reward_lei,
    'window_min', q.window_min, 'cap', q.cap, 'accepts', q.accepts + q.sim_accepts,
    'status', q.status, 'risk_tier', q.risk_tier, 'expires_at', ms(q.expires_at),
    'completed', q.completed + q.sim_completed, 'declined', q.declined,
    'created_at', ms(q.created_at), 'closed_at', ms(q.closed_at), 'closed_reason', q.closed_reason,
    'campaign_id', q.campaign_id, 'partner', q.partner)
$$;

-- ---------------------------------------------------------------- offering a partner quest

-- Offers the fan a launched partner quest reachable from one of the zones. Used by tap() and partner_pop().
-- The fewest accepts wins; one offer per campaign per band; one interrupt per cooldown.
create function partner_offer(p_band uuid, p_zones text[]) returns jsonb
language plpgsql set search_path = public as $$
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
   where qq.status = 'approved' and qq.expires_at > now() and qq.from_zone = any (p_zones)
     and partner_eligible(p, c.interests, c.language)
     and not exists (select 1 from quest_offers x join quests y using (quest_id)
                      where x.band_id = p_band and y.campaign_id = c.campaign_id)
   order by (select sum(accepts) from quests where campaign_id = c.campaign_id), c.seq
   limit 1;
  if not found then return null; end if;
  v_expires := least(now() + make_interval(mins => q.window_min), q.expires_at);
  insert into quest_offers (quest_id, band_id, shown_at, expires_at) values (q.quest_id, p_band, now(), v_expires)
  returning * into o;
  update bands set last_interrupt_at = now() where band_id = p_band;
  return jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, v_expires));
end $$;

-- The app pop-up: no new tap needed. Returns the open offer, a new one, or null.
create function partner_pop(p_band_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_band uuid := p_band_id::uuid; v_zone text; v_open jsonb; v_zones text[];
begin
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at)) into v_open
    from quest_offers o join quests q using (quest_id) join campaigns c using (campaign_id)
    join profiles p on p.band_id = o.band_id
   where o.band_id = v_band and o.state = 'shown' and o.expires_at > now() and q.status = 'approved'
     and partner_eligible(p, c.interests, c.language)
   order by o.shown_at desc limit 1;
  if v_open is not null then return v_open; end if;
  v_zone := partner_last_zone(v_band);
  if v_zone is null then return null; end if;
  -- near: at the crowded bar, or within 150 m of the stand
  v_zones := array(select distinct from_zone from quests
                    where campaign_id is not null and status = 'approved'
                      and (from_zone = v_zone or v_zone in (select partner_near_zones(to_zone))));
  return partner_offer(v_band, v_zones);
end $$;

-- ---------------------------------------------------------------- launching and pausing (sim host)

create or replace function partner_tick(p_passcode text, p_tab_id text) returns void
language plpgsql security definer set search_path = public as $$
declare h sim_host; c campaigns; bar record; q quests; v_accepts int; v_walk int; v_ok boolean; v_name text;
        v_emergency boolean; v_clock real;
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then return; end if;
  select emergency is not null, clock into v_emergency, v_clock from sim_state where id = 1;

  for c in select * from campaigns where status = 'live' order by seq loop
    select coalesce(sum(accepts), 0) into v_accepts from quests where campaign_id = c.campaign_id;
    select name into v_name from entities where public_id = c.stand_id;
    for bar in select z.zone_id, s.flag from zones z join zone_state s using (zone_id)
                where z.kind = 'bar' and z.quest_allowed and z.zone_id <> c.stand_id order by z.sort_order loop
      v_walk := partner_walk_min(bar.zone_id, c.stand_id);
      v_ok := not v_emergency and bar.flag = 'bottleneck' and v_walk <= 5 and v_accepts < c.cap
              and not exists (select 1 from partner_near_zones(c.stand_id) z where zone_fill(z) >= 0.8);
      select * into q from quests
       where campaign_id = c.campaign_id and from_zone = bar.zone_id and status = 'approved';
      if v_ok and not found then
        insert into quests (from_zone, to_zone, campaign_id, partner, title, body, copy, reward_lei, window_min, cap,
                            status, risk_tier, expires_at)
        values (bar.zone_id, c.stand_id, c.campaign_id,
          jsonb_build_object('name', v_name, 'reward', c.brief -> 'reward', 'disclaimer', jsonb_build_object(
            'en', c.brief #> '{copy,en,disclaimer}', 'ro', c.brief #> '{copy,ro,disclaimer}')),
          c.brief #>> '{copy,en,title}', c.brief #>> '{copy,en,body}', c.brief -> 'copy', 0,
          ceil(v_walk * 1.5) + 2, c.cap - v_accepts, 'approved', 'low', now() + interval '1 day');
      elsif not v_ok and found then
        perform close_quest(q.quest_id, 'closed_expired', 'paused');
      end if;
    end loop;
  end loop;

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from zone_history where clock > v_clock - 1) then
    insert into zone_history (zone_id, clock, fill, wait_min)
    select s.zone_id, v_clock, zone_fill(s.zone_id), s.wait_min from zone_state s;
    delete from zone_history where clock < v_clock - 120;
  end if;
end $$;

-- ---------------------------------------------------------------- what partners and ops read

create function partner_campaign_json(c campaigns) returns jsonb
language sql stable set search_path = public as $$
  with total as (
    select count(o.offer_id)::int as offered,
           count(o.accepted_at)::int as accepted,
           count(*) filter (where o.state = 'declined')::int as declined,
           count(o.completed_at)::int as completed
      from quests q join quest_offers o using (quest_id) where q.campaign_id = c.campaign_id
  ), seed as (select salt || c.campaign_id as s from partner_secret)
  select c.brief || jsonb_build_object(
    'campaign_id', c.campaign_id, 'partner_id', c.partner_id, 'status', c.status,
    'created_at', ms(c.created_at), 'approved_at', ms(c.approved_at),
    'launched', exists (select 1 from quests where campaign_id = c.campaign_id and status = 'approved'),
    'results', (select jsonb_build_object(
      'offered', partner_count(offered, s || 'offered'), 'accepted', partner_count(accepted, s || 'accepted'),
      'declined', partner_count(declined, s || 'declined'), 'completed', partner_count(completed, s || 'completed'))
      from total, seed))
$$;

create or replace function partner_campaigns(p_partner_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(partner_campaign_json(c) order by c.seq desc), '[]')
    from campaigns c where c.partner_id = p_partner_id::uuid
$$;

-- Zone totals around the partner's own stand: now and the last 30 festival minutes.
create function partner_patterns(p_partner_id text, p_campaign_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('zone_id', s.zone_id, 'fill', zone_fill(s.zone_id), 'wait_min', s.wait_min,
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'fill', h.fill, 'wait_min', h.wait_min)
                  order by h.clock), '[]') from zone_history h
                 where h.zone_id = s.zone_id and h.clock >= (select clock from sim_state where id = 1) - 30))
    order by s.zone_id), '[]')
    from campaigns c, zone_state s
   where c.campaign_id = p_campaign_id and c.partner_id = p_partner_id::uuid
     and s.zone_id in (select partner_near_zones(c.stand_id))
$$;

create or replace function ops_campaigns(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_agg(partner_campaign_json(c) || jsonb_build_object('estimate', partner_make_estimate(
            partner_audience(c.stand_id, c.interests, c.language),
            coalesce((select max(zone_fill(z)) from partner_near_zones(c.stand_id) z), 0), c.cap,
            (select salt from partner_secret) || c.campaign_id::text)) order by c.seq desc), '[]') from campaigns c);
end $$;

create or replace function ops_campaign_decide(p_passcode text, p_campaign_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c campaigns; q quests;
begin
  perform ops_check(p_passcode);
  select * into c from campaigns where campaign_id = p_campaign_id for update;
  if not found or coalesce(p_action, '') not in ('approve', 'reject', 'end')
     or c.status <> (case when p_action = 'end' then 'live' else 'pending' end) then
    return jsonb_build_object('result', 'refused');
  end if;
  if p_action = 'approve' then
    -- the tap point at the stand; a stand that is already a game zone keeps that zone
    insert into zones (zone_id, entity_public_id, name, short_name, kind, capacity, quest_allowed, lat, lng, sort_order)
    select e.public_id, e.public_id, e.name, e.name, 'stand', 1, false, e.lat, e.lng, 1000
      from entities e where e.public_id = c.stand_id
    on conflict (zone_id) do nothing;
    update campaigns set status = 'live', approved_at = now() where campaign_id = c.campaign_id;
  else
    update campaigns set status = case when p_action = 'end' then 'closed' else 'rejected' end
     where campaign_id = c.campaign_id;
    for q in select * from quests where campaign_id = c.campaign_id and status = 'approved' loop
      perform close_quest(q.quest_id, 'closed_by_ops', 'ended by ops');
    end loop;
  end if;
  return jsonb_build_object('result', 'ok');
end $$;

create function profile_get(p_band_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select partner_profile_json(p) from profiles p where p.band_id = p_band_id::uuid),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('switch', l.switch, 'value', l.value, 'at', ms(l.at),
              'policy_version', l.policy_version, 'age_band', l.age_band) order by l.id), '[]')
              from consent_log l where l.band_id = p_band_id::uuid))
$$;

create function profile_delete(p_band_id text) returns void
language sql security definer set search_path = public as $$
  delete from profiles where band_id = p_band_id::uuid;
  delete from consent_log where band_id = p_band_id::uuid;
$$;

-- ---------------------------------------------------------------- tap, accept, sim state (from 0002, patched)

create or replace function tap(
  p_event_id text, p_band_id text, p_zone_id text, p_type text, p_ts text, p_source text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg game_config; z zones; b bands; q quests; o quest_offers;
  v_event uuid; v_band uuid; v_ts timestamptz; v_now timestamptz := now();
  v_tap uuid; v_prev jsonb; v_n int; v_emerg text; v_hype int; v_card timestamptz; v_reply jsonb; v_partner jsonb;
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
    -- a partner quest the fan's profile fits comes first; otherwise the crowd quest
    if p_source = 'audience' then
      v_partner := partner_offer(v_band, array[p_zone_id]);
      if v_partner is not null then
        return finish_tap(v_tap, jsonb_build_object('result', 'quest', 'tap_id', v_tap) || v_partner, 'interrupted',
                          (v_partner #>> '{quest,quest_id}')::uuid);
      end if;
    end if;
    select * into q from quests
     where campaign_id is null and status = 'approved' and from_zone = p_zone_id and expires_at > v_now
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

create or replace function quest_accept(p_offer_id text, p_band_id text) returns jsonb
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
  -- partner quests: the profile must still fit, and the cap is for the whole campaign
  if q.campaign_id is not null then
    perform 1 from campaigns where campaign_id = q.campaign_id for update;
    if not exists (select 1 from profiles p join campaigns c on c.campaign_id = q.campaign_id
                    where p.band_id = v_band and partner_eligible(p, c.interests, c.language)) then
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
      return jsonb_build_object('result', 'closed', 'reason', 'ops');
    end if;
    if (select sum(accepts) from quests where campaign_id = q.campaign_id)
         >= (select cap from campaigns where campaign_id = q.campaign_id) then
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
      perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
      return jsonb_build_object('result', 'closed', 'reason', 'full');
    end if;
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

create or replace function sim_write_state(p_passcode text, p_tab_id text, p_payload jsonb) returns jsonb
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
       and not exists (select 1 from quests where campaign_id is null and from_zone = x.from_zone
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

create or replace function reset_live_data() returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from zone_history;
  delete from campaigns;
  delete from partner_estimates;
  delete from consent_log;
  delete from profiles;
  delete from quest_offers;
  delete from quests;
  delete from alerts;
  delete from taps;
  delete from bands;
  delete from sim_history;
  delete from zones where kind = 'stand';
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
end $$;

-- New functions are executable by anon on Supabase by default: revoke, then grant only the app's calls.
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
            where pronamespace = 'public'::regnamespace
              and (proname like 'partner\_%' or proname like 'profile\_%') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke execute on function reset_live_data() from public, anon, authenticated;
grant execute on function profile_get(text), profile_save(text, jsonb), profile_delete(text), partner_pop(text),
  partner_estimate(text, jsonb), partner_submit(text, jsonb), partner_campaigns(text), partner_patterns(text, uuid),
  partner_tick(text, text) to anon, authenticated;
