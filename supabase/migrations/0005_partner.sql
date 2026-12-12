-- Profiles, consent and partner campaigns (docs/campaign-flow.md). Mirrors src/lib/partnerRules.ts and
-- src/mock/partner.ts. All five tables are LIVE data: reset_live_data() wipes them.
-- The browser cannot read or write them; everything goes through the functions below.

create table profiles (
  band_id             uuid primary key,
  age_band            text not null check (age_band in ('14-15', '16-17', '18+')),
  interests           text[] not null default '{}',
  language            text not null check (language in ('ro', 'en', 'other')),
  personalised_quests boolean not null default false,
  location            boolean not null default false,
  partner_offers      boolean not null default false,
  check (not partner_offers or age_band = '18+'),
  check (not (personalised_quests or location) or age_band <> '14-15')
);

create table consent_log (
  id             bigint generated always as identity primary key,
  band_id        uuid not null,
  switch         text not null,
  value          boolean not null,
  at             timestamptz not null default now(),
  policy_version text not null,
  age_band       text not null
);

create table campaigns (
  campaign_id     uuid primary key default gen_random_uuid(),
  seq             bigint generated always as identity,
  partner_id      uuid not null,
  brief           jsonb not null,          -- validated, whitelisted fields only
  activation_zone text not null references zones (zone_id) on delete cascade,
  interests       text[] not null,
  language        text not null,
  alert_cap       int not null,
  duration_min    int not null,
  status          text not null check (status in ('blocked', 'pending', 'live', 'closed', 'rejected')),
  block_reason    text,
  created_at      timestamptz not null default now(),
  approved_at     timestamptz,
  ends_at         timestamptz,
  sim_sent        int not null default 0
);

create table partner_alerts (
  offer_id    uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns (campaign_id) on delete cascade,
  band_id     uuid not null,
  state       text not null default 'shown' check (state in ('shown', 'interested', 'dismissed', 'expired', 'withdrawn')),
  shown_at    timestamptz not null default now(),
  expires_at  timestamptz not null,
  visited_at  timestamptz,
  unique (campaign_id, band_id)
);

create table partner_estimates (partner_id uuid primary key, at timestamptz not null);

alter table profiles          enable row level security;
alter table consent_log       enable row level security;
alter table campaigns         enable row level security;
alter table partner_alerts    enable row level security;
alter table partner_estimates enable row level security;
revoke all on profiles, consent_log, campaigns, partner_alerts, partner_estimates from anon, authenticated;

-- ---------------------------------------------------------------- shared rules

create function partner_interests() returns text[] language sql immutable as $$
  select array['hip-hop','trap','edm','rock','k-pop','gaming','sports','art','rides','comedy']
$$;

create function partner_bad_interests(p jsonb) returns boolean language plpgsql immutable as $$
begin
  if jsonb_typeof(p) is distinct from 'array' then return true; end if;
  return jsonb_array_length(p) > 5
      or exists (select 1 from jsonb_array_elements_text(p) i where i <> all (partner_interests()));
end $$;

create function partner_near_zones(p_zone text) returns setof text
language sql stable set search_path = public as $$
  select z.zone_id from zones z join zones a on a.zone_id = p_zone
   where sqrt(power((z.lat - a.lat) * 111320, 2) + power((z.lng - a.lng) * 111320 * cos(radians(a.lat)), 2)) <= 150
$$;

create function partner_is_near(p_band uuid, p_zone text) returns boolean
language sql stable set search_path = public as $$
  select exists (
    select 1 from (select zone_id, received_at from taps
                    where band_id = p_band and source = 'audience' and outcome <> 'rejected'
                    order by received_at desc limit 1) t
     where t.received_at >= now() - interval '15 minutes' and t.zone_id in (select partner_near_zones(p_zone)))
$$;

create function partner_eligible(p profiles, p_interests text[], p_language text) returns boolean
language sql immutable as $$
  select coalesce(p.age_band = '18+' and p.partner_offers
     and (cardinality(p_interests) = 0 or p.interests && p_interests)
     and (p_language = 'any' or p.language = p_language), false)
