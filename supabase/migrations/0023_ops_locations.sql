-- Phone location for the control room: the positions phones shared in the last 2 minutes (0022).
-- Ops sees where phones are, never which band: no band id leaves the database.
create function ops_locations(p_passcode text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'lat', l.lat, 'lon', l.lon, 'accuracy_m', l.accuracy_m,
             'ts', (extract(epoch from l.at) * 1000)::bigint)
           order by l.at desc)
      from band_locations l
     where l.at > now() - interval '2 minutes'
  ), '[]'::jsonb);
end $$;

revoke execute on function ops_locations(text) from public, anon, authenticated;
grant execute on function ops_locations(text) to anon, authenticated;
