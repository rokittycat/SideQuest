-- SQL tests for docs/tap-contract.md (section 13 acceptance tests, plus the ops rules).
-- Run against a database that has the migrations + seed applied:
--   psql "$TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/questline.test.sql
-- Everything runs in one transaction that is rolled back, so no data is left behind.
-- (Test 12, 200 concurrent clients, is a load test and is not covered here.)
begin;

create function pg_temp.new_event() returns text language sql as $$ select gen_random_uuid()::text $$;

do $$
declare
  hot text; quiet text; head text; pass text := 'test-passcode';
  r jsonb; qid uuid; q2 uuid; oid uuid; n int; nonquest text;
  bandA text := gen_random_uuid()::text; bandB text := gen_random_uuid()::text;
  bandC text := gen_random_uuid()::text; bandD text := gen_random_uuid()::text;
  bandE text := gen_random_uuid()::text; bandF text := gen_random_uuid()::text;
  bandG text := gen_random_uuid()::text; bandH text := gen_random_uuid()::text;
  ev text; now_iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
  perform set_ops_passcode(pass);
  select hot_bar_zone, quiet_zone, headliner_zone into hot, quiet, head from scenario where id = 1;
  perform ops_reset(pass);

  -- ---- seed data matches nibiru-data (real entities only)
  assert (select count(*) from entities) = 175, 'expected 175 real entities';
  assert (select count(*) from events) = 145, 'expected 145 events';
  assert exists (select 1 from events e join scenario s on s.headliner_event_id = e.id
                  where e.ends_at = timestamp '2026-09-04 23:45' at time zone 'Europe/Bucharest'),
         'headliner end time is converted from Bucharest local time';
  assert (select count(*) from zones z join entities e on e.public_id = z.entity_public_id) = (select count(*) from zones),
         'every zone points at a real entity';
  assert (select bool_and(polygon is not null) from zones), 'every zone has a polygon';
  select zone_id into nonquest from zones where quest_allowed = false limit 1;
  assert nonquest is not null, 'there are no-quest zones (stages)';

  -- ---- ops passcode
  begin
    perform ops_approve('wrong', gen_random_uuid());
    assert false, 'wrong passcode must be rejected';
  exception when sqlstate '28000' then null;
  end;
  assert ops_verify(pass) and not ops_verify('nope'), 'ops_verify';

  -- ---- sim host lock
  assert ops_claim_host(pass, 'tabA'), 'first tab becomes host';
  assert not ops_claim_host(pass, 'tabB'), 'second tab stays read-only while the host is live';
  assert ops_claim_host(pass, 'tabA'), 'same tab keeps the lock';
  assert (sim_write_state(pass, 'tabB', '{}'))->>'ok' = 'false', 'non-host cannot write state';
  assert ops_claim_host(pass, 'tabB', true), 'take over';
  assert ops_claim_host(pass, 'tabA', true);

  -- ---- engine proposes, ops approves
  update zone_state set occupancy = round((select capacity from zones where zone_id = quiet) * 0.2) where zone_id = quiet;
  perform sim_write_state(pass, 'tabA', jsonb_build_object(
    'clock', 1420,
    'proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'Skip the queue', 'body', 'en body',
      'copy', jsonb_build_object('en', jsonb_build_object('title', 't', 'body', 'b'), 'ro', jsonb_build_object('title', 't', 'body', 'b')),
      'risk_tier', 'medium', 'window_min', 5, 'cap', 3, 'alert', 'proposed'))));
  select quest_id into qid from quests where status = 'proposed';
  assert qid is not null, 'quest proposed';
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'dup', 'body', 'x', 'cap', 3, 'alert', 'dup'))));
  assert (select count(*) from quests) = 1, 'no second quest while one is open for the same zone';
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', nonquest, 'to_zone', quiet, 'reward_lei', 10, 'title', 'x', 'body', 'x', 'cap', 3, 'alert', 'x'))));
  assert (select count(*) from quests) = 1, 'no quests from a no-quest zone';

  r := tap(pg_temp.new_event(), bandA, hot, 'totem', now_iso, 'audience');
  assert r ->> 'result' = 'ok', 'a proposed quest is not offered';
  perform ops_approve(pass, qid);
  assert (select status from quests where quest_id = qid) = 'approved', 'approved';

  -- ---- test 1: duplicate event_id
  ev := pg_temp.new_event();
  r := tap(ev, bandA, hot, 'totem', now_iso, 'audience');
  -- ---- test 2: flagged zone with an approved quest returns a card
  assert r ->> 'result' = 'quest', 'test 2: quest card returned';
  assert r -> 'quest' ->> 'title' = 'Skip the queue' and (r -> 'quest' ->> 'window_min')::int = 5, 'card fields';
  assert (select state from quest_offers where offer_id = (r ->> 'offer_id')::uuid) = 'shown', 'offer is shown';
  assert (tap(ev, bandA, hot, 'totem', now_iso, 'audience')) ->> 'duplicate' = 'true', 'test 1: duplicate flag';
  assert (tap(ev, bandA, hot, 'totem', now_iso, 'audience')) ->> 'result' = 'quest', 'duplicate returns the first reply';
  assert (select count(*) from taps where event_id = ev::uuid) = 1, 'test 1: one row';

  -- ---- test 3: cooldown
  r := tap(pg_temp.new_event(), bandA, hot, 'totem', now_iso, 'audience');
  assert r ->> 'result' = 'ok', 'test 3: one interrupt per band per 3 minutes';
  update bands set last_interrupt_at = now() - interval '4 minutes' where band_id = bandA::uuid;
  assert (tap(pg_temp.new_event(), bandA, hot, 'totem', now_iso, 'audience')) ->> 'result' = 'ok',
         'a band is offered a given quest only once';

  -- ---- accept -> pending -> test 7: complete
  r := tap(pg_temp.new_event(), bandB, hot, 'totem', now_iso, 'audience');
  oid := (r ->> 'offer_id')::uuid;
  r := quest_accept(oid::text, bandB);
  assert r ->> 'result' = 'accepted', 'accepted';
  assert (quest_accept(oid::text, bandB)) ->> 'result' = 'already_done', 'accept is idempotent';
  assert (public_snapshot(bandB) -> 'bands' -> bandB ->> 'pending_lei')::int = 10, 'reward is pending until confirmed';
  r := tap(pg_temp.new_event(), bandB, quiet, 'totem', now_iso, 'audience');
  assert r ->> 'result' = 'quest_complete' and (r ->> 'hype_level')::int = 1 and (r ->> 'reward_lei')::int = 10,
         'test 7: quest_complete, hype +1';
  assert (public_snapshot(bandB) -> 'bands' -> bandB ->> 'credit_lei')::int = 10
     and (public_snapshot(bandB) -> 'bands' -> bandB ->> 'pending_lei')::int = 0, 'credit paid, pending cleared';
  assert (tap(pg_temp.new_event(), bandB, quiet, 'totem', now_iso, 'audience')) ->> 'result' = 'ok', 'completes once';

  -- ---- decline logs the tap and counts
  r := tap(pg_temp.new_event(), bandC, hot, 'totem', now_iso, 'audience');
  assert (quest_decline((r ->> 'offer_id'), bandC)) ->> 'result' = 'declined', 'decline';
  assert (select declined from quests where quest_id = qid) = 1, 'declined counted';
  assert (select count(*) from taps where band_id = bandC::uuid) = 1, 'the original tap stays logged';

  -- ---- test 8: accept, then tap after the deadline
  r := tap(pg_temp.new_event(), bandH, hot, 'totem', now_iso, 'audience');
  oid := (r ->> 'offer_id')::uuid;
  perform quest_accept(oid::text, bandH);
  update quest_offers set deadline_at = now() - interval '1 second' where offer_id = oid;
  assert (tap(pg_temp.new_event(), bandH, quiet, 'totem', now_iso, 'audience')) ->> 'result' = 'ok', 'test 8: plain ok';
  assert (select state from quest_offers where offer_id = oid) = 'expired', 'test 8: offer expired';
  update quests set accepts = accepts - 1 where quest_id = qid;  -- give that accept back for the cap test

  -- ---- test 4: cap (cap = 3; bandB already accepted, so two more fit)
  perform quest_accept((tap(pg_temp.new_event(), bandD, hot, 'totem', now_iso, 'audience') ->> 'offer_id'), bandD);
  r := tap(pg_temp.new_event(), bandE, hot, 'totem', now_iso, 'audience');
  perform quest_accept((r ->> 'offer_id'), bandE);
  r := tap(pg_temp.new_event(), bandF, hot, 'totem', now_iso, 'audience');
  assert r ->> 'result' = 'ok', 'cap reached: no more offers';
  assert (select status from quests where quest_id = qid) = 'closed_full', 'test 4: quest closes as closed_full';
  assert (select accepts from quests where quest_id = qid) = 3, 'test 4: counter never exceeds cap';

  -- a card shown before the cap filled: accepting is refused
  update quests set created_clock = created_clock - 1;  -- past the recent-quest guard (sim clock)
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q2', 'body', 'x', 'cap', 1, 'alert', 'q2'))));
  select quest_id into q2 from quests where title = 'q2';
  perform ops_approve(pass, q2);
  r := tap(pg_temp.new_event(), bandF, hot, 'totem', now_iso, 'audience');
  oid := (r ->> 'offer_id')::uuid;
  r := tap(pg_temp.new_event(), bandG, hot, 'totem', now_iso, 'audience');
  assert (quest_accept((r ->> 'offer_id'), bandG)) ->> 'result' = 'accepted', 'first accept fits the cap of 1';
  r := quest_accept(oid::text, bandF);
  assert r ->> 'result' = 'closed' and r ->> 'reason' = 'full', 'test 4: one more accept is closed/full';
  assert (select accepts from quests where quest_id = q2) = 1, 'counter never exceeds cap';

  -- ---- test 5: destination density above 80%
  update quests set created_clock = created_clock - 1;  -- past the recent-quest guard (sim clock)
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q3', 'body', 'x', 'cap', 50, 'alert', 'q3'))));
  select quest_id into qid from quests where title = 'q3';
  perform ops_approve(pass, qid);
  update zone_state set occupancy = round((select capacity from zones where zone_id = quiet) * 0.85) where zone_id = quiet;
  r := tap(pg_temp.new_event(), bandA, hot, 'totem', now_iso, 'audience');
  assert r ->> 'result' = 'ok', 'test 5: destination above 80%: no quest';
  assert (select status from quests where quest_id = qid) = 'closed_full', 'quest closes as full';
  update quests set created_clock = created_clock - 1;  -- past the recent-quest guard (sim clock)
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q4', 'body', 'x', 'cap', 50, 'alert', 'q4'))));
  assert (select count(*) from quests where title = 'q4') = 0, 'server refuses proposals into a full zone';
  -- approval refused when the destination filled while the proposal waited
  update zone_state set occupancy = round((select capacity from zones where zone_id = quiet) * 0.2) where zone_id = quiet;
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q5', 'body', 'x', 'cap', 50, 'alert', 'q5'))));
  select quest_id into qid from quests where title = 'q5';
  update zone_state set occupancy = round((select capacity from zones where zone_id = quiet) * 0.9) where zone_id = quiet;
  assert (ops_approve(pass, qid)) ->> 'result' = 'refused', 'test 5: /ops approval refused';
  update zone_state set occupancy = round((select capacity from zones where zone_id = quiet) * 0.2) where zone_id = quiet;

  -- ---- test 6: a no-quest zone never gets a quest
  update quests set created_clock = created_clock - 1;  -- past the recent-quest guard (sim clock)
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q6', 'body', 'x', 'cap', 50, 'alert', 'q6'))));
  select quest_id into qid from quests where title = 'q6';
  perform ops_approve(pass, qid);
  update quests set from_zone = nonquest where quest_id = qid;  -- force a quest that points at a no-quest zone
  assert (tap(pg_temp.new_event(), gen_random_uuid()::text, nonquest, 'totem', now_iso, 'audience')) ->> 'result' = 'ok',
         'test 6: tapping a no-quest zone never returns a quest';
  update quests set from_zone = hot where quest_id = qid;

  -- ---- approval expiry
  perform ops_close_quest(pass, qid);
  update quests set created_clock = created_clock - 1;  -- past the recent-quest guard (sim clock)
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q7', 'body', 'x', 'cap', 50, 'alert', 'q7'))));
  select quest_id into qid from quests where title = 'q7';
  update quests set expires_at = now() - interval '1 second' where quest_id = qid;
  perform sim_write_state(pass, 'tabA', '{}');
  assert (select status from quests where quest_id = qid) = 'closed_expired', 'unapproved quests expire';

  -- ---- test 10: rejected taps store nothing (bad_request, unknown_zone)
  n := (select count(*) from taps);
  assert (tap('not-a-uuid', bandA, hot, 'totem', now_iso, 'audience')) ->> 'reason' = 'bad_request', 'bad event id';
  assert (tap(pg_temp.new_event(), bandA, hot, 'totem', null, 'audience')) ->> 'reason' = 'bad_request', 'missing ts';
  assert (tap(pg_temp.new_event(), bandA, hot, 'bogus', now_iso, 'audience')) ->> 'reason' = 'bad_request', 'bad type';
  assert (tap(pg_temp.new_event(), bandA, 'nowhere', 'totem', now_iso, 'audience')) ->> 'reason' = 'unknown_zone', 'unknown zone';
  assert (select count(*) from taps) = n, 'test 10: nothing stored';

  -- ---- clock skew and rate limit (spec 6, steps 2 and 4)
  assert (tap(pg_temp.new_event(), bandA, hot, 'totem', to_char(now() at time zone 'utc' - interval '11 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience')) ->> 'reason' = 'clock_skew',
         'ts more than 10 minutes off is rejected';
  assert (tap(pg_temp.new_event(), bandA, hot, 'totem', to_char(now() at time zone 'utc' - interval '11 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'sim')) ->> 'result' <> 'rejected',
         'sim is exempt from the skew check';
  delete from taps where band_id = bandA::uuid;
  for n in 1..5 loop
    perform tap(pg_temp.new_event(), bandA, hot, 'totem', now_iso, 'audience');
  end loop;
  assert (tap(pg_temp.new_event(), bandA, hot, 'totem', now_iso, 'audience')) ->> 'reason' = 'rate_limited',
         'more than 5 taps in 10 seconds is rate limited';

  -- ---- test 9: offline replay, in order, no late quest
  update quests set created_clock = created_clock - 1;  -- past the recent-quest guard (sim clock)
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'q8', 'body', 'x', 'cap', 50, 'alert', 'q8'))));
  select quest_id into qid from quests where title = 'q8';
  perform ops_approve(pass, qid);
  r := tap(pg_temp.new_event(), gen_random_uuid()::text, hot, 'totem',
           to_char(now() at time zone 'utc' - interval '5 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience');
  assert r ->> 'result' = 'ok', 'test 9: a tap replayed from 5 minutes ago never triggers a late quest';

  -- ---- kill switch + emergency
  perform ops_set_emergency(pass, 'Move calmly to the exits');
  assert (select count(*) from quests where status in ('proposed', 'approved')) = 0, 'kill switch closes every quest';
  assert (select status from quests where quest_id = qid) = 'closed_by_ops', 'closed_by_ops';
  assert (public_snapshot(null) ->> 'emergency') = 'Move calmly to the exits', 'emergency is in the public snapshot';
  perform ops_set_emergency(pass, null);

  -- ---- snapshots never leak other bands
  r := public_snapshot(bandB);
  assert not (r::text like '%' || bandA || '%') and not (r::text like '%' || bandC || '%'), 'other bands are not exposed';
  assert r -> 'bands' ? bandB and jsonb_array_length(r -> 'offers') >= 1, 'own band and offers';
  assert not (r ? 'alerts') and not (r ? 'audience'), 'ops data is not in the public snapshot';
  r := ops_snapshot(pass, bandB);
  assert (r ? 'alerts') and (r ? 'history') and (r ? 'host'), 'ops snapshot shape';
  assert not (r::text like '%' || bandA || '%'), 'ops snapshot hashes band ids';

  -- ---- reset wipes live data and keeps the static venue data
  perform tap(pg_temp.new_event(), gen_random_uuid()::text, hot, 'totem', now_iso, 'audience');
  perform ops_set_speed(pass, 10);
  n := (select epoch from sim_state);
  perform ops_reset(pass);
  assert (select count(*) from taps) = 0 and (select count(*) from quests) = 0
     and (select count(*) from bands) = 0 and (select count(*) from quest_offers) = 0
     and (select count(*) from alerts) = 0 and (select count(*) from sim_history) = 0, 'reset clears live data';
  assert (select clock from sim_state) = (select start_clock from scenario), 'reset restores the clock';
  assert (select speed from sim_state) = 1 and (select running from sim_state) and (select emergency from sim_state) is null,
         'reset restores speed, running and clears the emergency';
  assert (select epoch from sim_state) = n + 1, 'reset bumps the epoch so the sim host notices';
  assert (select count(*) from zone_state where flag <> 'none' or audience_taps <> 0 or wait_min > 5) = 0, 'zone state back to the start';
  assert (select count(*) from entities) = 175 and (select count(*) from events) = 145
     and (select count(*) from locations) = 8 and (select count(*) from zones) = 11, 'static venue data is untouched';
  assert exists (select 1 from scenario) and exists (select 1 from game_config), 'scenario and safety limits are untouched';
  assert ops_verify(pass), 'the ops passcode survives a reset';
  assert (public_snapshot(null) -> 'sim' ->> 'epoch')::int = n + 1, 'snapshot reports the epoch';
  -- reset_live_data() has no passcode check: SQL editor only
  perform reset_live_data();

  -- ---- v2 engine: auto-approve only below 50 people, quest kind, sim-clock bookkeeping
  update zone_state set occupancy = round((select capacity from zones where zone_id = quiet) * 0.2) where zone_id = quiet;
  perform sim_write_state(pass, 'tabA', jsonb_build_object('clock', 1430, 'proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 5, 'title', 'v2a', 'body', 'x', 'cap', 50, 'risk_tier', 'low',
      'kind', 'time_shift', 'alert', 'v2a'))));
  select quest_id into qid from quests where title = 'v2a';
  assert (select status = 'proposed' and risk_tier = 'medium' from quests where quest_id = qid),
         'a low-risk proposal for 50 people is downgraded to medium';
  assert (select kind = 'time_shift' and created_clock = 1430 from quests where quest_id = qid), 'kind and created clock stored';
  perform sim_write_state(pass, 'tabA', jsonb_build_object('clock', 1431));
  perform ops_approve(pass, qid);
  assert (select live_from_clock from quests where quest_id = qid) = 1431, 'approval records the sim clock';
  -- the engine closes a quest and opens its replacement in the same tick
  perform sim_write_state(pass, 'tabA', jsonb_build_object('clock', 1432,
      'close', jsonb_build_array(jsonb_build_object('quest_id', qid, 'reason', 'better destination found')),
      'proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 0, 'title', 'v2b', 'body', 'x', 'cap', 49, 'risk_tier', 'low',
      'kind', 'time_shift', 'alert', 'v2b'))));
  assert (select status = 'closed_expired' and closed_reason = 'better destination found' from quests where quest_id = qid),
         'engine close is applied';
  select quest_id into q2 from quests where title = 'v2b';
  assert (select status = 'approved' and risk_tier = 'low' and live_from_clock = 1432 from quests where quest_id = q2),
         'a replacement under 50 people auto-approves in the same tick';
  assert exists (select 1 from jsonb_array_elements(public_snapshot(null) -> 'quests') e
                  where e ->> 'quest_id' = q2::text and e ->> 'kind' = 'time_shift'), 'snapshot reports the quest kind';
  -- no new quest from the same zone within half a sim minute of the last one
  perform sim_write_state(pass, 'tabA', jsonb_build_object('clock', 1432.2,
      'close', jsonb_build_array(jsonb_build_object('quest_id', q2, 'reason', 'queue back to normal')),
      'proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 0, 'title', 'v2c', 'body', 'x', 'cap', 10, 'risk_tier', 'low', 'alert', 'v2c'))));
  assert (select count(*) from quests where title = 'v2c') = 0, 'recent-quest guard runs on the sim clock';

  -- ---- demo night and engine switch
  perform ops_set_mode(pass, 'beach-please', 'v2', 1573, 155000);
  assert (select scenario = 'beach-please' and clock = 1573 and agents = 155000 from sim_state),
         'mode switch sets the night, its start clock and crowd label';
  assert (select count(*) from quests) = 0, 'mode switch wipes live data';
  assert (public_snapshot(null) -> 'sim' ->> 'scenario') = 'beach-please', 'snapshot reports the night';
  perform ops_reset(pass);
  assert (select clock from sim_state) = 1573, 'reset restarts the current night';
  begin
    perform ops_set_mode(pass, 'beach-please', 'v1', 1573, 155000);
    assert false, 'v1 only runs the NIBIRU night';
  exception when sqlstate '22023' then null; end;
  perform ops_set_mode(pass, 'nibiru', 'v1', (select start_clock from scenario), 5000);
  assert (select engine = 'v1' and clock = (select start_clock from scenario) from sim_state), 'back to the scripted night';
end $$;

-- ---- test 11 and permissions as the anonymous (browser) role
set local role anon;
do $$
declare z text; r jsonb;
begin
  begin perform 1 from taps limit 1; assert false, 'test 11: anon must not read taps';
  exception when insufficient_privilege then null; end;
  begin insert into taps (event_id, band_id, zone_id, type, source) values (gen_random_uuid(), gen_random_uuid(), 'x', 'pos', 'sim');
        assert false, 'test 11: anon must not insert into taps';
  exception when insufficient_privilege then null; end;
  begin perform 1 from bands limit 1; assert false, 'anon must not read bands';
  exception when insufficient_privilege then null; end;
  begin perform 1 from quest_offers limit 1; assert false, 'anon must not read offers';
  exception when insufficient_privilege then null; end;
  begin perform 1 from sim_host limit 1; assert false, 'anon must not read the host lock';
  exception when insufficient_privilege then null; end;
  begin perform 1 from ops_config limit 1; assert false, 'anon must not read the passcode hash';
  exception when insufficient_privilege then null; end;
  begin insert into quests (from_zone, to_zone, title, body, cap, reward_lei, expires_at)
        values ('x', 'y', 'a', 'b', 1, 1, now()); assert false, 'anon must not write quests';
  exception when insufficient_privilege then null; end;
  begin perform set_ops_passcode('hacked'); assert false, 'anon must not set the passcode';
  exception when insufficient_privilege then null; end;
  begin perform reset_live_data(); assert false, 'anon must not call reset_live_data';
  exception when insufficient_privilege then null; end;
  begin perform run_quest_lifecycle(); assert false, 'internal functions are private';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from zone_state) > 0 and (select count(*) from quests) >= 0, 'anon can read zone_state and quests';
  select zone_id into z from zone_state limit 1;
  r := tap(gen_random_uuid()::text, gen_random_uuid()::text, z, 'totem',
           to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience');
  assert r ->> 'result' = 'ok', 'anon can tap';
end $$;
reset role;

rollback;
\echo 'All SQL tests passed'
