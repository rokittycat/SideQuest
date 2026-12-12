-- Campaign types, a partner on/off switch, and stock that counts arrivals instead of accepts.

alter table campaigns drop constraint campaigns_status_check;
alter table campaigns add constraint campaigns_status_check check (status in ('pending', 'live', 'paused', 'closed', 'rejected'));
delete from campaigns where brief ->> 'type' is null;

-- campaigns are now listed by brand, not by browser
drop function partner_campaigns(text);
drop function partner_patterns(text, uuid);

create or replace function partner_brief_errors(b jsonb) returns text[]
language plpgsql stable set search_path = public as $$
declare errors text[] := '{}'; lang text; k text; v jsonb; t text;
begin
  if jsonb_typeof(b -> 'partner_name') is distinct from 'string'
     or not exists (select 1 from entities where public_id = b ->> 'stand_id' and name = b ->> 'partner_name') then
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
  if exists (select 1 from zones where zone_id = b ->> 'stand_id' and quest_allowed = false and kind <> 'stand') then
    errors := errors || 'No quest can send people to that place (no-quest zone).'::text; end if;
  if coalesce(b ->> 'type', '') not in ('sample', 'merch', 'challenge') then
    errors := errors || 'Choose a campaign type.'::text; end if;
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
  v_brief := jsonb_build_object('type', p_brief -> 'type', 'partner_name', p_brief -> 'partner_name', 'stand_id', p_brief -> 'stand_id',
    'interests', to_jsonb(partner_interest_set(p_brief -> 'interests')), 'language', p_brief -> 'language',
    'reward', p_brief -> 'reward', 'cap', p_brief -> 'cap', 'copy', v_copy);
  insert into campaigns (partner_id, brief, stand_id, interests, language, cap, status)
  values (v_partner, v_brief, v_brief ->> 'stand_id', partner_interest_set(v_brief -> 'interests'),
          v_brief ->> 'language', (v_brief ->> 'cap')::int, 'pending')
  returning * into c;
  return jsonb_build_object('result', 'pending', 'campaign_id', c.campaign_id);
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
                    where p.band_id = v_band and c.status = 'live' and partner_eligible(p, c.interests, c.language)) then
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
      return jsonb_build_object('result', 'closed', 'reason', 'ops');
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
  return jsonb_build_object('result', 'accepted', 'offer_id', o.offer_id, 
                            'deadline_at', o.deadline_at);
end $$;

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
    -- only eligible fans complete a partner quest
    if q.campaign_id is not null and not exists (
         select 1 from profiles p join campaigns c on c.campaign_id = q.campaign_id
          where p.band_id = v_band and partner_eligible(p, c.interests, c.language)) then
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
      return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
        'zone', jsonb_build_object('zone_id', p_zone_id,
                                   'wait_min', (select round(wait_min)::int from zone_state where zone_id = p_zone_id))), 'ok');
    end if;
    -- accepting reserves nothing: the campaign must still be on and in stock when the fan arrives
    if q.campaign_id is not null then
      perform 1 from campaigns where campaign_id = q.campaign_id for update;
      if not exists (select 1 from campaigns k where k.campaign_id = q.campaign_id and k.status = 'live'
                      and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
        update quest_offers set state = 'expired' where offer_id = o.offer_id;
        return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
          'zone', jsonb_build_object('zone_id', p_zone_id, 'wait_min', 0), 'note', 'ran_out'), 'ok', q.quest_id);
      end if;
    end if;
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
      'hype_level', v_hype, 'quest_id', q.quest_id), 'ok', q.quest_id);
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

