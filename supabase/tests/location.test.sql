-- SQL tests for phone location (0022 location_share, 0023 ops_locations). Everything is rolled back.
begin;

create function pg_temp.fan(p_band text, p_location boolean) returns void language sql as $$
  select profile_save(p_band, jsonb_build_object('age_band', '18+', 'interests', jsonb_build_array('gaming'), 'language', 'en',
    'switches', jsonb_build_object('personalised_quests', true, 'location', p_location, 'partner_offers', true)))
$$;
create function pg_temp.share(p_band text, p_lat double precision, p_at timestamptz default now()) returns jsonb language sql as $$
  select location_share(p_band, p_lat, 28.644, 5, to_char(p_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
$$;

do $$
declare
  pass text := 'test-passcode'; r jsonb;
  a text := gen_random_uuid()::text; b text := gen_random_uuid()::text; off text := gen_random_uuid()::text;
begin
  perform set_ops_passcode(pass);
  delete from band_locations where true;

  perform pg_temp.fan(a, true);
  perform pg_temp.fan(b, true);
  perform pg_temp.fan(off, false);
  assert pg_temp.share(a, 43.9647)->>'result' = 'ok', 'a linked phone with location on is kept';
  assert pg_temp.share(b, 43.9650)->>'result' = 'ok', 'a second phone';
  assert pg_temp.share(off, 43.9647)->>'reason' = 'no_consent', 'location off: not kept';
  assert pg_temp.share(gen_random_uuid()::text, 43.9647)->>'reason' = 'no_profile', 'no profile: not kept';

  -- ops sees the positions, never the band ids
  r := ops_locations(pass);
  assert jsonb_array_length(r) = 2, format('two phones, got %s', r);
  assert not (r->0 ? 'band_id'), 'no band id in the ops view';
  assert (select bool_and((x->>'lat')::float8 between 43.96 and 43.97 and x ? 'lon' and x ? 'accuracy_m' and x ? 'ts')
          from jsonb_array_elements(r) x), format('lat, lon, accuracy, ts: %s', r);

  -- a stale reading (older than 2 minutes) is not shown
  update band_locations set at = now() - interval '3 minutes' where band_id = b::uuid;
  assert jsonb_array_length(ops_locations(pass)) = 1, 'stale phone hidden';

  -- switching location off forgets the position
  perform pg_temp.fan(a, false);
  assert jsonb_array_length(ops_locations(pass)) = 0, 'switched off: gone';

  -- only ops can read it
  begin perform ops_locations('wrong'); assert false, 'wrong passcode'; exception when others then
    assert sqlerrm <> 'wrong passcode', 'wrong passcode must raise';
  end;
end $$;

-- the browser can call it (with the passcode), but cannot read the table
set local role anon;
do $$
begin
  begin perform 1 from band_locations; assert false, 'anon band_locations'; exception when insufficient_privilege then null; end;
  perform ops_locations('test-passcode');
end $$;
reset role;

rollback;
