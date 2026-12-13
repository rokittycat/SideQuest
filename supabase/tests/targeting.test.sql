-- SQL tests for per-person targeting (0025, docs/targeting.md). Everything is rolled back.
begin;

create function pg_temp.eid(p_public text) returns text language sql as $$ select id from entities where public_id = p_public $$;
create function pg_temp.person(p_band text, p_age text default '18+', p_interests jsonb default '[]')
returns void language sql as $$
  select profile_save(p_band, jsonb_build_object('age_band', p_age, 'interests', p_interests, 'language', 'en',
    'switches', jsonb_build_object('personalised_quests', p_age <> '14-15', 'location', p_age <> '14-15', 'partner_offers', p_age = '18+')))
$$;
create function pg_temp.tap_at(p_band text, p_entity text) returns jsonb language sql as $$
  select tap(gen_random_uuid()::text, p_band, p_entity, 'totem', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience')
$$;
create function pg_temp.crowd_quest(p_to text, p_cap int default 10) returns uuid language sql as $$
  insert into quests (from_entity, to_entity, title, body, window_min, cap, status, risk_tier, expires_at)
  values ((select hot_bar_entity from scenario where id = 1), p_to, 'Shorter queue', 'Go', 8, p_cap, 'approved', 'low',
          now() + interval '10 minutes')
  returning quest_id
$$;
-- someone who already had a quest tonight, so their next one is not a welcome quest
create function pg_temp.seen(p_band text) returns void language sql as $$
  insert into target_decisions (quest_id, band_id, grp, reasons)
  values (pg_temp.crowd_quest(pg_temp.eid('hype-play'), 0), p_band::uuid, 'offered', '{}')
$$;

do $$
declare
  pass text := 'test-passcode'; hot text; q uuid; r jsonb; n int;
  adult text := gen_random_uuid()::text; teen text := gen_random_uuid()::text; stranger text := gen_random_uuid()::text;
  gamer text := gen_random_uuid()::text; rocker text := gen_random_uuid()::text; held text := gen_random_uuid()::text;
  fresh text := gen_random_uuid()::text; phone text := gen_random_uuid()::text; demo text := gen_random_uuid()::text;
  cid uuid;
begin
  perform set_ops_passcode(pass);
  perform ops_reset(pass);
  delete from campaigns; delete from profiles;
  update game_config set holdout_share = 0 where id = 1;
  update entity_state set occupancy = 0;
  select hot_bar_entity into hot from scenario where id = 1;
  assert hot = pg_temp.eid('ursus-beer-station'), 'the hot bar is Ursus Beer Station';

  -- ---- sponsors: categories and alcohol
  assert not sponsor_competes(hot, pg_temp.eid('ursus-remix')), 'same brand';
  assert not sponsor_competes(hot, pg_temp.eid('beer-garden')), 'the Beer Garden pours Ursus';
  assert sponsor_competes(pg_temp.eid('burgr-factory'), pg_temp.eid('cartofisserie-2')), 'food to food';
  assert not sponsor_competes(hot, pg_temp.eid('aryo-gaming')), 'beer to gaming';
  assert not sponsor_competes(hot, pg_temp.eid('center-stage')), 'a stage has no sponsor';
  assert sponsor_alcohol(pg_temp.eid('nuba-2')) and sponsor_alcohol(hot) and not sponsor_alcohol(pg_temp.eid('kaf')), 'alcohol';
  assert (select count(*) from sponsors) = 22, 'every brand has a sponsor row';

  -- ---- alcohol never goes to an under-18 or an unknown age
  perform pg_temp.person(adult); perform pg_temp.person(teen, '16-17');
  q := pg_temp.crowd_quest(pg_temp.eid('nuba-2'));
  assert pg_temp.tap_at(teen, hot) ->> 'result' = 'ok', 'no alcohol quest for a 16-17';
  assert pg_temp.tap_at(stranger, hot) ->> 'result' = 'ok', 'no alcohol quest without a known age';
  r := pg_temp.tap_at(adult, hot);
  assert r ->> 'result' = 'quest', format('an adult gets it: %s', r);
  assert (select reasons from quest_offers where offer_id = (r ->> 'offer_id')::uuid) @> array['near_tap', 'just_joined'],
    'the offer carries its reasons';
  assert (select excluded from target_last where quest_id = q) = '{"alcohol_under_18": 1, "no_profile": 1}'::jsonb,
    format('excluded counted: %s', (select excluded from target_last where quest_id = q));
  update quests set status = 'closed_by_ops' where quest_id = q;

  -- ---- a crowd quest needs no profile at the reader; once per quest
  update bands set last_interrupt_at = null;
  q := pg_temp.crowd_quest(pg_temp.eid('aryo-gaming'));
  r := pg_temp.tap_at(stranger, hot);
  assert r ->> 'result' = 'quest', format('a crowd quest at the reader needs no profile: %s', r);
  perform quest_decline(r ->> 'offer_id', stranger);
  update bands set last_interrupt_at = null;
  assert pg_temp.tap_at(stranger, hot) ->> 'result' = 'ok', 'one offer per quest';
  update quests set status = 'closed_by_ops' where quest_id = q;

  -- ---- the engine's cap is the number of slots; the round gives them to the best ranked
  update bands set last_interrupt_at = null;
  perform pg_temp.person(gamer, '18+', '["gaming"]'); perform pg_temp.person(rocker, '18+', '["rock"]');
  perform pg_temp.seen(gamer); perform pg_temp.seen(rocker);
  delete from taps where true;  -- only these two are at the bar
  insert into taps (event_id, band_id, entity_id, type, source, ts_client, received_at) values
    (gen_random_uuid(), gamer::uuid, hot, 'totem', 'audience', now() - interval '1 minute', now() - interval '1 minute'),
    (gen_random_uuid(), rocker::uuid, hot, 'totem', 'audience', now() - interval '4 minutes', now() - interval '4 minutes');
  q := pg_temp.crowd_quest(pg_temp.eid('aryo-gaming'), 1);
  assert target_round(false, 50) >= 1, 'the round made an offer';
  assert (select array_agg(band_id::text) from quest_offers where quest_id = q) = array[gamer],
    'one slot: the fan who just joined the queue';
  assert (select ranked_out from target_last where quest_id = q) >= 1, 'the others near the bar are ranked out';
  update quests set status = 'closed_by_ops' where quest_id = q;

  -- ---- holdout (partner campaigns only): held-out fans get nothing, are logged at decision time, arrivals count
  update game_config set holdout_share = 1 where id = 1;
  update bands set last_interrupt_at = null;
  perform pg_temp.person(held); perform pg_temp.seen(held);
  cid := (partner_submit(gen_random_uuid()::text, jsonb_build_object('type', 'sample', 'partner_name', 'Girl Code',
    'stand_id', pg_temp.eid('girl-code'), 'interests', '[]'::jsonb, 'language', 'any', 'reward', 'sample', 'cap', 50,
    'copy', jsonb_build_object('en', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', ''),
                               'ro', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', '')))) ->> 'campaign_id')::uuid;
  perform ops_campaign_decide(pass, cid, 'approve');
  insert into quests (from_entity, to_entity, campaign_id, title, body, window_min, cap, status, risk_tier, expires_at)
  values (hot, pg_temp.eid('girl-code'), cid, 'T', 'B', 5, 1000000, 'approved', 'low', now() + interval '1 day')
  returning quest_id into q;
  assert pg_temp.tap_at(held, hot) ->> 'result' = 'ok', 'held out';
  assert (select grp from target_decisions where quest_id = q and band_id = held::uuid) = 'holdout', 'logged';
  perform pg_temp.tap_at(held, pg_temp.eid('girl-code'));  -- went there anyway
  assert (select arrived_at from target_decisions where quest_id = q and band_id = held::uuid) is not null, 'arrival noted';
  r := target_lift(array[q]);
  assert r -> 'holdout' = '{"fans": 1, "arrived": 1}'::jsonb, format('lift: %s', r);

  -- a real fan's first quest since linking is never held out, and is left out of the lift
  perform pg_temp.person(fresh);
  r := pg_temp.tap_at(fresh, hot);
  assert r ->> 'result' = 'quest', format('welcome quest: %s', r);
  assert (select reasons from target_decisions where quest_id = q and band_id = fresh::uuid) @> array['welcome'], 'marked welcome';
  assert target_lift(array[q]) -> 'offered' = '{"fans": 0, "arrived": 0}'::jsonb, 'left out of the lift';
  assert target_lift(array[q]) -> 'holdout' = '{"fans": 1, "arrived": 1}'::jsonb, 'ops see exact counts';
  assert (partner_campaign_json((select k from campaigns k where campaign_id = cid))) -> 'lift' = 'null'::jsonb,
         'a partner sees no lift below 50 fans a group';
  r := partner_lift('{"offered": {"fans": 120, "arrived": 60}, "holdout": {"fans": 55, "arrived": 6}, "lift_pts": 39.1}', 'seed');
  assert (r #>> '{offered,fans}')::int % 10 = 0 and (r #>> '{holdout,fans}')::int >= 50 and (r ->> 'lift_pts')::numeric = 39,
         format('rounded for a partner: %s', r);
  update quests set status = 'closed_by_ops' where quest_id = q;

  -- ---- /demo/ path: an ops-approved Ursus time-shift quest (a crowd quest with a partner item) reaches the demo
  -- fan at the Ursus reader with the holdout at 100%: crowd quests are never held out, and nobody outranks it
  update bands set last_interrupt_at = null;
  perform pg_temp.person(demo, '18+', '["rock"]'); perform pg_temp.seen(demo);
  insert into quests (from_entity, to_entity, title, body, window_min, cap, status, risk_tier, expires_at, partner)
  values (hot, pg_temp.eid('energy-games-roller-rink'), 'Come back later', 'Skate now', 12, 40, 'approved', 'medium',
          now() + interval '10 minutes', '{"demo": true, "alcohol": false, "name": "Energy Games", "reward": "fast_lane"}')
  returning quest_id into q;
  r := pg_temp.tap_at(demo, hot);
  assert r ->> 'result' = 'quest' and (r #>> '{quest,quest_id}')::uuid = q, format('the demo fan gets it: %s', r);
  assert not exists (select 1 from target_decisions where quest_id = q and grp = 'holdout'), 'no holdout on a crowd quest';
  update game_config set holdout_share = 0 where id = 1;
  update quests set status = 'closed_by_ops' where quest_id = q;

  -- ---- a consented phone within 40 m counts as near, and in the phone counts
  perform pg_temp.person(phone); perform pg_temp.seen(phone);
  r := location_share(phone, (select lat from entities where id = hot), (select lng from entities where id = hot) + 0.00003, 5,
                      to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  assert r ->> 'result' = 'ok', format('shared: %s', r);
  assert ops_phone_counts(pass) = jsonb_build_object(hot, 1), format('phones per place: %s', ops_phone_counts(pass));
  q := pg_temp.crowd_quest(pg_temp.eid('aryo-gaming'));
  perform target_round(false, 50);
  assert exists (select 1 from quest_offers where quest_id = q and band_id = phone::uuid and reasons @> array['near_phone']),
    'reached by phone';
  r := ops_targeting(pass);
  assert (select (x #>> '{reasons,near_phone}')::int from jsonb_array_elements(r -> 'quests') x where x ->> 'quest_id' = q::text) = 1,
    format('ops targeting counts reasons: %s', r);
  assert r -> 'phones' = jsonb_build_object(hot, 1), 'phones in the summary';
  assert not r::text like '%' || phone || '%', 'no band ids in what ops sees';
end $$;

-- ---- no partner campaign launches from a competitor in the same category; launches carry the alcohol flag
do $$
declare pass text := 'test-passcode';
begin
  perform ops_reset(pass);  -- the demo set: every brand's campaigns on
  update entity_state s set occupancy = round(z.capacity * 0.9), flag = 'bottleneck'
    from entities z, sponsors sp where z.id = s.entity_id and sp.public_id = z.public_id;
  update entity_state s set occupancy = round(z.capacity * 0.3)
    from entities z, sponsors sp where z.id = s.entity_id and sp.public_id = z.public_id and sp.category in ('food', 'spirits');
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');
  assert exists (select 1 from quests where campaign_id is not null and status = 'approved'), 'something launched';
  assert not exists (select 1 from quests where campaign_id is not null and status = 'approved'
                      and sponsor_competes(from_entity, to_entity)), 'never from a competitor';
  assert not exists (select 1 from quests where campaign_id is not null
                      and (partner ->> 'alcohol')::boolean is distinct from sponsor_alcohol(to_entity)), 'alcohol flag set';
end $$;

-- ---- on Approve, a real fan with location on near Ursus gets the quest at once, ahead of 50 simulated fans,
-- and keeps the slot while the simulated crowd fills the cap
do $$
declare pass text := 'test-passcode'; hot text; q uuid; real_fan text := gen_random_uuid()::text; b uuid; r jsonb; i int;
begin
  perform ops_reset(pass);
  delete from campaigns; delete from profiles;
  update game_config set holdout_share = 0 where id = 1;
  update entity_state set occupancy = 0;
  select hot_bar_entity into hot from scenario where id = 1;
  perform pg_temp.person(real_fan); perform pg_temp.seen(real_fan);
  perform location_share(real_fan, (select lat from entities where id = hot), (select lng from entities where id = hot) + 0.00003, 5,
                         to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  update entity_state set wait_min = 18 where entity_id = hot;
  -- 50 simulated fans (bands the sim made) just tapped the Ursus reader: freshly in the queue, so they outscore a phone
  for i in 1..50 loop
    b := gen_random_uuid();
    insert into bands (band_id, source) values (b, 'sim');
    perform tap(gen_random_uuid()::text, b::text, hot, 'totem', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience');
  end loop;
  delete from quest_offers where band_id in (select band_id from bands where source = 'sim');
  insert into quests (from_entity, to_entity, title, body, window_min, cap, status, risk_tier, expires_at)
  values (hot, pg_temp.eid('energy-games-roller-rink'), 'Skate now', 'Go', 8, 9, 'proposed', 'medium', now() + interval '2 minutes')
  returning quest_id into q;
  assert ops_approve(pass, q) ->> 'result' = 'approved', 'approved';
  -- no tap and no tick: the phone's next poll shows it
  r := partner_pop(real_fan);
  assert (r #>> '{quest,quest_id}')::uuid = q, format('offered at approval: %s', r);
  assert (select count(*) from quest_offers where quest_id = q) = 9, 'the other slots went to simulated fans';
  assert (select ranked_out from target_last where quest_id = q) = 42, 'the real fan outranked 42 simulated fans';
  -- one countdown: a crowd quest's card lasts exactly as long as the quest (what /led and /ops show)
  assert (select bool_and(o.expires_at = x.expires_at) from quest_offers o join quests x using (quest_id) where o.quest_id = q),
    'every card of the crowd quest ends when the quest ends';
  assert (select expires_at = date_trunc('second', expires_at) from quests where quest_id = q), 'the quest ends on a whole second';
  -- the simulated crowd fills the cap, but not the slot the real phone holds
  update quests set sim_accepts = sim_accepts + 20 where quest_id = q;
  assert (select sim_accepts from quests where quest_id = q) = 8, 'the simulated crowd took every other slot';
  perform run_quest_lifecycle();
  assert (select status from quests where quest_id = q) = 'approved', 'still open for the real fan';
  assert quest_accept((r ->> 'offer_id'), real_fan) ->> 'result' = 'accepted', 'the real fan can take it';
  -- when the quest's time runs out, the cards nobody answered end with it: ended 'window'
  update quests set expires_at = now() - interval '1 second' where quest_id = q;
  update quest_offers o set expires_at = x.expires_at from quests x where x.quest_id = o.quest_id and o.quest_id = q;
  perform close_quest(q, 'closed_expired', 'time window ended');
  assert (select bool_and(ended = 'window') from quest_offers where quest_id = q and state = 'expired'), 'ended: window';
end $$;

-- ---- at the source of an approved crowd quest, the crowd quest wins over a partner campaign there,
-- also over a partner card already waiting for the fan
do $$
declare pass text := 'test-passcode'; hot text; cid uuid; pq uuid; q uuid; fan text := gen_random_uuid()::text; r jsonb;
begin
  perform ops_reset(pass);
  delete from campaigns; delete from profiles;
  update game_config set holdout_share = 0 where id = 1;
  update entity_state set occupancy = 0;
  select hot_bar_entity into hot from scenario where id = 1;
  perform pg_temp.person(fan); perform pg_temp.seen(fan);
  cid := (partner_submit(gen_random_uuid()::text, jsonb_build_object('type', 'sample', 'partner_name', 'Girl Code',
    'stand_id', pg_temp.eid('girl-code'), 'interests', '[]'::jsonb, 'language', 'any', 'reward', 'sample', 'cap', 50,
    'copy', jsonb_build_object('en', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', ''),
                               'ro', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', '')))) ->> 'campaign_id')::uuid;
  perform ops_campaign_decide(pass, cid, 'approve');
  insert into quests (from_entity, to_entity, campaign_id, title, body, window_min, cap, status, risk_tier, expires_at)
  values (hot, pg_temp.eid('girl-code'), cid, 'T', 'B', 5, 1000000, 'approved', 'low', now() + interval '1 day')
  returning quest_id into pq;
  -- a partner card the host's round already picked for this fan, not yet handed over
  insert into quest_offers (quest_id, band_id, state, expires_at) values (pq, fan::uuid, 'shown', now() + interval '5 minutes');
  insert into quests (from_entity, to_entity, title, body, window_min, cap, status, risk_tier, expires_at)
  values (hot, pg_temp.eid('aryo-gaming'), 'Shorter queue', 'Go', 8, 8, 'proposed', 'medium', now() + interval '2 minutes')
  returning quest_id into q;
  assert ops_approve(pass, q) ->> 'result' = 'approved', 'approved';
  r := pg_temp.tap_at(fan, hot);
  assert r ->> 'result' = 'quest' and (r #>> '{quest,quest_id}')::uuid = q, format('the crowd quest wins: %s', r);
  assert (partner_pop(fan) #>> '{quest,quest_id}')::uuid = q, 'the phone shows the crowd quest too';
  -- an offer that ends early carries the real reason, not "the queue cleared"
  perform close_quest(q, 'closed_full', 'cap reached');
  assert (select ended from quest_offers where offer_id = (r ->> 'offer_id')::uuid) = 'filled', 'ended: filled';
  -- the partner card that was waiting was withdrawn when the crowd card went to the fan
  assert (select ended from quest_offers where quest_id = pq and band_id = fan::uuid) = 'replaced', 'ended: replaced';
  perform close_quest(pq, 'closed_by_ops', 'ended by ops');
  assert (select ended from quest_offers where quest_id = pq and band_id = fan::uuid) = 'replaced', 'ended stays replaced';
  -- a partner card the fan declined doesn't hold back a crowd quest (cooldown)
  delete from quest_offers where band_id = fan::uuid and quest_id = q;
  delete from target_decisions where band_id = fan::uuid and quest_id = q;
  update quest_offers set state = 'declined', shown_at = now() where band_id = fan::uuid and quest_id = pq;
  insert into bands (band_id) values (fan::uuid) on conflict do nothing;
  update bands set last_interrupt_at = now() where band_id = fan::uuid;
  assert (select verdict from target_rank(q, false, 8) where band_id = fan::uuid) = 'offer', 'no cooldown from a declined partner card';
  update quest_offers set accepted_at = now() where band_id = fan::uuid and quest_id = pq;
  assert (select verdict from target_rank(q, false, 8) where band_id = fan::uuid) = 'x:cooldown', 'an accepted card still holds it';
end $$;

-- ---- the planner closes a quest with closed_expired and its own reason (0028): an open card says why
-- ("the queue went back to normal", "a better destination"), not "time ran out"
do $$
declare hot text; fan text := gen_random_uuid()::text; q uuid; reason text; want text; o uuid;
begin
  select hot_bar_entity into hot from scenario where id = 1;
  perform pg_temp.person(fan);
  for reason, want in values ('queue back to normal', 'cleared'), ('better destination found', 'replaced'), ('time window ended', 'window') loop
    insert into quests (from_entity, to_entity, title, body, window_min, cap, status, risk_tier, expires_at)
    values (hot, pg_temp.eid('aryo-gaming'), 'Shorter queue', 'Go', 8, 8, 'approved', 'medium', now() + interval '5 minutes')
    returning quest_id into q;
    insert into quest_offers (quest_id, band_id, state, expires_at) values (q, fan::uuid, 'shown', now() + interval '5 minutes')
    returning offer_id into o;
    perform close_quest(q, 'closed_expired', reason);
    assert (select ended from quest_offers where offer_id = o) = want, format('closed_expired, %s: %s', reason, (select ended from quest_offers where offer_id = o));
  end loop;
end $$;

-- ---- the browser may call only the ops readers
do $$
begin
  assert not has_function_privilege('anon', 'target_decide(uuid, uuid, boolean, int)', 'execute'), 'target_decide is private';
  assert not has_function_privilege('anon', 'target_round(boolean, int)', 'execute'), 'target_round is private';
  assert has_function_privilege('anon', 'ops_targeting(text)', 'execute'), 'ops_targeting is callable (passcode checked)';
end $$;

rollback;
