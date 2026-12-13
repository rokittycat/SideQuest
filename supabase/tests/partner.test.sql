-- SQL tests for profiles and partner quests (0005 to 0008). Everything is rolled back.
begin;

-- the random holdout (0025) is tested on its own in targeting.test.sql
update game_config set holdout_share = 0 where id = 1;

create function pg_temp.eid(p_public text) returns text language sql as $$ select id from entities where public_id = p_public $$;

-- older cases start without the demo set
create function pg_temp.clean() returns void language sql as $$ delete from campaigns; delete from profiles; delete from consent_log $$;
create function pg_temp.fan(p_band text, p_age text default '18+', p_interest text default 'gaming', p_on boolean default true)
returns void language sql as $$
  select profile_save(p_band, jsonb_build_object('age_band', p_age, 'interests', jsonb_build_array(p_interest), 'language', 'en',
    'switches', jsonb_build_object('personalised_quests', false, 'location', false, 'partner_offers', p_on)))
$$;
create function pg_temp.tap_at(p_band text, p_entity text) returns jsonb language sql as $$
  select tap(gen_random_uuid()::text, p_band, p_entity, 'totem', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience')
$$;

do $$
declare
  pass text := 'test-passcode'; hot text; quiet text; stand entities; brief jsonb; r jsonb; x jsonb;
  cid uuid; n int; oid text; qid uuid;
  partner text := gen_random_uuid()::text; other text := gen_random_uuid()::text;
  a text := gen_random_uuid()::text; minor text := gen_random_uuid()::text; rock text := gen_random_uuid()::text;
  early text := gen_random_uuid()::text; quitter text := gen_random_uuid()::text; late text := gen_random_uuid()::text;
begin
  perform set_ops_passcode(pass);
  perform ops_reset(pass);
  perform pg_temp.clean();
  select hot_bar_entity, quiet_entity into hot, quiet from scenario where id = 1;
  -- a stand that is not a game entity, a short walk from the hot bar, with room around it
  select e.* into stand from entities e join entities b on b.id = e.id and b.kind = 'stand'
   where partner_walk_min(hot, e.id) <= 5
     and not exists (select 1 from partner_near_entities(e.id) z where entity_fill(z) >= 0.8)
   order by e.public_id limit 1;
  update entity_state set occupancy = (select capacity * 0.3 from entities where id = stand.id) where entity_id = stand.id;
  assert stand.id is not null, 'found a stand to test with';

  brief := jsonb_build_object('type', 'sample', 'partner_name', stand.name, 'stand_id', stand.id, 'interests', '["gaming"]'::jsonb,
    'language', 'any', 'reward', 'sample', 'cap', 200, 'copy', jsonb_build_object(
      'en', jsonb_build_object('title', 'Free beer tasting', 'body', 'Come by.', 'disclaimer', 'Drink responsibly.'),
      'ro', jsonb_build_object('title', 'Degustare', 'body', 'Treci pe la noi.', 'disclaimer', '')));

  -- ---- briefs: no audience needed, no wording filter; shape is still enforced
  foreach x in array array[
      brief || '{"cap":49}', brief || '{"stand_id":"nope"}', brief || '{"partner_name":"Someone else"}',
      jsonb_set(brief, '{copy,en,title}', '["a"]'),
      jsonb_set(brief, '{copy,en,disclaimer}', to_jsonb(repeat('x', 201)))] loop
    assert partner_submit(other, x) ->> 'result' = 'rejected', format('rejected: %s', x);
  end loop;
  r := partner_submit(partner, brief);
  assert r ->> 'result' = 'pending', format('pending: %s', r);
  cid := (r ->> 'campaign_id')::uuid;

  assert ops_campaign_decide(pass, cid, 'approve') ->> 'result' = 'ok', 'approve';
  assert ops_campaign_decide(pass, cid, 'approve') ->> 'result' = 'refused', 'only once';
  assert (select kind from entities where id = stand.id) = 'stand', 'tap point created';

  perform pg_temp.fan(a); perform pg_temp.fan(minor, '16-17'); perform pg_temp.fan(rock, '18+', 'rock');
  perform pg_temp.fan(early); perform pg_temp.fan(quitter); perform pg_temp.fan(late);
  assert pg_temp.tap_at(early, hot) ->> 'result' = 'ok', 'nothing before launch';

  -- ---- launch
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid), 'no launch without a bottleneck';
  update entity_state set flag = 'bottleneck' where entity_id = hot;
  perform partner_tick(pass, 'tabB');
  assert not exists (select 1 from quests where campaign_id = cid), 'only the sim host launches';
  perform partner_tick(pass, 'tabA');
  perform partner_tick(pass, 'tabA');
  select count(*) into n from quests where campaign_id = cid and status = 'approved';
  assert n = 1, format('launched once: %s', n);

  -- ---- who gets it
  r := pg_temp.tap_at(a, hot);
  assert r ->> 'result' = 'quest' and r -> 'quest' -> 'partner' ->> 'name' = stand.name, format('eligible adult: %s', r);
  assert r -> 'quest' -> 'partner' -> 'disclaimer' ->> 'en' = 'Drink responsibly.', 'partner disclaimer is shown';
  oid := r ->> 'offer_id';
  assert partner_pop(a) ->> 'offer_id' = oid, 'the pop-up is the same offer, not a second one';
  assert pg_temp.tap_at(minor, hot) ->> 'result' = 'ok' and partner_pop(minor) is null, 'no partner quest for a minor';
  assert pg_temp.tap_at(rock, hot) ->> 'result' = 'ok' and partner_pop(rock) is null, 'interests must match';
  assert partner_pop(early) ->> 'offer_id' is not null, 'pop-up without a new tap';

  -- ---- a crowd quest is still proposed on the same bar
  perform sim_write_state(pass, 'tabA', jsonb_build_object('proposals', jsonb_build_array(jsonb_build_object(
    'from_entity', hot, 'to_entity', quiet, 'title', 'Crowd', 'body', 'b', 'cap', 600, 'alert', 'x'))));
  assert exists (select 1 from quests where campaign_id is null and status = 'proposed'), 'crowd quest proposed';

  -- ---- accept and complete at the stand
  assert quest_accept(oid, a) ->> 'result' = 'accepted', 'accept';
  r := pg_temp.tap_at(a, stand.id);
  assert r ->> 'result' = 'quest_complete', format('complete at the stand: %s', r);

  -- ---- opting out
  r := pg_temp.tap_at(quitter, hot);
  perform pg_temp.fan(quitter, '18+', 'gaming', false);
  assert partner_pop(quitter) is null, 'no pop-up after opting out';
  assert quest_accept(r ->> 'offer_id', quitter) ->> 'result' = 'closed', 'cannot accept after opting out';

  -- ---- pause and relaunch
  r := pg_temp.tap_at(late, hot);
  assert r ->> 'result' = 'quest';
  update entity_state set flag = 'none' where entity_id = hot;
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'paused';
  assert quest_accept(r ->> 'offer_id', late) ->> 'result' = 'closed', 'a paused quest cannot be accepted';
  update entity_state set flag = 'bottleneck' where entity_id = hot;
  perform ops_set_emergency(pass, 'Move away');
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'no launch in an emergency';
  perform ops_set_emergency(pass, null);
  perform partner_tick(pass, 'tabA');
  assert exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'relaunched';
  assert partner_pop(late) is null, 'each partner quest once per band';

  -- ---- the cap is for the whole campaign
  update campaigns set cap = 1 where campaign_id = cid;
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'cap reached';

  -- ---- what partner and ops see
  r := partner_campaigns(stand.id) -> 0;
  assert r -> 'results' ? 'offered' and r -> 'results' -> 'offered' = 'null'::jsonb, format('small counts hidden: %s', r);
  assert jsonb_array_length(ops_campaigns(pass)) >= 1;
  r := partner_patterns(stand.id, cid);
  assert jsonb_array_length(r) >= 1 and jsonb_array_length(r -> 0 -> 'history') >= 1, format('patterns: %s', r);
  assert partner_patterns('nobody', cid) = '[]'::jsonb, 'another partner sees nothing';
  r := partner_estimate(partner, brief);
  assert r ? 'near' and r ->> 'capacity' is not null, 'estimate';
  assert partner_estimate(partner, brief) = '"too_soon"'::jsonb;

  perform ops_campaign_decide(pass, cid, 'end');
  assert (select status from campaigns where campaign_id = cid) = 'closed';

  -- ---- reset removes stands and keeps the game entities
  perform ops_reset(pass);
  assert (select count(*) from entities) = 26 and not exists (select 1 from campaigns where not demo) and not exists (select 1 from entity_history);

  set local role anon;
  begin perform 1 from campaigns; assert false, 'anon campaigns'; exception when insufficient_privilege then null; end;
  begin perform 1 from entity_history; assert false, 'anon history'; exception when insufficient_privilege then null; end;
  perform partner_pop(a);
  reset role;
