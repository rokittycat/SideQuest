-- Location share from the app: the fan's latest position, tied to the wristband's profile.
-- One row per band, no history. Only kept while the profile's location switch is on.

create table band_locations (
  band_id    uuid primary key references profiles (band_id) on delete cascade,
  lat        double precision not null check (lat between -90 and 90),
  lon        double precision not null check (lon between -180 and 180),
  accuracy_m real not null check (accuracy_m >= 0),
  at         timestamptz not null          -- when the phone read it
);
alter table band_locations enable row level security;
revoke all on band_locations from anon, authenticated;

create function location_share(p_band_id text, p_lat double precision, p_lon double precision, p_accuracy_m real, p_ts text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_band uuid; v_ts timestamptz; v_on boolean; cfg game_config;
begin
  begin
    v_band := p_band_id::uuid;
    v_ts := p_ts::timestamptz;
  exception when others then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end;
  if v_band is null or v_ts is null
     or not coalesce(p_lat between -90 and 90 and p_lon between -180 and 180 and p_accuracy_m >= 0, false) then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end if;
  -- the switch is already off for under-16s (profile_save); locked so it cannot change under us
  select location into v_on from profiles where band_id = v_band for share;
  if not found then return jsonb_build_object('result', 'rejected', 'reason', 'no_profile'); end if;
  if not v_on then return jsonb_build_object('result', 'rejected', 'reason', 'no_consent'); end if;
  select * into cfg from game_config where id = 1;
  if abs(extract(epoch from now() - v_ts)) > cfg.skew_s then
    return jsonb_build_object('result', 'rejected', 'reason', 'clock_skew');
  end if;
  -- an older reading arriving late never replaces a newer one
  insert into band_locations as l (band_id, lat, lon, accuracy_m, at)
  values (v_band, p_lat, p_lon, p_accuracy_m, v_ts)
  on conflict (band_id) do update set lat = excluded.lat, lon = excluded.lon,
    accuracy_m = excluded.accuracy_m, at = excluded.at
    where excluded.at >= l.at;
  return jsonb_build_object('result', 'ok');
end $$;

-- switching location off forgets the position
create function forget_location() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from band_locations where band_id = new.band_id;
  return new;
end $$;
create trigger profiles_location_off after update on profiles
  for each row when (not new.location) execute function forget_location();

revoke execute on function location_share(text, double precision, double precision, real, text), forget_location()
  from public, anon, authenticated;
grant execute on function location_share(text, double precision, double precision, real, text) to anon, authenticated;
