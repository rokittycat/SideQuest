-- SQL tests for the safety rules in tap() and the quest functions.
-- Run against a database that has the migrations + seed applied:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/questline.test.sql
-- Everything runs in one transaction that is rolled back, so no data is left behind.
begin;

do $$
declare
  hot text; quiet text; head text; tok uuid; r jsonb; qid uuid; q2 uuid; n int;
  pin text := 'questline';
begin
  select hot_bar_zone, quiet_zone, headliner_zone into hot, quiet, head from scenario where id = 1;
  perform reset_scenario(pin);

  -- ---- seed data matches nibiru-data (real entities only)
  assert (select count(*) from entities) = 175, 'expected 175 real entities';
  assert (select count(*) from events) = 145, 'expected 145 events';
  assert (select count(*) from entities where name is null) = 0, 'entity names';
  assert exists (select 1 from events e join scenario s on s.headliner_event_id = e.id
                  where e.ends_at = timestamp '2026-09-04 23:45' at time zone 'Europe/Bucharest'),
         'headliner end time is converted from Bucharest local time';
  assert (select count(*) from zones z join entities e on e.public_id = z.entity_public_id) = (select count(*) from zones),
         'every zone points at a real entity';

  -- ---- ops PIN
  begin
    perform approve_quest('wrong', gen_random_uuid());
    assert false, 'wrong pin must be rejected';
  exception when sqlstate '28000' then null;
  end;
  assert ops_verify(pin) and not ops_verify('nope'), 'ops_verify';

  -- ---- sim host lock
  tok := claim_sim_host(pin, 'tabA');
  assert tok is not null, 'first tab becomes host';
  assert claim_sim_host(pin, 'tabB') is null, 'second tab stays read-only while host is live';
  assert claim_sim_host(pin, 'tabA') = tok, 'same tab keeps its token';
  assert (sim_publish(gen_random_uuid(), '{}'))->>'ok' = 'false', 'bad token rejected';
  assert claim_sim_host(pin, 'tabB', true) is not null, 'take over';
  tok := claim_sim_host(pin, 'tabA', true);

  -- ---- proposal -> approval
  update zone_state set fill = 0.2 where zone_id = quiet;
  perform sim_publish(tok, jsonb_build_object(
    'clock', 1420, 'zones', '[]'::jsonb,
    'proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'Side quest', 'body_en', 'en',
      'body_ro', 'ro', 'risk', 'medium', 'window_min', 5, 'cap', 3, 'alert', 'proposed'))));
  select id into qid from quests where status = 'proposed';
  assert qid is not null, 'quest proposed';
  perform sim_publish(tok, jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'dup', 'body_en', 'x',
      'body_ro', 'x', 'cap', 3, 'alert', 'dup'))));
  assert (select count(*) from quests) = 1, 'no second quest while one is open for the same zone';

  -- before approval: taps get no quest
  r := tap('e1', 'bandA', hot, 'pos');
  assert r ->> 'kind' = 'ok', 'proposed quest is not offered';

  perform approve_quest(pin, qid);
  assert (select status from quests where id = qid) = 'active', 'approved';

  -- ---- interrupt, dedupe, cooldown
  r := tap('e2', 'bandA', hot, 'pos');
  assert r ->> 'kind' = 'quest', 'flagged zone interrupts with a quest';
  assert r ->> 'kind' = 'quest' and (r -> 'offer' ->> 'band_id') = 'bandA';
  assert (tap('e2', 'bandA', hot, 'pos')) ->> 'kind' = 'duplicate', 'same event_id is dropped';
  assert (select count(*) from taps where event_id = 'e2') = 1, 'duplicate not stored twice';
  assert (tap('e3', 'bandA', hot, 'pos')) ->> 'kind' = 'ok', 'cooldown: one interrupt per band per 3 minutes';
  update bands set last_offer_at = now() - interval '4 minutes' where band_id = 'bandA';
  assert (tap('e3b', 'bandA', hot, 'pos')) ->> 'kind' = 'ok', 'a band is offered a given quest only once';

  -- ---- accept -> pending -> complete
  r := respond_to_offer((tap('e4', 'bandB', hot, 'pos') -> 'offer' ->> 'id')::uuid, true);
  assert r ->> 'status' = 'accepted', 'accepted';
  assert (select pending_lei from bands where band_id = 'bandB') = 10, 'reward is pending until a reader confirms';
  r := tap('e5', 'bandB', quiet, 'totem');
  assert r ->> 'kind' = 'complete' and (r ->> 'hype')::int = 2, 'completing at the destination';
  assert (select credit_lei from bands where band_id = 'bandB') = 10
     and (select pending_lei from bands where band_id = 'bandB') = 0, 'credit paid, pending cleared';
  assert (tap('e6', 'bandB', quiet, 'totem')) ->> 'kind' = 'ok', 'quest completes only once';

  -- ---- decline logs the tap and counts
  r := respond_to_offer((tap('e7', 'bandC', hot, 'pos') -> 'offer' ->> 'id')::uuid, false);
  assert r ->> 'status' = 'declined' and (select declined from quests where id = qid) = 1, 'decline';
  assert exists (select 1 from taps where event_id = 'e7'), 'original tap is still logged';

  -- ---- quest cap (cap = 3: bandB accepted, so room for 2 more)
  perform respond_to_offer((tap('e8', 'bandD', hot, 'pos') -> 'offer' ->> 'id')::uuid, true);
  perform respond_to_offer((tap('e9', 'bandE', hot, 'pos') -> 'offer' ->> 'id')::uuid, true);
  r := tap('e10', 'bandF', hot, 'pos');
  assert r ->> 'kind' = 'ok', 'cap reached: no more offers';
  assert (select closed_reason from quests where id = qid) = 'cap reached', 'quest closes at cap';

  -- ---- density block at the destination
  update quests set created_at = now() - interval '2 minutes';
  perform sim_publish(tok, jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'q2', 'body_en', 'x', 'body_ro', 'x',
      'cap', 50, 'alert', 'second'))));
  select id into q2 from quests where status = 'proposed';
  assert q2 is not null, 'second quest proposed once the first closed';
  perform approve_quest(pin, q2);
  update zone_state set fill = 0.85 where zone_id = quiet;
  r := tap('e11', 'bandG', hot, 'pos');
  assert r ->> 'kind' = 'ok', 'destination above 80%: no offer';
  assert (select closed_reason from quests where id = q2) = zone_name(quiet) || ' is full now', 'quest closes as full';
  update zone_state set fill = 0.9 where zone_id = quiet;
  perform sim_publish(tok, jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'q3', 'body_en', 'x', 'body_ro', 'x',
      'cap', 50, 'alert', 'blocked'))));
  assert (select count(*) from quests where title_en = 'q3') = 0, 'server refuses proposals into a full zone';

  -- ---- approval expiry
  update zone_state set fill = 0.2 where zone_id = quiet;
  update quests set created_at = now() - interval '2 minutes' where true;
  perform sim_publish(tok, jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'q4', 'body_en', 'x', 'body_ro', 'x',
      'cap', 50, 'alert', 'q4'))));
  select id into qid from quests where title_en = 'q4';
  update quests set approve_by = now() - interval '1 second' where id = qid;
  perform sim_publish(tok, '{}');
  assert (select status from quests where id = qid) = 'closed', 'unapproved quests expire';

  -- ---- accept after the quest closed -> expired offer
  update quests set created_at = now() - interval '2 minutes';
  perform sim_publish(tok, jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'q5', 'body_en', 'x', 'body_ro', 'x',
      'cap', 50, 'alert', 'q5'))));
  select id into qid from quests where title_en = 'q5';
  perform approve_quest(pin, qid);
  r := tap('e12', 'bandH', hot, 'pos');
  perform end_quest(pin, qid);
  r := respond_to_offer((r -> 'offer' ->> 'id')::uuid, true);
  assert r ->> 'status' = 'expired', 'accepting a closed quest expires the offer';

  -- ---- kill switch
  update quests set created_at = now() - interval '2 minutes';
  perform sim_publish(tok, jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
      'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title_en', 'q6', 'body_en', 'x', 'body_ro', 'x',
      'cap', 50, 'alert', 'q6'))));
  perform set_emergency(pin, 'Move calmly to the exits');
  assert (select count(*) from quests where status <> 'closed') = 0, 'kill switch closes every quest';
  r := tap('e13', 'bandI', hot, 'pos');
  assert r ->> 'kind' = 'emergency' and r ->> 'message' = 'Move calmly to the exits', 'emergency overrides taps';
  perform set_emergency(pin, null);
  assert (select emergency from sim_state) is null, 'emergency cleared';

  -- ---- snapshot never leaks raw band ids; only own data
  r := live_snapshot('bandB');
  assert not (r::text like '%bandA%') and not (r::text like '%bandC%'), 'other bands are not exposed';
  assert r -> 'bands' ? 'bandB' and jsonb_array_length(r -> 'offers') >= 1, 'own band and offers are returned';
  assert exists (select 1 from jsonb_array_elements(r -> 'audience') a where (a ->> 'own')::boolean), 'own dot is flagged';
  assert (r -> 'zones') ? hot and (r -> 'sim') ? 'clock', 'snapshot shape';

  -- ---- reset
  perform reset_scenario(pin);
  assert (select count(*) from taps) = 0 and (select count(*) from quests) = 0, 'reset clears live data';
  assert (select clock from sim_state) = (select start_clock from scenario), 'reset restores the clock';
