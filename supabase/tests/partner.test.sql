-- SQL tests for profiles and partner campaigns (supabase/migrations/0005_partner.sql).
-- Run against a database that has the migrations + seed applied; everything is rolled back.
begin;

do $$
declare
  pass text := 'test-passcode';
  bandA text := gen_random_uuid()::text; bandB text := gen_random_uuid()::text;
  partner text := gen_random_uuid()::text; other text := gen_random_uuid()::text;
  input jsonb; brief jsonb; r jsonb; cid uuid; cid2 uuid; oid text; n int;
  now_iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
  perform set_ops_passcode(pass);
  perform ops_reset(pass);
  input := jsonb_build_object('age_band', '18+', 'interests', jsonb_build_array('gaming'), 'language', 'en',
    'switches', jsonb_build_object('personalised_quests', true, 'location', true, 'partner_offers', true));
  brief := jsonb_build_object('partner_name', 'Aryo', 'activation_zone', 'aryo-gaming', 'objective', 'footfall',
    'interests', '[]'::jsonb, 'language', 'any', 'duration_min', 10, 'reward', 'none', 'alert_cap', 200,
    'copy', jsonb_build_object('en', jsonb_build_object('title', 'Play now', 'body', 'Two free rounds.'),
                               'ro', jsonb_build_object('title', 'Joacă', 'body', 'Două runde gratis.')));

  -- ---- profile: age rules are enforced by the database
  r := profile_save(bandA, input);
  assert (r -> 'switches' ->> 'partner_offers')::boolean, '18+ can opt in';
  r := profile_save(bandB, input || '{"age_band":"16-17"}');
  assert not (r -> 'switches' ->> 'partner_offers')::boolean, '16-17 cannot hold partner_offers';
  r := profile_get(bandA);
  assert jsonb_array_length(r -> 'log') = 3, 'every switch change is logged';
  begin
    perform profile_save(bandA, input || '{"age_band":"12"}');
    assert false, 'invalid age band must raise';
  exception when sqlstate '22023' then null;
  end;

  -- ---- briefs
  assert partner_submit(partner, brief || '{"alert_cap":10000}') ->> 'result' = 'rejected', 'cap limit';
  assert partner_submit(partner, brief || '{"activation_zone":"center-stage"}') ->> 'result' = 'rejected', 'not an activation';
  assert partner_submit(partner, brief || '{"interests":"gaming","duration_min":"soon"}') ->> 'result' = 'rejected', 'malformed';
  assert partner_submit(partner, brief || jsonb_build_object('copy', jsonb_build_object(
           'en', jsonb_build_object('title', '   ', 'body', 'x'), 'ro', jsonb_build_object('title', 'x', 'body', 'x')))) ->> 'result' = 'rejected', 'blank title';
  assert partner_campaigns(partner) = '[]'::jsonb, 'invalid briefs are not stored';
  r := partner_submit(other, jsonb_set(brief, '{copy,ro,title}', '"ȘAMPANIE"'));
  assert r ->> 'reason' = 'alcohol', 'alcohol is blocked';
  r := partner_submit(other, jsonb_set(brief, '{copy,ro,title}', '"Vino la joc"'));
  assert r ->> 'result' = 'pending', 'Vino is not alcohol';

  -- ---- estimate is rate limited
  r := partner_estimate(partner, brief);
  assert (r ->> 'near')::int >= 50 and r ->> 'capacity' = 'green', 'estimate';
  assert partner_estimate(partner, brief) = '"too_soon"'::jsonb, 'second estimate within 10 s';

  -- ---- delivery
  perform tap(gen_random_uuid()::text, bandA, 'aryo-gaming', 'totem', now_iso, 'audience');
  perform tap(gen_random_uuid()::text, bandB, 'aryo-gaming', 'totem', now_iso, 'audience');
  cid := (partner_submit(partner, brief) ->> 'campaign_id')::uuid;
  assert ops_campaign_decide(pass, cid, 'approve') ->> 'result' = 'ok', 'approve';
  assert ops_campaign_decide(pass, cid, 'approve') ->> 'result' = 'refused', 'no second approval';
  begin
    perform ops_campaign_decide('wrong', cid, 'end');
    assert false, 'wrong passcode';
  exception when sqlstate '28000' then null;
  end;
  assert ops_claim_host(pass, 'tabA', true);
  perform partner_tick(pass, 'tabB');
  assert (select count(*) from partner_alerts) = 0, 'only the sim host delivers';
  perform partner_tick(pass, 'tabA');
  perform partner_tick(pass, 'tabA');
  assert (select count(*) from partner_alerts) = 1, 'one offer, for the opted-in adult only';
  r := profile_get(bandA);
  oid := r -> 'offer' ->> 'offer_id';
  assert r -> 'offer' ->> 'partner_name' = 'Aryo', 'offer reaches the phone';
  assert profile_get(bandB) -> 'offer' = 'null'::jsonb, 'no offer for a minor';
  assert (ops_campaigns(pass) -> 0 -> 'sim' ->> 'sent')::int = 20, 'simulated recipients, 10 a tick';

  -- ---- consent off withdraws the card
  perform profile_save(bandA, jsonb_set(input, '{switches,partner_offers}', 'false'));
  assert profile_get(bandA) -> 'offer' = 'null'::jsonb, 'card hidden';
  assert not partner_offer_answer(oid, bandA, true), 'cannot answer after opting out';
  perform profile_save(bandA, input);
  assert partner_offer_answer(oid, bandA, true), 'can answer while allowed';
  assert not partner_offer_answer(oid, bandA, true), 'counted once';

  -- ---- review fixes (0006)
  foreach r in array array[
      jsonb_set(brief, '{copy,en,title}', '["Be","re rece"]'),
      jsonb_set(brief, '{copy,ro,body}', '{"a":1}'),
      brief || '{"partner_name":12345}'] loop
    assert partner_submit(other, r) ->> 'result' = 'rejected', format('text fields must be strings: %s', r);
  end loop;
  -- S + combining comma, and an accented i: the mock blocks both
  assert partner_has_alcohol(jsonb_set(brief, '{copy,ro,title}', to_jsonb(U&'S\0326AMPANIE gratis'::text))), 'decomposed S-comma';
  assert partner_has_alcohol(jsonb_set(brief, '{copy,ro,title}', to_jsonb(U&'V\00EDn fiert'::text))), 'accented vin';
  assert not partner_has_alcohol(jsonb_set(brief, '{copy,ro,title}', '"Vino la joc"')), 'Vino is not alcohol';
  assert not (partner_campaigns(partner) -> 0) ? 'sim', 'partners do not see exact simulated counts';
  assert (ops_campaigns(pass) -> 0) ? 'sim', 'ops still does';
  for n in 1..6 loop perform partner_tick(pass, 'tabA'); end loop;
  declare seen text[] := '{}';
  begin
    for n in 1..20 loop
      update partner_secret set salt = 'secret-' || n;
      seen := seen || coalesce(partner_campaigns(partner) -> 0 -> 'impact' ->> 'sent', 'hidden');
    end loop;
    assert (select count(distinct v) from unnest(seen) v) > 1, 'noise depends on the server secret';
  end;

  -- ---- density blocks approval
  cid2 := (partner_submit(partner, brief) ->> 'campaign_id')::uuid;
  update zone_state set occupancy = (select capacity from zones where zone_id = 'aryo-gaming') where zone_id = 'aryo-gaming';
  r := ops_campaign_decide(pass, cid2, 'approve');
  assert r ->> 'result' = 'blocked' and r ->> 'reason' = 'density', 'full activation';

  -- ---- delete and reset
  perform profile_delete(bandA);
  assert profile_get(bandA) -> 'profile' = 'null'::jsonb and profile_get(bandA) -> 'log' = '[]'::jsonb, 'deleted';
  perform ops_reset(pass);
  select (select count(*) from profiles) + (select count(*) from consent_log) + (select count(*) from campaigns)
       + (select count(*) from partner_alerts) into n;
  assert n = 0, 'reset wipes partner data';

  -- ---- the browser cannot read the tables
  set local role anon;
  begin
    perform 1 from profiles;
    assert false, 'anon must not read profiles';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from partner_alerts;
    assert false, 'anon must not read partner_alerts';
  exception when insufficient_privilege then null;
  end;
  perform profile_get(bandA);
  reset role;
end $$;

rollback;
