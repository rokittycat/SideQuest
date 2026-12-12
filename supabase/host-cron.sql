-- Starts the sim host (api/host.js) while the simulation runs. Run once in the Supabase SQL editor, after
-- the migrations. Not a migration: the test database has no pg_cron.
--
-- First store the address and the secret (the same value as HOST_SECRET on Vercel):
--   select vault.create_secret('https://YOUR-APP.vercel.app/api/host', 'host_url');
--   select vault.create_secret('a-long-random-string', 'host_secret');
--
-- Turn it off with: select cron.unschedule('questline-host');
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- A call every 5 seconds while running; a call that finds a live host returns at once.
select cron.schedule('questline-host', '5 seconds', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'host_url'),
    headers := jsonb_build_object('x-host-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'host_secret')),
    timeout_milliseconds := 290000)
  from sim_state s, game_config c
  where s.id = 1 and c.id = 1 and (s.running or c.crowd_source = 'fans')
$$);
