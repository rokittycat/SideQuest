-- SQL tests for profiles and partner quests (0005 to 0008). Everything is rolled back.
begin;

create function pg_temp.fan(p_band text, p_age text default '18+', p_interest text default 'gaming', p_on boolean default true)
returns void language sql as $$
  select profile_save(p_band, jsonb_build_object('age_band', p_age, 'interests', jsonb_build_array(p_interest), 'language', 'en',
    'switches', jsonb_build_object('personalised_quests', false, 'location', false, 'partner_offers', p_on)))
$$;
create function pg_temp.tap_at(p_band text, p_zone text) returns jsonb language sql as $$
  select tap(gen_random_uuid()::text, p_band, p_zone, 'totem', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'audience')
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
  select hot_bar_zone, quiet_zone into hot, quiet from scenario where id = 1;
  -- a stand that is not a game zone, a short walk from the hot bar, with room around it
  select e.* into stand from entities e
   where not exists (select 1 from zones z where z.zone_id = e.public_id)
     and partner_walk_min(hot, e.public_id) <= 5
     and not exists (select 1 from partner_near_zones(e.public_id) z where zone_fill(z) >= 0.8)
   order by e.public_id limit 1;
  assert stand.public_id is not null, 'found a stand to test with';

  brief := jsonb_build_object('partner_name', stand.name, 'stand_id', stand.public_id, 'interests', '["gaming"]'::jsonb,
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
  assert (select kind from zones where zone_id = stand.public_id) = 'stand', 'tap point created';

  perform pg_temp.fan(a); perform pg_temp.fan(minor, '16-17'); perform pg_temp.fan(rock, '18+', 'rock');
  perform pg_temp.fan(early); perform pg_temp.fan(quitter); perform pg_temp.fan(late);
  assert pg_temp.tap_at(early, hot) ->> 'result' = 'ok', 'nothing before launch';

  -- ---- launch
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid), 'no launch without a bottleneck';
  update zone_state set flag = 'bottleneck' where zone_id = hot;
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
    'from_zone', hot, 'to_zone', quiet, 'reward_lei', 10, 'title', 'Crowd', 'body', 'b', 'cap', 600, 'alert', 'x'))));
  assert exists (select 1 from quests where campaign_id is null and status = 'proposed'), 'crowd quest proposed';

  -- ---- accept and complete at the stand
  assert quest_accept(oid, a) ->> 'result' = 'accepted', 'accept';
  r := pg_temp.tap_at(a, stand.public_id);
  assert r ->> 'result' = 'quest_complete', format('complete at the stand: %s', r);

  -- ---- opting out
  r := pg_temp.tap_at(quitter, hot);
  perform pg_temp.fan(quitter, '18+', 'gaming', false);
  assert partner_pop(quitter) is null, 'no pop-up after opting out';
  assert quest_accept(r ->> 'offer_id', quitter) ->> 'result' = 'closed', 'cannot accept after opting out';

  -- ---- pause and relaunch
  r := pg_temp.tap_at(late, hot);
  assert r ->> 'result' = 'quest';
  update zone_state set flag = 'none' where zone_id = hot;
  perform partner_tick(pass, 'tabA');
  assert not exists (select 1 from quests where campaign_id = cid and status = 'approved'), 'paused';
  assert quest_accept(r ->> 'offer_id', late) ->> 'result' = 'closed', 'a paused quest cannot be accepted';
  update zone_state set flag = 'bottleneck' where zone_id = hot;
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
  r := partner_campaigns(partner) -> 0;
  assert r -> 'results' ? 'offered' and r -> 'results' -> 'offered' = 'null'::jsonb, format('small counts hidden: %s', r);
  assert jsonb_array_length(ops_campaigns(pass)) >= 1;
  r := partner_patterns(partner, cid);
  assert jsonb_array_length(r) >= 1 and jsonb_array_length(r -> 0 -> 'history') >= 1, format('patterns: %s', r);
  assert partner_patterns(other, cid) = '[]'::jsonb, 'another partner sees nothing';
  r := partner_estimate(partner, brief);
  assert r ? 'near' and r ->> 'capacity' is not null, 'estimate';
  assert partner_estimate(partner, brief) = '"too_soon"'::jsonb;

  perform ops_campaign_decide(pass, cid, 'end');
  assert (select status from campaigns where campaign_id = cid) = 'closed';

  -- ---- reset removes stands and keeps the game zones
  perform ops_reset(pass);
  assert (select count(*) from zones) = 11 and not exists (select 1 from campaigns) and not exists (select 1 from zone_history);

  set local role anon;
  begin perform 1 from campaigns; assert false, 'anon campaigns'; exception when insufficient_privilege then null; end;
  begin perform 1 from zone_history; assert false, 'anon history'; exception when insufficient_privilege then null; end;
  perform partner_pop(a);
  reset role;
end $$;

rollback;
