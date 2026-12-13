-- SQL tests for taps kept offline and sent late (0024_late_taps). Everything is rolled back.
begin;

-- the random 10% holdout (0025_targeting) is tested in targeting.test.sql; here every eligible fan is offered
update game_config set holdout_share = 0 where id = 1;

create function pg_temp.iso(p_at timestamptz) returns text language sql as $$
  select to_char(p_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
create function pg_temp.new_event() returns text language sql as $$ select gen_random_uuid()::text $$;

do $$
declare
  pass text := 'test-passcode'; hot text; quiet text; r jsonb; qid uuid; oid uuid; n int;
  a text := gen_random_uuid()::text; b text := gen_random_uuid()::text; c text := gen_random_uuid()::text;
  ev text; d text := gen_random_uuid()::text; i int;
begin
  perform set_ops_passcode(pass);
  select hot_bar_entity, quiet_entity into hot, quiet from scenario where id = 1;
  perform ops_reset(pass);

  -- ---- the clock check is on the send time
  assert (tap(pg_temp.new_event(), a, hot, 'totem', pg_temp.iso(now() - interval '11 minutes'), 'audience')) ->> 'reason' = 'clock_skew',
         'without p_sent_at, a ts 11 minutes old is still rejected (it cannot be told from a wrong clock)';
  r := tap(pg_temp.new_event(), a, hot, 'totem', pg_temp.iso(now() - interval '40 minutes'), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'ok', format('a tap kept offline for 40 minutes is accepted: %s', r);
  assert (tap(pg_temp.new_event(), a, hot, 'totem', pg_temp.iso(now() - interval '1 minute'), 'audience', pg_temp.iso(now() - interval '11 minutes'))) ->> 'reason' = 'clock_skew',
         'a sender clock 11 minutes off is rejected';
  assert (tap(pg_temp.new_event(), a, hot, 'totem', pg_temp.iso(now() + interval '20 minutes'), 'audience', pg_temp.iso(now()))) ->> 'reason' = 'clock_skew',
         'a tap made after it was sent is rejected';
  assert (tap(pg_temp.new_event(), a, hot, 'totem', pg_temp.iso(now() - interval '13 hours'), 'audience', pg_temp.iso(now()))) ->> 'reason' = 'too_old',
         'more than 12 hours late is too old';
  -- the capture time is moved onto the server clock by the sender's offset (here 5 minutes fast)
  ev := pg_temp.new_event();
  perform tap(ev, a, hot, 'totem', pg_temp.iso(now() - interval '25 minutes'), 'audience', pg_temp.iso(now() + interval '5 minutes'));
  select count(*) into n from taps
   where event_id = ev::uuid and abs(extract(epoch from ts_client - (now() - interval '30 minutes'))) < 2;
  assert n = 1, 'ts_client is the capture time on the server clock';

  -- ---- a late tap never starts a quest and is not presence
  perform ops_claim_host(pass, 'tabA', true);
  update entity_state set occupancy = round((select capacity from entities where id = quiet) * 0.2) where entity_id = quiet;
  perform sim_write_state(pass, 'tabA', jsonb_build_object(
    'proposals', jsonb_build_array(jsonb_build_object(
      'from_entity', hot, 'to_entity', quiet, 'title', 'Skip the queue', 'body', 'en body',
      'risk_tier', 'medium', 'window_min', 5, 'cap', 10, 'alert', 'proposed'))));
  select quest_id into qid from quests where status = 'proposed';
  perform ops_approve(pass, qid);
  r := tap(pg_temp.new_event(), b, hot, 'totem', pg_temp.iso(now() - interval '30 minutes'), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'ok', format('a late tap at the source gets no offer: %s', r);
  assert coalesce((fan_counts(pass) -> 'counts' ->> hot)::int, 0) = 0, 'only late taps were made there: none counts as presence';
  assert partner_last_entity(b::uuid) is null, 'nor as the fan''s latest place';

  -- ---- a completion made in time but synced after the deadline still counts
  r := tap(pg_temp.new_event(), c, hot, 'totem', pg_temp.iso(now()), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'quest', format('a tap now at the source gets the offer: %s', r);
  oid := (r ->> 'offer_id')::uuid;
  assert (quest_accept(oid::text, c)) ->> 'result' = 'accepted';
  -- as if accepted 20 minutes ago with a 5 minute window, and expired by the host since
  update quest_offers set accepted_at = now() - interval '20 minutes', deadline_at = now() - interval '15 minutes', state = 'expired'
   where offer_id = oid;
  r := tap(pg_temp.new_event(), c, quiet, 'totem', pg_temp.iso(now() - interval '16 minutes'), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'quest_complete', format('made before the deadline, synced after it: complete, got %s', r);
  assert (select state from quest_offers where offer_id = oid) = 'completed';
  -- a tap made after the deadline does not complete
  update quest_offers set state = 'expired', completed_at = null where offer_id = oid;
  update quests set completed = 0 where quest_id = qid;
  r := tap(pg_temp.new_event(), c, quiet, 'totem', pg_temp.iso(now() - interval '5 minutes'), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'ok', format('made after the deadline: no completion, got %s', r);
  -- a tap made before the accept does not complete it (0026: 2 s of slack, not 10 minutes)
  update quest_offers set state = 'expired', completed_at = null where offer_id = oid;
  r := tap(pg_temp.new_event(), c, quiet, 'totem', pg_temp.iso(now() - interval '21 minutes'), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'ok', format('made a minute before the accept: no completion, got %s', r);
  -- an offer that was never accepted cannot be completed
  update quest_offers set state = 'expired', accepted_at = null where offer_id = oid;
  r := tap(pg_temp.new_event(), c, quiet, 'totem', pg_temp.iso(now() - interval '16 minutes'), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'ok', 'an unaccepted offer is never completed';

  -- ---- an offline backlog replayed at once is not cut by the rate limit (0026: counted by capture time)
  for i in 1..8 loop
    r := tap(pg_temp.new_event(), d, quiet, 'totem', pg_temp.iso(now() - make_interval(mins => 10 * i)), 'audience', pg_temp.iso(now()));
    assert r ->> 'result' <> 'rejected', format('replayed tap %s of 8 (made %s min ago) is accepted: %s', i, 10 * i, r);
  end loop;
  -- but taps made within 10 seconds of each other are still limited, replayed or live
  for i in 1..5 loop
    perform tap(pg_temp.new_event(), d, quiet, 'totem', pg_temp.iso(now() - interval '3 hours' + make_interval(secs => i)), 'audience', pg_temp.iso(now()));
  end loop;
  r := tap(pg_temp.new_event(), d, quiet, 'totem', pg_temp.iso(now() - interval '3 hours' + interval '6 seconds'), 'audience', pg_temp.iso(now()));
  assert r ->> 'reason' = 'rate_limited', format('a sixth tap made within 10 s is rate limited: %s', r);
end $$;

-- the browser may call the new signature; the old one is gone
set local role anon;
do $$
begin
  assert has_function_privilege('anon', 'tap(text, text, text, text, text, text, text)', 'execute'), 'anon may tap';
  assert to_regprocedure('tap(text, text, text, text, text, text)') is null, 'the 6-argument tap is gone';
end $$;
reset role;

rollback;
