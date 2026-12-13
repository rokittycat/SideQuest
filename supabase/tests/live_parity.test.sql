-- SQL tests for 0028_live_parity: live (Supabase) mode holds the same rules as the in-browser mock.
-- Everything is rolled back.
begin;

update game_config set holdout_share = 0 where id = 1;

create function pg_temp.iso(p_at timestamptz) returns text language sql as $$
  select to_char(p_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
create function pg_temp.new_event() returns text language sql as $$ select gen_random_uuid()::text $$;

do $$
declare
  pass text := 'test-passcode'; hot text; quiet text; other text; r jsonb; qid uuid; q2 uuid; oid uuid; cid uuid; q quests;
  a text := gen_random_uuid()::text; b text := gen_random_uuid()::text;
begin
  perform set_ops_passcode(pass);
  select hot_bar_entity, quiet_entity into hot, quiet from scenario where id = 1;
  select id into other from entities where kind = 'bar' and id <> hot order by id limit 1;
  perform ops_reset(pass);
  perform ops_claim_host(pass, 'tabA', true);
  update entity_state set occupancy = round((select capacity from entities where id = quiet) * 0.2) where entity_id = quiet;
  perform sim_write_state(pass, 'tabA', jsonb_build_object(
    'proposals', jsonb_build_array(jsonb_build_object(
      'from_entity', hot, 'to_entity', quiet, 'title', 'Skip the queue', 'body', 'en body',
      'risk_tier', 'medium', 'window_min', 5, 'cap', 50, 'alert', 'proposed'))));
  select quest_id into qid from quests where status = 'proposed' and from_entity = hot;
  perform ops_approve(pass, qid);

  -- ---- offers carry why the card ended, in the live snapshot and in the published one
  r := tap(pg_temp.new_event(), a, hot, 'totem', pg_temp.iso(now()), 'audience', pg_temp.iso(now()));
  assert r ->> 'result' = 'quest', format('a tap at the source gets the offer: %s', r);
  oid := (r ->> 'offer_id')::uuid;

  -- ---- a quest the planner closes is the planner's, not ops'
  perform host_close_quest(pass, qid, 'queue back to normal');
  select * into q from quests where quest_id = qid;
  assert q.status = 'closed_expired', format('the planner''s close is closed_expired, as in the mock: %s', q.status);
  assert q.closed_reason = 'queue back to normal', format('with the planner''s reason: %s', q.closed_reason);
  assert (select ended from quest_offers where offer_id = oid) = 'cleared',
         'the card it withdrew ends as the mock''s endedReason says (queue back to normal: cleared, 0029)';
  delete from live_cache where true;
  r := public_snapshot(a);
  assert (select o ->> 'ended' from jsonb_array_elements(r -> 'offers') o where o ->> 'offer_id' = oid::text) = 'cleared',
         format('public_snapshot sends the offer''s ended reason: %s', r -> 'offers');
  perform publish_snapshot(pass);
  r := public_snapshot(a);
  assert (select o ->> 'ended' from jsonb_array_elements(r -> 'offers') o where o ->> 'offer_id' = oid::text) = 'cleared',
         'and so does the published snapshot';
  begin
    perform host_close_quest('wrong', qid, 'x');
    assert false, 'host_close_quest needs the ops passcode';
  exception when others then
    assert sqlerrm not like '%host_close_quest needs%', sqlerrm;
  end;
  -- ---- the simulated crowd follows an approved crowd quest from any bar, and sim_moves counts it per quest
  perform sim_write_state(pass, 'tabA', jsonb_build_object(
    'proposals', jsonb_build_array(jsonb_build_object(
      'from_entity', other, 'to_entity', quiet, 'title', 'From another bar', 'body', 'en body',
      'risk_tier', 'medium', 'window_min', 5, 'cap', 50, 'alert', 'proposed'))));
  select quest_id into q2 from quests where status = 'proposed' and from_entity = other;
  perform ops_approve(pass, q2);
  perform sim_feed(pass, 'feeder', jsonb_build_object('clock', 1330, 'taps', '{}'::jsonb,
    'quest_progress', jsonb_build_array(jsonb_build_object('quest_id', q2, 'sim_accepts_delta', 6, 'sim_completed_delta', 5))));
  assert (select sim_completed from quests where quest_id = q2) = 5, 'sim_feed takes progress on a quest from any bar';
  update quests set completed = 2 where quest_id = qid; -- two fans with the app arrived on the first quest

  -- a partner campaign's arrivals are not crowd moves
  select campaign_id into cid from campaigns limit 1;
  assert cid is not null, 'the demo campaigns are restored by ops_reset';
  insert into quests select * from jsonb_populate_record(null::quests, to_jsonb(q) ||
    jsonb_build_object('quest_id', gen_random_uuid(), 'campaign_id', cid, 'completed', 7, 'status', 'approved'));

  r := sim_moves(pass);
  assert jsonb_array_length(r) = 2, format('one row per crowd quest with arrivals: %s', r);
  assert (select (m ->> 'completed')::int from jsonb_array_elements(r) m where m ->> 'quest_id' = qid::text) = 2, format('fans with the app: %s', r);
  assert (select (m ->> 'completed')::int from jsonb_array_elements(r) m where m ->> 'quest_id' = q2::text) = 5,
         format('and the simulated crowd, as the impact card counts them (completed + sim_completed): %s', r);
  assert (select m ->> 'from_entity' from jsonb_array_elements(r) m where m ->> 'quest_id' = q2::text) = other, 'with its route';

  -- an ops close is still recorded as ops
  perform ops_close_quest(pass, q2, 'ended by ops');
  assert (select status from quests where quest_id = q2) = 'closed_by_ops', 'ops_close_quest still records ops';
end $$;

rollback;
