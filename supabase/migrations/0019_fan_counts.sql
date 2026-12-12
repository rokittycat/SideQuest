-- Real fan taps count towards occupancy: one fan stands for 10 people for 10 festival minutes.

alter table game_config
  add column people_per_fan real not null default 10,
  add column fan_window_min real not null default 10,          -- festival minutes
  add column crowd_source text not null default 'sim' check (crowd_source in ('sim', 'fans'));  -- 'fans': a real event

-- Fans per place: each band counts once, at its latest accepted tap inside the window.
create function fan_counts(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg game_config; v_window_s double precision;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  -- the simulation runs 30 festival minutes per real minute at 1x (0.5 per second); a real event runs in real time
  select cfg.fan_window_min / (case when cfg.crowd_source = 'fans' then 1.0 / 60 else 0.5 * speed end)
    into v_window_s from sim_state where id = 1;

  return jsonb_build_object(
    'source', cfg.crowd_source,
    'people_per_fan', cfg.people_per_fan,
    'counts', (select coalesce(jsonb_object_agg(c.entity_id, c.fans), '{}') from (
        select latest.entity_id, count(*) as fans from (
          select distinct on (band_id) band_id, entity_id from taps
           where source <> 'sim' and outcome <> 'rejected'
             and received_at > now() - make_interval(secs => v_window_s)
           order by band_id, received_at desc) latest
         group by latest.entity_id) c));
end $$;

revoke execute on function fan_counts(text) from public, anon, authenticated;
grant execute on function fan_counts(text) to anon, authenticated;
