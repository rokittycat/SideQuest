-- Fixes from the review of 0005. A new migration, so it applies whether or not 0005 is already in.

-- Noise on partner-visible counts is seeded with a value the partner cannot read or guess.
create table partner_secret (id int primary key check (id = 1), salt text not null);
insert into partner_secret values (1, gen_random_uuid()::text);
alter table partner_secret enable row level security;
revoke all on partner_secret from anon, authenticated;

-- Briefs that got in with non-string text would break the screens that render them.
delete from campaigns
 where jsonb_typeof(brief -> 'partner_name') <> 'string'
    or jsonb_typeof(brief #> '{copy,en,title}') <> 'string' or jsonb_typeof(brief #> '{copy,en,body}') <> 'string'
    or jsonb_typeof(brief #> '{copy,ro,title}') <> 'string' or jsonb_typeof(brief #> '{copy,ro,body}') <> 'string';

-- Strip every combining mark, as the mock does, so decomposed or accented spellings are caught too.
create or replace function partner_has_alcohol(p_brief jsonb) returns boolean language sql immutable as $$
  select lower(regexp_replace(normalize(concat_ws(' ', p_brief ->> 'partner_name', p_brief #>> '{copy,en,title}',
           p_brief #>> '{copy,en,body}', p_brief #>> '{copy,ro,title}', p_brief #>> '{copy,ro,body}'), NFD),
           '[̀-ͯ]', '', 'g'))
    ~ '\y(beer|bere|beri|wine|vin|vodka|whisky|whiskey|gin|rum|cocktail|cocktails|alcohol|alcool|prosecco|champagne|sampanie|tuica|palinca|ursus)\y'
$$;

create or replace function partner_brief_errors(b jsonb) returns text[]
language plpgsql stable set search_path = public as $$
declare errors text[] := '{}'; lang text; t text; m text;
begin
  t := trim(coalesce(b ->> 'partner_name', ''));
  if jsonb_typeof(b -> 'partner_name') is distinct from 'string' or t = '' or length(t) > 60 then
    errors := errors || 'Partner name is required (60 characters).'::text; end if;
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
    if jsonb_typeof(b #> array['copy', lang, 'title']) is distinct from 'string' or t = '' or length(t) > 40 then
      errors := errors || format('%s title is required (40 characters).', upper(lang)); end if;
    if jsonb_typeof(b #> array['copy', lang, 'body']) is distinct from 'string' or m = '' or length(m) > 140 then
      errors := errors || format('%s message is required (140 characters).', upper(lang)); end if;
  end loop;
  if not exists (select 1 from zones where zone_id = b ->> 'activation_zone' and kind = 'activation') then
    errors := errors || 'Choose an activation.'::text; end if;
  return errors;
end $$;

-- Sorted and without repeats: order or duplicates change neither the audience nor the noise.
create function partner_interest_set(p jsonb) returns text[] language sql immutable as $$
  select array(select distinct i from jsonb_array_elements_text(p) i order by i)
$$;
revoke execute on function partner_interest_set(jsonb) from public, anon, authenticated;

create or replace function partner_submit(p_partner_id text, p_brief jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_partner uuid := p_partner_id::uuid; errors text[]; v_brief jsonb; v_reason text; c campaigns;
begin
  errors := partner_brief_errors(p_brief);
  if cardinality(errors) > 0 then
    return jsonb_build_object('result', 'rejected', 'errors', to_jsonb(errors));
  end if;
  v_brief := jsonb_build_object(
    'partner_name', trim(p_brief ->> 'partner_name'), 'activation_zone', p_brief -> 'activation_zone',
    'objective', p_brief -> 'objective', 'interests', to_jsonb(partner_interest_set(p_brief -> 'interests')),
    'language', p_brief -> 'language', 'duration_min', p_brief -> 'duration_min', 'reward', p_brief -> 'reward',
    'alert_cap', p_brief -> 'alert_cap',
    'copy', jsonb_build_object(
      'en', jsonb_build_object('title', trim(p_brief #>> '{copy,en,title}'), 'body', trim(p_brief #>> '{copy,en,body}')),
      'ro', jsonb_build_object('title', trim(p_brief #>> '{copy,ro,title}'), 'body', trim(p_brief #>> '{copy,ro,body}'))));
  v_reason := partner_block_reason(v_brief);
  insert into campaigns (partner_id, brief, activation_zone, interests, language, alert_cap, duration_min, status, block_reason)
  values (v_partner, v_brief, v_brief ->> 'activation_zone', partner_interest_set(v_brief -> 'interests'),
          v_brief ->> 'language', (v_brief ->> 'alert_cap')::int, (v_brief ->> 'duration_min')::int,
          case when v_reason is null then 'pending' else 'blocked' end, v_reason)
  returning * into c;
  return jsonb_build_object('result', c.status, 'campaign_id', c.campaign_id, 'reason', c.block_reason);
end $$;

create or replace function partner_estimate(p_partner_id text, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_partner uuid := p_partner_id::uuid; v_zone text := p_input ->> 'activation_zone'; v_interests text[];
begin
  if partner_bad_interests(p_input -> 'interests') or not partner_int_between(p_input -> 'alert_cap', 50, 1000)
     or coalesce(p_input ->> 'language', '') not in ('any', 'ro', 'en', 'other')
     or not exists (select 1 from zones where zone_id = v_zone and kind = 'activation') then
    raise exception 'invalid estimate request' using errcode = '22023';
  end if;
  insert into partner_estimates (partner_id, at) values (v_partner, now())
  on conflict (partner_id) do update set at = excluded.at where partner_estimates.at <= now() - interval '10 seconds';
  if not found then return to_jsonb('too_soon'::text); end if;
  v_interests := partner_interest_set(p_input -> 'interests');
  return partner_make_estimate(partner_audience(v_zone, v_interests, p_input ->> 'language'), zone_fill(v_zone),
    (p_input ->> 'alert_cap')::int,
    (select salt from partner_secret) || v_zone || array_to_string(v_interests, ',') || (p_input ->> 'language'));
end $$;

create or replace function partner_campaign_json(c campaigns) returns jsonb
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
  ), seed as (
    select salt || c.campaign_id as s from partner_secret
  )
  select c.brief || jsonb_build_object(
    'campaign_id', c.campaign_id, 'partner_id', c.partner_id, 'status', c.status, 'block_reason', c.block_reason,
    'created_at', ms(c.created_at), 'approved_at', ms(c.approved_at), 'ends_at', ms(c.ends_at),
    'sim', (select to_jsonb(sim) from sim),
    'impact', (select jsonb_build_object(
      'sent', partner_count(sent, s || 'sent'),
      'interested', partner_count(interested, s || 'interested'),
      'dismissed', partner_count(dismissed, s || 'dismissed'),
      'visited', partner_count(visited, s || 'visited')) from total, seed))
$$;

-- Partners get the same view without the exact simulated counts.
create or replace function partner_campaigns(p_partner_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(partner_campaign_json(c) - 'sim' order by c.seq desc), '[]')
    from campaigns c where c.partner_id = p_partner_id::uuid
$$;
