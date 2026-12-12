-- Review fixes: partner quests no longer pile up, screens get a slim list, and arriving at a busy stand counts.

delete from quests q where q.campaign_id is not null and q.status <> 'approved'
   and not exists (select 1 from quest_offers o where o.quest_id = q.quest_id);
create index quests_campaign_idx on quests (campaign_id, from_zone);
create index quests_created_idx on quests (created_at desc);

create or replace function partner_tick(p_passcode text, p_tab_id text) returns void
language plpgsql security definer set search_path = public as $$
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

  -- where each campaign should be live right now: a crowded place (never a no-quest zone), a short walk
  -- from a stand with room. A launched quest holds a little longer (70%) so it does not flicker.
  select coalesce(jsonb_agg(w), '[]') into v_want from (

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
  ) w;

  update quest_offers set state = 'expired' where state = 'shown' and quest_id in (
    select pq.quest_id from quests pq where pq.campaign_id is not null and pq.status = 'approved'
       and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_zone text)
                        where w.campaign_id = pq.campaign_id and w.from_zone = pq.from_zone));
  update quests pq set status = 'closed_expired', closed_reason = 'paused', closed_at = now()
   where pq.campaign_id is not null and pq.status = 'approved'
     and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_zone text)
                      where w.campaign_id = pq.campaign_id and w.from_zone = pq.from_zone);

  -- relaunching reopens the same record: one per campaign and place, however often the crowd moves
  update quests pq set status = 'approved', closed_reason = null, closed_at = null, expires_at = now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_zone text)
   where pq.campaign_id = w.campaign_id and pq.from_zone = w.from_zone and pq.status <> 'approved'
     and pq.quest_id = (select x.quest_id from quests x where x.campaign_id = w.campaign_id and x.from_zone = w.from_zone
                          order by x.created_at desc, x.quest_id limit 1)
     and not exists (select 1 from quests y where y.campaign_id = w.campaign_id and y.from_zone = w.from_zone and y.status = 'approved');

  insert into quests (from_zone, to_zone, campaign_id, partner, title, body, copy, window_min, cap, status, risk_tier, expires_at)
  select w.from_zone, w.stand_id, k.campaign_id,
         jsonb_build_object('name', en.name, 'demo', k.demo, 'reward', k.brief -> 'reward', 'disclaimer', jsonb_build_object(
           'en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         1000000, 'approved', 'low', now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_zone text, stand_id text, walk int)
    join campaigns k using (campaign_id)
    join entities en on en.public_id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_zone = w.from_zone);

  perform demo_fans_step();

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from zone_history where clock > v_clock - 1) then
    insert into zone_history (zone_id, clock, fill, wait_min)
    select s.zone_id, v_clock, zone_fill(s.zone_id), s.wait_min from zone_state s;
    delete from zone_history where clock < v_clock - 120;
  end if;
end $$;

create or replace function snapshot_core(p_band uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'server_now', ms(now()),
    'sim', (select jsonb_build_object('clock', clock, 'speed', speed, 'running', running, 'agents', agents, 'epoch', epoch)
              from sim_state where id = 1),
    'emergency', (select emergency from sim_state where id = 1),
    'zones', (select coalesce(jsonb_object_agg(zs.zone_id, jsonb_build_object(
                'zone_id', zs.zone_id, 'occupancy', zs.occupancy, 'queue_len', zs.queue_len,
                'wait_min', zs.wait_min, 'forecast_wait_10', zs.forecast_wait_10, 'flag', zs.flag,
                'confidence', zs.confidence, 'audience_taps', zs.audience_taps,
                'fill', zs.occupancy::real / nullif(z.capacity, 0))), '{}')
                from zone_state zs join zones z using (zone_id)),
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
$$;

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
    -- a fan at a brand stand is already there: the density rule is for sending people, not for arriving
    if q.campaign_id is null and zone_fill(p_zone_id) >= cfg.density_cap then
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
