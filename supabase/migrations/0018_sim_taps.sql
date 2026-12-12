-- The simulation runs from /admin and only sends taps; /ops works the crowd numbers out from them.
-- One row per place per batch: `taps` simulated taps arrived there.

create table sim_taps (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  entity_id text not null,
  taps int not null check (taps >= 0)
);
create index sim_taps_latest on sim_taps (entity_id, id desc);
alter table sim_taps enable row level security;
revoke all on sim_taps from anon, authenticated;

-- which admin tab is sending: a second one is refused for 5 seconds after the last batch
alter table sim_state add column feeder_tab text, add column feeder_at timestamptz;

create function sim_feed(p_passcode text, p_tab_id text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v sim_state; x record;
begin
  perform ops_check(p_passcode);
  select * into v from sim_state where id = 1 for update;
  if v.feeder_tab <> p_tab_id and v.feeder_at > now() - interval '5 seconds' then
    return jsonb_build_object('ok', false, 'reason', 'other_feeder');
  end if;
  update sim_state set feeder_tab = p_tab_id, feeder_at = now() where id = 1;
  if not v.running or not p_payload ? 'taps' then
    return jsonb_build_object('ok', true);
  end if;

  update sim_state set clock = (p_payload ->> 'clock')::real where id = 1;

  insert into sim_taps (entity_id, taps) select t.key, t.value::int from jsonb_each_text(p_payload -> 'taps') t;
  delete from sim_taps where at < now() - interval '2 minutes';

  -- simulated fans following a quest
  for x in select * from jsonb_to_recordset(p_payload -> 'quest_progress')
      as t(quest_id uuid, sim_accepts_delta int, sim_completed_delta int) loop
    update quests set
      sim_accepts = least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)),
      sim_completed = least(sim_completed + x.sim_completed_delta,
                            least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)))
     where quest_id = x.quest_id and status = 'approved';
  end loop;

  return jsonb_build_object('ok', true);
end $$;

-- the latest batch for each place
create function sim_counts(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_object_agg(k.entity_id, k.taps), '{}')
            from (select distinct on (entity_id) entity_id, taps from sim_taps order by entity_id, id desc) k);
end $$;

revoke execute on function sim_feed(text, text, jsonb), sim_counts(text) from public, anon, authenticated;
grant execute on function sim_feed(text, text, jsonb), sim_counts(text) to anon, authenticated;

-- The simulation is stopped until START is pressed on /admin.
update sim_state set running = false where id = 1;

-- a reset also empties the simulated taps
CREATE OR REPLACE FUNCTION public.reset_live_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s scenario;
begin
  select * into s from scenario where id = 1;
  delete from entity_history where true;
  delete from campaigns where true;
  delete from partner_estimates where true;
  delete from consent_log where true;
  delete from profiles where true;
  delete from quest_offers where true;
  delete from quests where true;
  delete from alerts where true;
  delete from taps where true;
  delete from sim_taps where true;
  delete from bands where true;
  delete from sim_history where true;
  update entity_state zs set
    occupancy = round(z.capacity * case when z.id = s.headliner_entity then 0.92
                                        when z.id = s.quiet_entity then 0.22 else coalesce(z.idle_fill, 0.45) end),
    wait_min = case when z.kind = 'bar' then 4 else 1 end,
    forecast_wait_10 = case when z.kind = 'bar' then 5 else 1 end,
    queue_len = case when z.kind = 'bar' then round(4 * coalesce(z.service_rate, 0)) else 0 end,
    flag = 'none', confidence = 0, audience_taps = 0, updated_at = now()
   from entities z where z.id = zs.entity_id;
  update sim_state set clock = s.start_clock, speed = 1, running = true, emergency = null,
         people_moved = 0, queue_min_saved = 0, epoch = epoch + 1 where id = 1;
  perform restore_demo();
end $function$
;