create or replace function partner_tick(p_passcode text, p_tab_id text) returns void
language plpgsql security definer set search_path = public as $$
declare h sim_host; c campaigns; bar record; q quests; v_accepts int; v_walk int; v_ok boolean; v_name text;
        v_emergency boolean; v_clock real;
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then return; end if;
  select emergency is not null, clock into v_emergency, v_clock from sim_state where id = 1;

  -- the campaign's cap ends it
  update campaigns k set status = 'closed'
   where k.status = 'live' and k.cap <= (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id);

  -- where each campaign should be live right now: a crowded place (never a no-quest zone), a short walk
  -- from a stand with room. A launched quest holds a little longer (70%) so it does not flicker.
  with want as (
    select k.campaign_id, z.zone_id as from_zone, k.stand_id, partner_walk_min(z.zone_id, k.stand_id) as walk
      from campaigns k
      join zones z on z.quest_allowed and z.zone_id <> k.stand_id
      join zone_state s on s.zone_id = z.zone_id
      left join quests e on e.campaign_id = k.campaign_id and e.from_zone = z.zone_id and e.status = 'approved'
     where k.status = 'live' and not v_emergency
       and (zone_fill(z.zone_id) >= case when e.quest_id is null then 0.8 else 0.7 end - 0.0001
            or s.wait_min >= case when e.quest_id is null then 12 else 10.5 end
            or s.flag = 'bottleneck')
       and partner_walk_min(z.zone_id, k.stand_id) <= 5
       and zone_fill(k.stand_id) < case when e.quest_id is null then 0.6 else 0.7 end - 0.0001
       and not exists (select 1 from partner_near_zones(k.stand_id) n where n <> z.zone_id and zone_fill(n) >= 0.8)
  ), paused as (
    update quests pq set status = 'closed_expired', closed_reason = 'paused', closed_at = now()
     where pq.campaign_id is not null and pq.status = 'approved'
       and not exists (select 1 from want w where w.campaign_id = pq.campaign_id and w.from_zone = pq.from_zone)
    returning pq.quest_id
  ), expired as (
    update quest_offers set state = 'expired' where state = 'shown' and quest_id in (select quest_id from paused)
  )
  insert into quests (from_zone, to_zone, campaign_id, partner, title, body, copy, window_min, cap, status, risk_tier, expires_at)
  select w.from_zone, w.stand_id, k.campaign_id,
         jsonb_build_object('name', en.name, 'reward', k.brief -> 'reward', 'disclaimer', jsonb_build_object(
           'en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         1000000, 'approved', 'low', now() + interval '1 day'
    from want w
    join campaigns k using (campaign_id)
    join entities en on en.public_id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_zone = w.from_zone and pq.status = 'approved');

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from zone_history where clock > v_clock - 1) then
    insert into zone_history (zone_id, clock, fill, wait_min)
    select s.zone_id, v_clock, zone_fill(s.zone_id), s.wait_min from zone_state s;
    delete from zone_history where clock < v_clock - 120;
  end if;
end $$;

create or replace function partner_offer(p_band uuid, p_zones text[]) returns jsonb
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
   where c.status = 'live' and qq.status = 'approved' and qq.expires_at > now() and qq.from_zone = any (p_zones)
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
end $$;

create or replace function ops_campaign_decide(p_passcode text, p_campaign_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c campaigns; q quests;
begin
  perform ops_check(p_passcode);
  select * into c from campaigns where campaign_id = p_campaign_id for update;
  if not found or coalesce(p_action, '') not in ('approve', 'reject', 'end')
     or c.status <> all (case when p_action = 'end' then array['live', 'paused'] else array['pending'] end) then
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

create or replace function partner_campaigns(p_stand_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(partner_campaign_json(c) order by c.seq desc), '[]')
    from campaigns c where c.stand_id = p_stand_id
$$;

create or replace function partner_patterns(p_stand_id text, p_campaign_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('zone_id', s.zone_id, 'fill', zone_fill(s.zone_id), 'wait_min', s.wait_min,
    'history', (select coalesce(jsonb_agg(jsonb_build_object('clock', h.clock, 'fill', h.fill, 'wait_min', h.wait_min)
                  order by h.clock), '[]') from zone_history h
                 where h.zone_id = s.zone_id and h.clock >= (select clock from sim_state where id = 1) - 30))
    order by s.zone_id), '[]')
    from campaigns c, zone_state s
   where c.campaign_id = p_campaign_id and c.stand_id = p_stand_id
     and s.zone_id in (select partner_near_zones(c.stand_id))
$$;

create function partner_set_enabled(p_stand_id text, p_campaign_id uuid, p_enabled boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare c campaigns;
begin
  select * into c from campaigns where campaign_id = p_campaign_id and stand_id = p_stand_id for update;
  if not found or c.status not in ('live', 'paused') then return false; end if;
  update campaigns set status = case when p_enabled then 'live' else 'paused' end where campaign_id = c.campaign_id;
  if not p_enabled then
    update quest_offers set state = 'expired' where state = 'shown'
       and quest_id in (select quest_id from quests where campaign_id = c.campaign_id);
    update quests set status = 'closed_by_ops', closed_reason = 'switched off by the partner', closed_at = now()
     where campaign_id = c.campaign_id and status = 'approved';
  end if;
  return true;
end $$;
revoke execute on function partner_set_enabled(text, uuid, boolean), partner_campaigns(text), partner_patterns(text, uuid)
  from public, anon, authenticated;
grant execute on function partner_set_enabled(text, uuid, boolean), partner_campaigns(text), partner_patterns(text, uuid)
  to anon, authenticated;

