-- One shared crowd picture: the host publishes it each tick, phones read it and add their own offers.
-- When it is older than 5 seconds (no host running) public_snapshot works it out live, as before.

create table live_cache (
  id       int primary key check (id = 1),
  body     jsonb not null,
  sig      text not null default '',
  built_at timestamptz not null default now()
);
alter table live_cache enable row level security;
revoke all on live_cache from anon, authenticated;

create function publish_snapshot(p_passcode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  insert into live_cache (id, body) values (1, snapshot_core(null))
  on conflict (id) do update set body = excluded.body, built_at = now();
end $$;

-- What snapshot_core adds for one band, on top of the shared body.
create function my_snapshot(p_band uuid, p_body jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'offers', (select coalesce(jsonb_agg(offer_json(o)), '[]') from quest_offers o
                where o.band_id = p_band and o.shown_at > now() - interval '30 minutes'),
    'bands', (select coalesce(jsonb_object_agg(b.band_id, jsonb_build_object(
                'band_id', b.band_id, 'hype_level', b.hype_level, 'last_interrupt_at', ms(b.last_interrupt_at))), '{}')
                from bands b where b.band_id = p_band),
    'quests', (select coalesce(jsonb_agg(x.q order by (x.q ->> 'created_at')::bigint), '[]') from (
        select jsonb_array_elements(p_body -> 'quests') as q
        union all
        select quest_json(k) from quests k
         where k.quest_id in (select o.quest_id from quest_offers o
                               where o.band_id = p_band and o.shown_at > now() - interval '30 minutes')
           and not (p_body -> 'quests') @> jsonb_build_array(jsonb_build_object('quest_id', k.quest_id))) x))
$$;

create or replace function public_snapshot(p_band_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_band uuid; v_body jsonb;
begin
  begin v_band := nullif(p_band_id, '')::uuid; exception when others then v_band := null; end;
  select body into v_body from live_cache where id = 1 and built_at > now() - interval '5 seconds';
  if v_body is null then return snapshot_core(v_band); end if;
  v_body := v_body || jsonb_build_object('server_now', ms(now()));
  if v_band is null then return v_body; end if;
  return v_body || my_snapshot(v_band, v_body);
end $$;

revoke execute on function publish_snapshot(text), my_snapshot(uuid, jsonb) from public, anon, authenticated;
grant execute on function publish_snapshot(text) to anon, authenticated;