$$;

-- Stand-in for opted-in adults in the simulated crowd, which has no individual agents.
create function partner_simulated(p_zone text, p_interests text[], p_language text) returns int
language sql stable set search_path = public as $$
  select coalesce(sum(floor(zs.occupancy * 0.3::numeric
           * case when cardinality(p_interests) = 0 then 1 else 1 - power(0.75::numeric, cardinality(p_interests)) end
           * case p_language when 'any' then 1 when 'ro' then 0.7 when 'en' then 0.25 else 0.05 end)), 0)::int
    from zone_state zs where zs.zone_id in (select partner_near_zones(p_zone))
$$;

create function partner_audience(p_zone text, p_interests text[], p_language text) returns int
language sql stable set search_path = public as $$
  select (select count(*)::int from profiles p
           where partner_eligible(p, p_interests, p_language) and partner_is_near(p.band_id, p_zone))
       + partner_simulated(p_zone, p_interests, p_language)
$$;

create function partner_count(n int, seed text) returns int language sql immutable as $$
  select case when n < 50 then null
              else greatest(50, (round((n + (abs(hashtext(seed)::bigint) % 9) - 4) / 10.0) * 10)::int) end
$$;

create function partner_make_estimate(p_audience int, p_fill real, p_cap int, p_seed text) returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'near', partner_count(p_audience, p_seed),
    'range', jsonb_build_array(partner_count(floor(p_audience * 0.8)::int, p_seed),
                               partner_count(floor(p_audience * 1.3)::int, p_seed)),
    'to_send', case when partner_count(p_audience, p_seed) is not null
                    then least(p_cap, partner_count(p_audience, p_seed)) end,
    'capacity', case when p_fill >= 0.8 then 'red' when p_fill >= 0.6 then 'amber' else 'green' end)
$$;