end $$;

-- ---- review fixes (0009)
do $$
declare
  pass text := 'test-passcode'; hot text; stand entities; brief jsonb; r jsonb; cid uuid; oid text;
  partner text := gen_random_uuid()::text;
  beside text := gen_random_uuid()::text; front text := gen_random_uuid()::text;
  taker text := gen_random_uuid()::text; orphan text := gen_random_uuid()::text;
begin
  perform ops_reset(pass);
  perform pg_temp.clean();
  select hot_bar_entity into hot from scenario where id = 1;
  select e.* into stand from entities e join entities b on b.id = e.id and b.kind = 'stand'
   where partner_walk_min(hot, e.id) <= 5
     and not exists (select 1 from partner_near_entities(e.id) z where entity_fill(z) >= 0.8)
   order by e.public_id limit 1;
  update entity_state set occupancy = (select capacity * 0.3 from entities where id = stand.id) where entity_id = stand.id;
  brief := jsonb_build_object('type', 'sample', 'partner_name', stand.name, 'stand_id', stand.id, 'interests', '["gaming"]'::jsonb,
    'language', 'any', 'reward', 'sample', 'cap', 200, 'copy', jsonb_build_object(
      'en', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', ''),
      'ro', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', '')));

  -- no quest may send people to a no-quest entity
  r := partner_submit(partner, brief || jsonb_build_object('stand_id', pg_temp.eid('the-fool'),
         'partner_name', (select name from entities where public_id = 'the-fool')));
  assert r ->> 'result' = 'rejected', format('a stage cannot be a stand: %s', r);

  cid := (partner_submit(partner, brief) ->> 'campaign_id')::uuid;
  perform ops_campaign_decide(pass, cid, 'approve');
  perform pg_temp.fan(beside); perform pg_temp.fan(front); perform pg_temp.fan(taker); perform pg_temp.fan(orphan);
  perform pg_temp.tap_at(beside, pg_temp.eid('ursus-remix'));   -- beside the crowded bar
  perform pg_temp.tap_at(front, pg_temp.eid('the-fool'));       -- front of a stage
  perform pg_temp.tap_at(orphan, hot);
  update entity_state set flag = 'bottleneck' where entity_id = hot;
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');

  -- the pop-up: at the crowded bar's reader, never in a no-quest entity. The next bar (about 55 m) is not near:
  -- near is a tap at the source's reader, or a consented phone within 40 m (0025)
  assert partner_pop(front) is null, 'no pop-up at a stage';
  assert partner_pop(beside) is null, 'no pop-up at the next bar';
  assert partner_pop(orphan) is not null, 'pop-up for a fan who tapped the crowded bar''s reader';

  -- exact per-quest counts are not public
  r := pg_temp.tap_at(taker, hot);
  oid := r ->> 'offer_id';
  assert quest_accept(oid, taker) ->> 'result' = 'accepted';
  select q into r from jsonb_array_elements(public_snapshot(null) -> 'quests') q where q ->> 'campaign_id' = cid::text limit 1;
  assert (r ->> 'accepts')::int = 0 and (r ->> 'cap')::int = 0, format('counts hidden in the snapshot: %s', r);
  set local role anon;
  assert not exists (select 1 from quests where campaign_id is not null), 'anon sees no partner quest rows';
  reset role;

  -- only eligible fans complete
  perform pg_temp.fan(taker, '16-17');
  r := pg_temp.tap_at(taker, stand.id);
  assert r ->> 'result' = 'ok', format('no longer eligible, no completion: %s', r);

  -- a quest left over from an ended campaign is never offered and is closed by the next tick
  update campaigns set status = 'closed' where campaign_id = cid;
  assert partner_pop(orphan) is null, 'ended campaign is not offered';
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'orphan closed';

  -- reaching the cap ends the campaign
  update campaigns set status = 'live', cap = 1 where campaign_id = cid;
  update quests set completed = 1 where quest_id = (select quest_id from quests where campaign_id = cid limit 1);
  perform partner_tick(pass, 'tabA');
  assert (select status from campaigns where campaign_id = cid) = 'closed', 'cap reached ends it';
end $$;

-- ---- crowded places (0011)
do $$
declare
  pass text := 'test-passcode'; hot text; stand entities; other_stand text; brief jsonb; cid uuid; n int; alerts_before int;
  partner text := gen_random_uuid()::text;
begin
  perform ops_reset(pass);
  perform pg_temp.clean();
  select hot_bar_entity into hot from scenario where id = 1;
  select e.* into stand from entities e join entities b on b.id = e.id and b.kind = 'stand'
   where partner_walk_min(hot, e.id) <= 5
     and not exists (select 1 from partner_near_entities(e.id) z where entity_fill(z) >= 0.8)
   order by e.public_id limit 1;
  update entity_state set occupancy = (select capacity * 0.3 from entities where id = stand.id) where entity_id = stand.id;
  select id into other_stand from entities where kind = 'stand' and id <> stand.id
     and partner_walk_min(id, stand.id) <= 5 limit 1;
  brief := jsonb_build_object('type', 'sample', 'partner_name', stand.name, 'stand_id', stand.id, 'interests', '[]'::jsonb,
    'language', 'any', 'reward', 'sample', 'cap', 200, 'copy', jsonb_build_object(
      'en', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', ''),
      'ro', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', '')));
  cid := (partner_submit(partner, brief) ->> 'campaign_id')::uuid;
  perform ops_campaign_decide(pass, cid, 'approve');
  assert ops_claim_host(pass, 'tabA', true);
  update entity_state set occupancy = (select capacity * 0.85 from entities where id = other_stand) where entity_id = other_stand;
  update entity_state set occupancy = (select capacity * 0.5 from entities where id = stand.id) where entity_id = stand.id;
  perform partner_tick(pass, 'tabA');
  assert exists (select 1 from quests where campaign_id = cid and from_entity = other_stand and status = 'approved'), 'a crowded brand launches';
  assert not exists (select 1 from quests where campaign_id = cid and from_entity = pg_temp.eid('center-stage')), 'a stage never does';
  update entity_state set occupancy = (select capacity * 0.72 from entities where id = other_stand) where entity_id = other_stand;
  perform partner_tick(pass, 'tabA');
  assert exists (select 1 from quests where campaign_id = cid and from_entity = other_stand and status = 'approved'), 'holds above 70%';
  select count(*) into alerts_before from alerts;
  update entity_state set occupancy = (select capacity * 0.6 from entities where id = other_stand) where entity_id = other_stand;
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and from_entity = other_stand and status = 'approved'), 'pauses below 70%';
  assert (select count(*) from alerts) = alerts_before, 'a pause raises no alert';
  -- many partner launches do not push anything out of the snapshot
  for n in 1..40 loop
    insert into quests (from_entity, to_entity, campaign_id, title, body, window_min, cap, status, risk_tier, expires_at)
    values (hot, stand.id, cid, 'x', 'x', 5, 100000, 'approved', 'low', now() + interval '1 day');
  end loop;
  insert into quests (from_entity, to_entity, title, body, window_min, cap, status, risk_tier, expires_at, created_at)
  values (hot, pg_temp.eid('aryo-gaming'), 'crowd', 'x', 5, 100, 'approved', 'medium', now() + interval '1 hour', now() - interval '1 hour');
  assert exists (select 1 from jsonb_array_elements(public_snapshot(null) -> 'quests') q where q ->> 'title' = 'crowd'), 'crowd quest stays visible';
end $$;

-- ---- switches and arrivals (0012)
do $$
declare
  pass text := 'test-passcode'; hot text; stand entities; brief jsonb; cid uuid; r jsonb; o1 text; o2 text;
  a text := gen_random_uuid()::text; b text := gen_random_uuid()::text; c text := gen_random_uuid()::text;
begin
  perform ops_reset(pass);
  perform pg_temp.clean();
  select hot_bar_entity into hot from scenario where id = 1;
  select e.* into stand from entities e join entities z on z.id = e.id and z.kind = 'stand'
   where partner_walk_min(hot, e.id) <= 5
     and not exists (select 1 from partner_near_entities(e.id) n where entity_fill(n) >= 0.8)
   order by e.public_id limit 1;
  update entity_state set occupancy = (select capacity * 0.3 from entities where id = stand.id) where entity_id = stand.id;
  brief := jsonb_build_object('type', 'merch', 'partner_name', stand.name, 'stand_id', stand.id, 'interests', '[]'::jsonb,
    'language', 'any', 'reward', 'merch', 'cap', 50, 'copy', jsonb_build_object(
      'en', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', ''),
      'ro', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', '')));
  assert partner_submit(a, brief || '{"type":"raffle"}') ->> 'result' = 'rejected', 'type';
  cid := (partner_submit(a, brief) ->> 'campaign_id')::uuid;
  assert not partner_set_enabled(stand.id, cid, true), 'a pending campaign cannot be switched';
  perform ops_campaign_decide(pass, cid, 'approve');
  assert not partner_set_enabled('nobody', cid, false), 'only your own';
  perform pg_temp.fan(a); perform pg_temp.fan(b); perform pg_temp.fan(c);
  update entity_state set flag = 'bottleneck' where entity_id = hot;
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');
  update campaigns set cap = 1 where campaign_id = cid;
  -- no more cards wait unanswered than stock is left (0025), but accepting reserves nothing
  o1 := pg_temp.tap_at(a, hot) ->> 'offer_id';
  assert pg_temp.tap_at(c, hot) ->> 'result' = 'ok', 'one unit left and one card unanswered: no second card';
  assert quest_accept(o1, a) ->> 'result' = 'accepted';
  delete from taps where band_id = c::uuid;  -- c walked off: b is the only one left at the bar
  o2 := pg_temp.tap_at(b, hot) ->> 'offer_id';
  assert quest_accept(o2, b) ->> 'result' = 'accepted', 'accepting reserves nothing';
  assert pg_temp.tap_at(a, stand.id) ->> 'result' = 'quest_complete';
  r := pg_temp.tap_at(b, stand.id);
  assert r ->> 'result' = 'ok' and r ->> 'note' = 'ran_out', format('out of stock: %s', r);
  perform partner_tick(pass, 'tabA');
  assert (select status from campaigns where campaign_id = cid) = 'closed', 'stock gone ends it';

  update campaigns set status = 'live', cap = 50 where campaign_id = cid;
  perform partner_tick(pass, 'tabA');
  o1 := pg_temp.tap_at(c, hot) ->> 'offer_id';
  assert partner_set_enabled(stand.id, cid, false), 'switch off';
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'withdrawn at once';
  assert quest_accept(o1, c) ->> 'result' = 'closed';
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'stays off';
  assert partner_set_enabled(stand.id, cid, true);
  perform partner_tick(pass, 'tabA');
  assert exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'back on';
end $$;

-- ---- the demo set (0013)
do $$
declare
  pass text := 'test-passcode'; hot text; stand text; cid uuid; r jsonb; n int;
begin
  perform ops_reset(pass);
  select hot_bar_entity into hot from scenario where id = 1;
  assert (select count(*) from campaigns where demo and status = 'live') = 32, 'demo campaigns are on (14 brands; Scena, a stage, has none)';
  assert (select count(*) from profiles) = 200, 'demo fans';
  select campaign_id, stand_id into cid, stand from campaigns order by campaign_id limit 1;
  assert partner_set_enabled(stand, cid, false);
  perform ops_reset(pass);
  perform ops_reset(pass);
  assert (select status from campaigns where campaign_id = cid) = 'live' and (select count(*) from campaigns) = 32
     and (select count(*) from profiles) = 200, 'reset restores, without duplicates';

  r := partner_campaigns(stand) -> 0;
  assert (r ->> 'demo')::boolean and (r -> 'results' ->> 'offered')::int >= 50 and (r -> 'results' ->> 'completed')::int >= 50
     and jsonb_array_length(r -> 'trend') = 16, format('history shows at once: %s', r);
  assert jsonb_array_length(partner_patterns(stand, (r ->> 'campaign_id')::uuid) -> 0 -> 'past') = 8, 'last evening''s crowd';

  update entity_state set flag = 'bottleneck' where entity_id = hot;
  update demo_fans set entity_id = hot;
  update entity_state s set occupancy = (select capacity * 0.3 from entities z where z.id = s.entity_id)
   where entity_id in (select id from entities where kind = 'stand');
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');
  select count(*) into n from quest_offers where band_id in (select band_id from demo_fans);
  assert n between 1 and 5, format('a few simulated fans a tick: %s', n);
  for i in 1..10 loop perform partner_tick(pass, 'tabA'); end loop;
  assert exists (select 1 from quest_offers where state = 'accepted') and exists (select 1 from quest_offers where state = 'declined');
  assert not exists (select 1 from quest_offers o join demo_fans f using (band_id) join profiles p using (band_id) where p.age_band <> '18+'), 'adults only';
  update quest_offers set accepted_at = now() - interval '10 minutes', deadline_at = now() + interval '5 minutes' where state = 'accepted';
  perform partner_tick(pass, 'tabA');
  assert exists (select 1 from quest_offers where state = 'completed'), 'some arrive';
  assert exists (select 1 from quest_offers where state = 'accepted'), 'some never do';
  assert exists (select 1 from jsonb_array_elements(public_snapshot(null) -> 'quests') q where (q -> 'partner' ->> 'demo')::boolean), 'cards know they are demo';

  set local role anon;
  begin perform 1 from demo_fans; assert false, 'anon demo_fans'; exception when insufficient_privilege then null; end;
  begin perform restore_demo(); assert false, 'anon restore'; exception when insufficient_privilege then null; end;
  reset role;
end $$;

-- ---- review fixes (0015)
do $$
declare
  pass text := 'test-passcode'; hot text; stand entities; brief jsonb; cid uuid; qid uuid; n int; r jsonb;
  a text := gen_random_uuid()::text;
begin
  perform ops_reset(pass);
  perform pg_temp.clean();
  select hot_bar_entity into hot from scenario where id = 1;
  select e.* into stand from entities e join entities z on z.id = e.id and z.kind = 'stand'
   where partner_walk_min(hot, e.id) <= 5
     and not exists (select 1 from partner_near_entities(e.id) nz where entity_fill(nz) >= 0.8)
   order by e.public_id limit 1;
  update entity_state set occupancy = (select capacity * 0.3 from entities where id = stand.id) where entity_id = stand.id;
  brief := jsonb_build_object('type', 'sample', 'partner_name', stand.name, 'stand_id', stand.id, 'interests', '[]'::jsonb,
    'language', 'any', 'reward', 'sample', 'cap', 200, 'copy', jsonb_build_object(
      'en', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', ''),
      'ro', jsonb_build_object('title', 'T', 'body', 'B', 'disclaimer', '')));
  cid := (partner_submit(a, brief) ->> 'campaign_id')::uuid;
  perform ops_campaign_decide(pass, cid, 'approve');
  perform pg_temp.fan(a);
  update entity_state set flag = 'bottleneck' where entity_id = hot;
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');
  select quest_id into qid from quests where campaign_id = cid and from_entity = hot;
  for i in 1..10 loop
    update entity_state set flag = 'none' where entity_id = hot;
    perform partner_tick(pass, 'tabA');
    update entity_state set flag = 'bottleneck' where entity_id = hot;
    perform partner_tick(pass, 'tabA');
  end loop;
  select count(*) into n from quests where campaign_id = cid;
  assert n = 1 and (select status from quests where quest_id = qid) = 'approved', format('one record per campaign and place: %s', n);

  -- one launched quest per campaign is enough for a screen
  insert into quests (from_entity, to_entity, campaign_id, title, body, window_min, cap, status, risk_tier, expires_at)
  values (pg_temp.eid('ursus-remix'), stand.id, cid, 'T', 'B', 5, 1000, 'approved', 'low', now() + interval '1 day');
  select count(*) into n from jsonb_array_elements(public_snapshot(null) -> 'quests') q where q ->> 'campaign_id' = cid::text;
  assert n = 1, format('one per campaign in the snapshot: %s', n);

  -- arriving at a crowded stand completes: the fan is already there
  r := pg_temp.tap_at(a, hot);
  assert quest_accept(r ->> 'offer_id', a) ->> 'result' = 'accepted';
  r := public_snapshot(a);
  assert exists (select 1 from jsonb_array_elements(r -> 'quests') q join jsonb_array_elements(r -> 'offers') o
                   on o ->> 'quest_id' = q ->> 'quest_id'), 'the fan sees the quest they accepted';
  update entity_state set occupancy = (select capacity * 0.95 from entities where id = stand.id) where entity_id = stand.id;
  r := pg_temp.tap_at(a, stand.id);
  assert r ->> 'result' = 'quest_complete', format('full stand: %s', r);

  assert exists (select 1 from pg_indexes where tablename = 'quests' and indexdef ilike '%(campaign_id%'), 'index';
end $$;

rollback;
