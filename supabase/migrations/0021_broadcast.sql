-- /ops and /led re-read on a Broadcast ping, sent when the published picture changes. The message is empty:
-- anyone with the public key can send on a public channel, so it must never carry data.

create or replace function publish_snapshot(p_passcode text) returns void
language plpgsql security definer set search_path = public as $$
declare v_body jsonb; v_sig text; v_old text;
begin
  perform ops_check(p_passcode);
  v_body := snapshot_core(null);
  v_sig := md5((v_body - 'server_now')::text);
  select sig into v_old from live_cache where id = 1;
  insert into live_cache (id, body, sig) values (1, v_body, v_sig)
  on conflict (id) do update set body = excluded.body, sig = excluded.sig, built_at = now();
  -- realtime.send exists on Supabase only, not in the test database
  if v_sig is distinct from v_old and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send('{}'::jsonb, 'changed', 'questline-live', false);
  end if;
end $$;