end $$;

-- ---- permissions as the anonymous (browser) role
set local role anon;
do $$
declare n int;
begin
  begin perform 1 from taps limit 1; assert false, 'anon must not read taps';
  exception when insufficient_privilege then null; end;
  begin perform 1 from bands limit 1; assert false, 'anon must not read bands';
  exception when insufficient_privilege then null; end;
  begin perform 1 from sim_host limit 1; assert false, 'anon must not read the host token';
  exception when insufficient_privilege then null; end;
  begin perform 1 from ops_config limit 1; assert false, 'anon must not read the pin hash';
  exception when insufficient_privilege then null; end;
  begin insert into quests (from_zone, to_zone, reward_lei, title_en, body_en, body_ro, cap)
        values ('x', 'y', 1, 'a', 'b', 'c', 1); assert false, 'anon must not write quests';
  exception when insufficient_privilege then null; end;
  begin perform set_ops_pin('hacked'); assert false, 'anon must not set the pin';
  exception when insufficient_privilege then null; end;
  begin perform run_quest_lifecycle(); assert false, 'internal functions are private';
  exception when insufficient_privilege then null; end;
  select count(*) into n from zone_state;
  assert n > 0, 'anon can read zone_state';
  assert (tap('anon-1', 'bandZ', (select id from zones limit 1), 'totem')) ->> 'kind' = 'ok', 'anon can tap';
end $$;
reset role;

rollback;
\echo 'All SQL tests passed'