create function partner_has_alcohol(p_brief jsonb) returns boolean language sql immutable as $$
  select lower(translate(concat_ws(' ', p_brief ->> 'partner_name', p_brief #>> '{copy,en,title}',
           p_brief #>> '{copy,en,body}', p_brief #>> '{copy,ro,title}', p_brief #>> '{copy,ro,body}'),
           'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt'))
    ~ '\y(beer|bere|beri|wine|vin|vodka|whisky|whiskey|gin|rum|cocktail|cocktails|alcohol|alcool|prosecco|champagne|sampanie|tuica|palinca|ursus)\y'
$$;

create function partner_block_reason(p_brief jsonb) returns text
language plpgsql stable set search_path = public as $$
declare v_zone text := p_brief ->> 'activation_zone';
begin
  if (select emergency from sim_state where id = 1) is not null then return 'emergency'; end if;
  if partner_has_alcohol(p_brief) then return 'alcohol'; end if;
  if zone_fill(v_zone) >= 0.8 then return 'density'; end if;
  if partner_audience(v_zone, array(select jsonb_array_elements_text(p_brief -> 'interests')), p_brief ->> 'language') < 50 then
    return 'audience';
  end if;
  return null;
end $$;

create function partner_int_between(p jsonb, p_min int, p_max int) returns boolean
language plpgsql immutable as $$
declare n numeric;
begin
  if jsonb_typeof(p) is distinct from 'number' then return false; end if;
  n := (p #>> '{}')::numeric;
  return n = trunc(n) and n between p_min and p_max;
end $$;

create function partner_brief_errors(b jsonb) returns text[]
language plpgsql stable set search_path = public as $$
declare errors text[] := '{}'; lang text; t text; m text;
begin
  t := trim(coalesce(b ->> 'partner_name', ''));
  if t = '' or length(t) > 60 then errors := errors || 'Partner name is required (60 characters).'::text; end if;
  if coalesce(b ->> 'objective', '') not in ('footfall', 'completions', 'sampling', 'signups') then
    errors := errors || 'Choose an objective.'::text; end if;
  if coalesce(b ->> 'reward', '') not in ('none', 'fast_lane', 'sample', 'merch_discount', 'ride_pass') then
    errors := errors || 'Choose a reward.'::text; end if;
  if partner_bad_interests(b -> 'interests') then errors := errors || 'Choose up to 5 interests.'::text; end if;
  if coalesce(b ->> 'language', '') not in ('any', 'ro', 'en', 'other') then errors := errors || 'Choose a language.'::text; end if;
  if not partner_int_between(b -> 'duration_min', 5, 30) then errors := errors || 'Duration must be 5 to 30 minutes.'::text; end if;
  if not partner_int_between(b -> 'alert_cap', 50, 1000) then errors := errors || 'Alert cap must be 50 to 1000.'::text; end if;
  foreach lang in array array['en', 'ro'] loop
    t := trim(coalesce(b #>> array['copy', lang, 'title'], ''));
    m := trim(coalesce(b #>> array['copy', lang, 'body'], ''));
    if t = '' or length(t) > 40 then errors := errors || format('%s title is required (40 characters).', upper(lang)); end if;
    if m = '' or length(m) > 140 then errors := errors || format('%s message is required (140 characters).', upper(lang)); end if;
  end loop;
  if not exists (select 1 from zones where zone_id = b ->> 'activation_zone' and kind = 'activation') then
    errors := errors || 'Choose an activation.'::text; end if;
  return errors;
end $$;

-- ---------------------------------------------------------------- JSON shapes (src/backend/partnerTypes.ts)

create function partner_profile_json(p profiles) returns jsonb language sql immutable as $$
  select jsonb_build_object('band_id', p.band_id, 'age_band', p.age_band, 'interests', to_jsonb(p.interests),
    'language', p.language, 'switches', jsonb_build_object(
      'personalised_quests', p.personalised_quests, 'location', p.location, 'partner_offers', p.partner_offers))
$$;

-- Whether a shown offer may still be on the phone. Checked on every read, not only on the tick.
create function partner_allowed(o partner_alerts) returns boolean
language sql stable set search_path = public as $$
  select exists (
    select 1 from campaigns c join profiles p on p.band_id = o.band_id
     where c.campaign_id = o.campaign_id and c.status = 'live' and c.ends_at > now() and o.expires_at > now()
       and (select emergency from sim_state where id = 1) is null and zone_fill(c.activation_zone) < 0.8
       and partner_eligible(p, c.interests, c.language) and partner_is_near(o.band_id, c.activation_zone))
$$;

create function partner_campaign_json(c campaigns) returns jsonb
language sql stable set search_path = public as $$
  with sim as (
    select c.sim_sent as sent, floor(c.sim_sent * 0.3)::int as interested,
           floor(c.sim_sent * 0.2)::int as dismissed, floor(c.sim_sent * 0.1)::int as visited
  ), total as (
    select sim.sent + count(a.offer_id)::int as sent,
           sim.interested + count(a.offer_id) filter (where a.state = 'interested')::int as interested,
           sim.dismissed + count(a.offer_id) filter (where a.state = 'dismissed')::int as dismissed,
           sim.visited + count(a.visited_at)::int as visited
      from sim left join partner_alerts a on a.campaign_id = c.campaign_id
     group by sim.sent, sim.interested, sim.dismissed, sim.visited
  )
  select c.brief || jsonb_build_object(
    'campaign_id', c.campaign_id, 'partner_id', c.partner_id, 'status', c.status, 'block_reason', c.block_reason,
    'created_at', ms(c.created_at), 'approved_at', ms(c.approved_at), 'ends_at', ms(c.ends_at),
    'sim', (select to_jsonb(sim) from sim),
    'impact', (select jsonb_build_object(
      'sent', partner_count(sent, c.campaign_id || 'sent'),
      'interested', partner_count(interested, c.campaign_id || 'interested'),
      'dismissed', partner_count(dismissed, c.campaign_id || 'dismissed'),
      'visited', partner_count(visited, c.campaign_id || 'visited')) from total))
$$;

-- ---------------------------------------------------------------- phone calls

create function profile_get(p_band_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_band uuid := p_band_id::uuid;
begin
  return jsonb_build_object(
    'profile', (select partner_profile_json(p) from profiles p where p.band_id = v_band),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('switch', l.switch, 'value', l.value, 'at', ms(l.at),
              'policy_version', l.policy_version, 'age_band', l.age_band) order by l.id), '[]')
              from consent_log l where l.band_id = v_band),
    'offer', (select jsonb_build_object('offer_id', a.offer_id, 'campaign_id', a.campaign_id, 'band_id', a.band_id,
                'state', a.state, 'shown_at', ms(a.shown_at), 'expires_at', ms(a.expires_at), 'visited_at', ms(a.visited_at),
                'partner_name', c.brief -> 'partner_name', 'activation_zone', c.activation_zone,
                'reward', c.brief -> 'reward', 'copy', c.brief -> 'copy')
                from partner_alerts a join campaigns c using (campaign_id)
               where a.band_id = v_band and a.state = 'shown' and partner_allowed(a)
               order by a.shown_at desc limit 1));
end $$;

create function profile_save(p_band_id text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_band uuid := p_band_id::uuid; v_age text := p_input ->> 'age_band';
  old profiles; new_row profiles; s text; v_new boolean; v_old boolean;
begin
  if coalesce(v_age, '') not in ('14-15', '16-17', '18+') or partner_bad_interests(p_input -> 'interests')
     or coalesce(p_input ->> 'language', '') not in ('ro', 'en', 'other') then
    raise exception 'invalid profile' using errcode = '22023';
  end if;
  select * into old from profiles where band_id = v_band for update;
  new_row.band_id := v_band;
  new_row.age_band := v_age;
  new_row.interests := array(select jsonb_array_elements_text(p_input -> 'interests'));
  new_row.language := p_input ->> 'language';
  -- the minimum ages are enforced here, whatever the browser sends
  new_row.personalised_quests := v_age <> '14-15' and coalesce((p_input #>> '{switches,personalised_quests}')::boolean, false);
  new_row.location := v_age <> '14-15' and coalesce((p_input #>> '{switches,location}')::boolean, false);
  new_row.partner_offers := v_age = '18+' and coalesce((p_input #>> '{switches,partner_offers}')::boolean, false);
  foreach s in array array['personalised_quests', 'location', 'partner_offers'] loop
    v_new := (to_jsonb(new_row) ->> s)::boolean;
    v_old := coalesce((to_jsonb(old) ->> s)::boolean, false);
    if v_new <> v_old then
      insert into consent_log (band_id, switch, value, policy_version, age_band) values (v_band, s, v_new, '2026-12-12', v_age);
    end if;
  end loop;
  insert into profiles select (new_row).*
  on conflict (band_id) do update set age_band = excluded.age_band, interests = excluded.interests,
    language = excluded.language, personalised_quests = excluded.personalised_quests,
    location = excluded.location, partner_offers = excluded.partner_offers;
  return partner_profile_json(new_row);
end $$;

create function profile_delete(p_band_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v_band uuid := p_band_id::uuid;
begin
  delete from profiles where band_id = v_band;
  delete from consent_log where band_id = v_band;
  delete from partner_alerts where band_id = v_band;
end $$;

create function partner_offer_answer(p_offer_id text, p_band_id text, p_interested boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare a partner_alerts;
begin
  select * into a from partner_alerts where offer_id = p_offer_id::uuid and band_id = p_band_id::uuid for update;
  if not found or a.state <> 'shown' or not partner_allowed(a) then return false; end if;
  update partner_alerts set state = case when p_interested then 'interested' else 'dismissed' end where offer_id = a.offer_id;
  return true;
end $$;

-- ---------------------------------------------------------------- partner calls (demo login: no password)

create function partner_estimate(p_partner_id text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_partner uuid := p_partner_id::uuid; v_zone text := p_input ->> 'activation_zone'; v_interests text[];
begin
  if partner_bad_interests(p_input -> 'interests') or not partner_int_between(p_input -> 'alert_cap', 50, 1000)
     or not exists (select 1 from zones where zone_id = v_zone and kind = 'activation') then
    raise exception 'invalid estimate request' using errcode = '22023';
  end if;
  insert into partner_estimates (partner_id, at) values (v_partner, now())
  on conflict (partner_id) do update set at = excluded.at where partner_estimates.at <= now() - interval '10 seconds';
  if not found then return to_jsonb('too_soon'::text); end if;
  v_interests := array(select jsonb_array_elements_text(p_input -> 'interests'));
  return partner_make_estimate(partner_audience(v_zone, v_interests, p_input ->> 'language'), zone_fill(v_zone),
    (p_input ->> 'alert_cap')::int,
    v_zone || array_to_string(v_interests, ',') || coalesce(p_input ->> 'language', ''));
end $$;

create function partner_submit(p_partner_id text, p_brief jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_partner uuid := p_partner_id::uuid; errors text[]; v_brief jsonb; v_reason text; c campaigns;
begin
  errors := partner_brief_errors(p_brief);
  if cardinality(errors) > 0 then
    return jsonb_build_object('result', 'rejected', 'errors', to_jsonb(errors));
  end if;
  v_brief := jsonb_build_object(
    'partner_name', p_brief -> 'partner_name', 'activation_zone', p_brief -> 'activation_zone',
    'objective', p_brief -> 'objective', 'interests', p_brief -> 'interests', 'language', p_brief -> 'language',
    'duration_min', p_brief -> 'duration_min', 'reward', p_brief -> 'reward', 'alert_cap', p_brief -> 'alert_cap',
    'copy', jsonb_build_object(
      'en', jsonb_build_object('title', p_brief #> '{copy,en,title}', 'body', p_brief #> '{copy,en,body}'),
      'ro', jsonb_build_object('title', p_brief #> '{copy,ro,title}', 'body', p_brief #> '{copy,ro,body}')));
  v_reason := partner_block_reason(v_brief);
  insert into campaigns (partner_id, brief, activation_zone, interests, language, alert_cap, duration_min, status, block_reason)
  values (v_partner, v_brief, v_brief ->> 'activation_zone',
          array(select jsonb_array_elements_text(v_brief -> 'interests')), v_brief ->> 'language',
          (v_brief ->> 'alert_cap')::int, (v_brief ->> 'duration_min')::int,
          case when v_reason is null then 'pending' else 'blocked' end, v_reason)
  returning * into c;
  return jsonb_build_object('result', c.status, 'campaign_id', c.campaign_id, 'reason', c.block_reason);
end $$;

create function partner_campaigns(p_partner_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(partner_campaign_json(c) order by c.seq desc), '[]')
    from campaigns c where c.partner_id = p_partner_id::uuid
$$;

-- ---------------------------------------------------------------- ops calls (passcode checked inside)

create function ops_campaigns(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_agg(partner_campaign_json(c) || jsonb_build_object('estimate', partner_make_estimate(
            partner_audience(c.activation_zone, c.interests, c.language), zone_fill(c.activation_zone),
            c.alert_cap, c.campaign_id::text)) order by c.seq desc), '[]') from campaigns c);
end $$;

create function ops_campaign_decide(p_passcode text, p_campaign_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c campaigns; v_reason text;
begin
  perform ops_check(p_passcode);
  select * into c from campaigns where campaign_id = p_campaign_id for update;
  if not found or coalesce(p_action, '') not in ('approve', 'reject', 'end')
     or c.status <> (case when p_action = 'end' then 'live' else 'pending' end) then
    return jsonb_build_object('result', 'refused');
  end if;
  if p_action <> 'approve' then
    update campaigns set status = case when p_action = 'end' then 'closed' else 'rejected' end where campaign_id = c.campaign_id;
    update partner_alerts set state = 'withdrawn' where campaign_id = c.campaign_id and state = 'shown';
    return jsonb_build_object('result', 'ok');
  end if;
  v_reason := partner_block_reason(c.brief);
  if v_reason is not null then
    update campaigns set status = 'blocked', block_reason = v_reason where campaign_id = c.campaign_id;
    return jsonb_build_object('result', 'blocked', 'reason', v_reason);
  end if;
  update campaigns set status = 'live', approved_at = now(), ends_at = now() + make_interval(mins => c.duration_min)
   where campaign_id = c.campaign_id;
  return jsonb_build_object('result', 'ok');
end $$;

-- Delivery and expiry, called by the sim host after each sim_write_state.
create function partner_tick(p_passcode text, p_tab_id text) returns void
language plpgsql security definer set search_path = public as $$
declare h sim_host; c campaigns; p profiles; v_total int; v_add int;
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;  -- also serialises ticks
  if not found or h.tab_id <> p_tab_id then return; end if;

  update campaigns set status = 'closed' where status = 'live' and ends_at <= now();
  update partner_alerts a set state = case when a.expires_at <= now() then 'expired' else 'withdrawn' end
   where a.state = 'shown' and not partner_allowed(a);
  update partner_alerts a set visited_at = t.received_at
    from campaigns k, taps t
   where k.campaign_id = a.campaign_id and a.visited_at is null and t.band_id = a.band_id
     and t.zone_id = k.activation_zone and t.outcome <> 'rejected' and t.received_at > a.shown_at;

  if (select emergency from sim_state where id = 1) is not null then return; end if;
  for c in select * from campaigns where status = 'live' order by seq for update loop
    continue when zone_fill(c.activation_zone) >= 0.8;
    select c.sim_sent + count(*) into v_total from partner_alerts where campaign_id = c.campaign_id;
    for p in select * from profiles pr
              where partner_eligible(pr, c.interests, c.language) and partner_is_near(pr.band_id, c.activation_zone) loop
      exit when v_total >= c.alert_cap;
      continue when exists (select 1 from partner_alerts a where a.band_id = p.band_id
                             and (a.campaign_id = c.campaign_id or a.shown_at > now() - interval '1 hour'));
      insert into partner_alerts (campaign_id, band_id, expires_at)
      values (c.campaign_id, p.band_id, now() + interval '5 minutes');
      v_total := v_total + 1;
    end loop;
    v_add := greatest(0, least(10, partner_simulated(c.activation_zone, c.interests, c.language) - c.sim_sent,
                               c.alert_cap - v_total));
    update campaigns set sim_sent = sim_sent + v_add where campaign_id = c.campaign_id;
  end loop;
end $$;

-- ---------------------------------------------------------------- reset and grants

create or replace function reset_live_data() returns void
language plpgsql security definer set search_path = public as $$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from partner_alerts;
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
  update zone_state zs set
    occupancy = round(z.capacity * case when z.zone_id = s.headliner_zone then 0.92
                                        when z.zone_id = s.quiet_zone then 0.22 else 0.45 end),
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
              and (proname like 'partner\_%' or proname like 'profile\_%' or proname like 'ops\_campaign%') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke execute on function reset_live_data() from public, anon, authenticated;

grant execute on function profile_get(text)                             to anon, authenticated;
grant execute on function profile_save(text, jsonb)                     to anon, authenticated;
grant execute on function profile_delete(text)                          to anon, authenticated;
grant execute on function partner_offer_answer(text, text, boolean)     to anon, authenticated;
grant execute on function partner_estimate(text, jsonb)                 to anon, authenticated;
grant execute on function partner_submit(text, jsonb)                   to anon, authenticated;
grant execute on function partner_campaigns(text)                       to anon, authenticated;
grant execute on function ops_campaigns(text)                           to anon, authenticated;
grant execute on function ops_campaign_decide(text, uuid, text)         to anon, authenticated;
grant execute on function partner_tick(text, text)                      to anon, authenticated;