-- the made-up offers are only for a database no /admin tab has ever fed
CREATE OR REPLACE FUNCTION public.demo_fans_step()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f demo_fans; offer jsonb; o record; n int := 0; v_roll int;
begin
  if (select emergency from sim_state where id = 1) is not null then return; end if;
  -- with /admin in use, its fans tap for real and nothing is made up here
  if (select feeder_at from sim_state where id = 1) is not null then return; end if;

  for f in select d.* from demo_fans d join profiles p using (band_id)
            where p.partner_offers and exists (select 1 from quests q where q.campaign_id is not null
                                                 and q.status = 'approved' and q.from_entity = d.entity_id)
            order by md5(d.band_id::text) loop
    exit when n >= 5;
    insert into bands (band_id, source) values (f.band_id, 'sim') on conflict do nothing;
    offer := partner_offer(f.band_id, array[f.entity_id]);
    continue when offer is null;
    n := n + 1;
    v_roll := abs(hashtext(f.band_id::text || (offer #>> '{quest,campaign_id}'))::bigint) % 10;
    if v_roll < 6 then
      update quest_offers x set state = 'accepted', accepted_at = now(), deadline_at = now() + make_interval(mins => q.window_min)
        from quests q where q.quest_id = x.quest_id and x.offer_id = (offer ->> 'offer_id')::uuid;
      update quests set accepts = accepts + 1 where quest_id = (offer #>> '{quest,quest_id}')::uuid;
    else
      update quest_offers set state = 'declined' where offer_id = (offer ->> 'offer_id')::uuid;
      update quests set declined = declined + 1 where quest_id = (offer #>> '{quest,quest_id}')::uuid;
    end if;
  end loop;

  for o in select x.offer_id, q.quest_id, q.campaign_id
             from quest_offers x join quests q using (quest_id) join demo_fans d on d.band_id = x.band_id
            where x.state = 'accepted' and q.campaign_id is not null
              and x.accepted_at <= now() - make_interval(secs => partner_walk_min(q.from_entity, q.to_entity) * 10)
              and abs(hashtext('arrive' || x.band_id::text || q.campaign_id::text)::bigint) % 10 < 7 loop
    if exists (select 1 from campaigns k where k.campaign_id = o.campaign_id and k.status = 'live'
                and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
      update quest_offers set state = 'completed', completed_at = now() where offer_id = o.offer_id;
      update quests set completed = completed + 1 where quest_id = o.quest_id;
    else
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
    end if;
  end loop;
end $function$
;

-- as before, plus the impact on its own
CREATE OR REPLACE FUNCTION public.sim_write_state(p_passcode text, p_tab_id text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h sim_host; cfg game_config; x record; v_qid uuid; v_tier text;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then
    return jsonb_build_object('ok', false, 'reason', 'not_host');
  end if;
  update sim_host set heartbeat = now() where id = 1;
  update sim_state set host_heartbeat = now() where id = 1;

  if p_payload ? 'clock' then
    update sim_state set clock = (p_payload ->> 'clock')::real,
           people_moved = coalesce((p_payload #>> '{impact,people_moved}')::real, people_moved),
           queue_min_saved = coalesce((p_payload #>> '{impact,queue_min_saved}')::real, queue_min_saved)
     where id = 1;
  end if;

  -- /ops distils the impact from the taps and does not own the clock
  if p_payload ? 'impact' then
    update sim_state set people_moved = (p_payload #>> '{impact,people_moved}')::real,
           queue_min_saved = (p_payload #>> '{impact,queue_min_saved}')::real
     where id = 1;
  end if;

  for x in select * from jsonb_to_recordset(p_payload -> 'entities')
      as t(entity_id text, occupancy int, queue_len int, wait_min real, forecast_wait_10 real, flag text, confidence real) loop
    update entity_state set occupancy = x.occupancy, queue_len = x.queue_len, wait_min = x.wait_min,
           forecast_wait_10 = x.forecast_wait_10, flag = coalesce(x.flag, 'none'),
           confidence = coalesce(x.confidence, 0), updated_at = now()
     where entity_id = x.entity_id;
  end loop;

  if jsonb_typeof(p_payload -> 'history') = 'object' then
    insert into sim_history (clock, actual, forecast_no_quest)
    values ((p_payload #>> '{history,clock}')::real, (p_payload #>> '{history,actual}')::real,
            (p_payload #>> '{history,forecast_no_quest}')::real);
    delete from sim_history where id < (select max(id) - 300 from sim_history);
  end if;

  for x in select * from jsonb_to_recordset(p_payload -> 'quest_progress')
      as t(quest_id uuid, sim_accepts_delta int, sim_completed_delta int) loop
    update quests set
      sim_accepts = least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)),
      sim_completed = least(sim_completed + x.sim_completed_delta,
                            least(sim_accepts + x.sim_accepts_delta, greatest(cap - accepts, sim_accepts)))
     where quest_id = x.quest_id and status = 'approved';
  end loop;

  -- lifecycle first so proposals see which quests are really still open
  perform run_quest_lifecycle();

  for x in select * from jsonb_to_recordset(p_payload -> 'proposals')
      as t(from_entity text, to_entity text, title text, body text, copy jsonb,
           risk_tier text, window_min int, cap int, alert text) loop
    -- the server re-checks everything: allowed entities, density below the cap, no open or recent quest
    if (select quest_allowed from entities where id = x.from_entity)
       and (select quest_allowed from entities where id = x.to_entity)
       and entity_fill(x.to_entity) < cfg.density_cap
       and not exists (select 1 from quests where campaign_id is null and from_entity = x.from_entity
                        and (status in ('proposed', 'approved') or created_at > now() - interval '60 seconds')) then
      v_tier := coalesce(x.risk_tier, 'medium');
      -- low risk auto-approves, medium waits for one click and expires after 2 minutes
      insert into quests (from_entity, to_entity, title, body, copy, window_min, cap, status, risk_tier, expires_at)
      values (x.from_entity, x.to_entity, x.title, x.body, coalesce(x.copy, '{}'), 
              coalesce(x.window_min, 5), x.cap,
              case when v_tier = 'low' then 'approved' else 'proposed' end, v_tier,
              now() + make_interval(secs => case when v_tier = 'low' then cfg.quest_duration_s else cfg.approval_s end))
      returning quest_id into v_qid;
      perform add_alert('warn', x.alert, v_qid);
    end if;
  end loop;

  for x in select * from jsonb_to_recordset(p_payload -> 'alerts') as t(level text, text text) loop
    if not exists (select 1 from alerts where text = x.text and ts > now() - interval '60 seconds') then
      perform add_alert(coalesce(x.level, 'info'), x.text);
    end if;
  end loop;

  return jsonb_build_object('ok', true);
end $function$
;

-- completed quests, i.e. the fans whose tap arrived, by where they left and where they went
create function sim_moves(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_agg(m), '[]') from (
            select q.from_entity, q.to_entity, count(*)::int as completed
              from quest_offers o join quests q using (quest_id)
             where o.state = 'completed' group by q.from_entity, q.to_entity) m);
end $$;

revoke execute on function sim_moves(text) from public, anon, authenticated;
grant execute on function sim_moves(text) to anon, authenticated;
