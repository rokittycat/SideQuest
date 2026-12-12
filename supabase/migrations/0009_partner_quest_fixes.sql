-- Fixes from the review of 0008. A new migration, so it applies whether or not 0008 is already in.

-- Partner quest rows carry live counts per activation: they are read through the functions only.
alter policy read_all on quests using (campaign_id is null);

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
  if exists (select 1 from zones where zone_id = b ->> 'stand_id' and quest_allowed = false and kind <> 'stand') then
    errors := errors || 'No quest can send people to that place (no-quest zone).'::text; end if;
  return errors;
end $$;

create or replace function quest_json(q quests) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'quest_id', q.quest_id, 'title', q.title, 'body', q.body, 'copy', q.copy,
    'from_zone', q.from_zone, 'to_zone', q.to_zone, 'reward_lei', q.reward_lei,
    'window_min', q.window_min, 'cap', case when q.campaign_id is null then q.cap else 0 end, 'accepts', case when q.campaign_id is null then q.accepts + q.sim_accepts else 0 end,
    'status', q.status, 'risk_tier', q.risk_tier, 'expires_at', ms(q.expires_at),
    'completed', case when q.campaign_id is null then q.completed + q.sim_completed else 0 end, 'declined', case when q.campaign_id is null then q.declined else 0 end,
    'created_at', ms(q.created_at), 'closed_at', ms(q.closed_at), 'closed_reason', q.closed_reason,
    'campaign_id', q.campaign_id, 'partner', q.partner)
$$;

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
   order by (select sum(accepts) from quests where campaign_id = c.campaign_id), c.seq
   limit 1;
  if not found then return null; end if;
  v_expires := least(now() + make_interval(mins => q.window_min), q.expires_at);
  insert into quest_offers (quest_id, band_id, shown_at, expires_at) values (q.quest_id, p_band, now(), v_expires)
  returning * into o;
  update bands set last_interrupt_at = now() where band_id = p_band;
  return jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, v_expires));
end $$;

create or replace function partner_pop(p_band_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_band uuid := p_band_id::uuid; v_zone text; v_open jsonb; v_zones text[];
begin
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at)) into v_open
    from quest_offers o join quests q using (quest_id) join campaigns c using (campaign_id)
    join profiles p on p.band_id = o.band_id
   where c.status = 'live' and o.band_id = v_band and o.state = 'shown' and o.expires_at > now() and q.status = 'approved'
     and partner_eligible(p, c.interests, c.language)
   order by o.shown_at desc limit 1;
  if v_open is not null then return v_open; end if;
  v_zone := partner_last_zone(v_band);
  if v_zone is null then return null; end if;
  -- near: at the crowded bar or within 150 m of it; never from a no-quest zone
  v_zones := array(select distinct q.from_zone from quests q
                     join zones bar on bar.zone_id = q.from_zone
                     join zones me on me.zone_id = v_zone and me.quest_allowed
                    where q.campaign_id is not null and q.status = 'approved'
                      and partner_metres(me.lat, me.lng, bar.lat, bar.lng) <= 150);
  return partner_offer(v_band, v_zones);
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

  -- a launch that slipped in while ops was ending the campaign, or before this migration
  for q in select qq.* from quests qq join campaigns k using (campaign_id)
            where qq.status = 'approved' and k.status <> 'live' loop
    perform close_quest(q.quest_id, 'closed_by_ops', 'ended by ops');
  end loop;

  for c in select * from campaigns where status = 'live' order by seq loop
    select coalesce(sum(accepts), 0) into v_accepts from quests where campaign_id = c.campaign_id;
    if v_accepts >= c.cap then
      update campaigns set status = 'closed' where campaign_id = c.campaign_id;
      for q in select * from quests where campaign_id = c.campaign_id and status = 'approved' loop
        perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
      end loop;
      continue;
    end if;
    select name into v_name from entities where public_id = c.stand_id;
    for bar in select z.zone_id, s.flag from zones z join zone_state s using (zone_id)
                where z.kind = 'bar' and z.quest_allowed and z.zone_id <> c.stand_id order by z.sort_order loop
      v_walk := partner_walk_min(bar.zone_id, c.stand_id);
      v_ok := not v_emergency and bar.flag = 'bottleneck' and v_walk <= 5
              and not exists (select 1 from zones where zone_id = c.stand_id and quest_allowed = false and kind <> 'stand')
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
                    where p.band_id = v_band and c.status = 'live' and partner_eligible(p, c.interests, c.language)) then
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
