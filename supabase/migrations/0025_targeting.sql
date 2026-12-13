-- Per-person targeting (docs/targeting.md). The engine, or a campaign's stock, decides how many fans a quest
-- may reach; these functions decide which. Same rules as src/lib/targeting.ts and src/mock/targeting.ts.
--   Near the source: a tap at its reader in the last 5 minutes, or a consented phone within 40 m (last 2 minutes).
--   Hard rules: once per destination per night, the 3 minute cooldown, 18+ and opted in for partner items, alcohol never to
--   under-18s or unknown ages, the campaign's language and audience (a fan with no interests is into anything).
--   Soft score: interest fit, just joined the queue, a short walk, fewest offers tonight; each point has a reason.
--   Holdout: about 10% of eligible fans per partner campaign quest, at random (seeded), logged at decision time.
--   Crowd quests ops approved are never held out (they move people for queue and safety reasons; the engine's
--   no-quest forecast is their baseline), nor is a real fan's first quest since linking (a welcome quest).
--   Sponsors: brand, category and alcohol per place; no quest goes from a sponsor to its competitor.

-- ---------------------------------------------------------------- tables

-- keyed by the readable slug: the seed loads the entities after the migrations
create table sponsors (
  public_id text primary key,
  brand     text not null,
  category  text not null,
  alcohol   boolean not null default false
);
alter table sponsors enable row level security;
revoke all on sponsors from anon, authenticated;

-- set by hand from the NIBIRU brand descriptions; the same table as src/lib/sponsors.ts
insert into sponsors (public_id, brand, category, alcohol) values
    ('ursus-beer-station', 'Ursus', 'beer', true), ('ursus-remix', 'Ursus', 'beer', true),
    ('ursus-cooler', 'Ursus', 'beer', true),
    ('beer-garden', 'Ursus', 'beer', true),   -- the site map names it Ursus Beer Garden Bar
    ('nuba-2', 'Altos', 'spirits', true),
    ('aryo-gaming', 'Aryo', 'gaming', false), ('hype-play', 'Hype Play', 'play', false),
    ('energy-games-roller-rink', 'Energy Games', 'skating', false),
    ('treevi-bao-house', 'Treevi/Bao House', 'food', false), ('burgr-factory', 'Burgr Factory', 'food', false),
    ('cartofisserie-2', 'Cartofisserie', 'food', false), ('lidl-2', 'LIDL', 'groceries', false),
    ('girl-code', 'Girl Code', 'fashion', false), ('noriel', 'Noriel', 'toys', false),
    ('enterprise', 'Enterprise', 'rides', false), ('scena-2', 'Scena', 'music', false),
    ('hama', 'Hama', 'gadgets', false), ('padel-court-2', 'Padel Court', 'padel', false),
    ('sound-waves', 'Soundwaves Tattoo', 'tattoo', false), ('kaf', 'KAF', 'coffee', false),
    ('buzz-over', 'Buzz Over', 'wellness', false), ('bt', 'BT', 'banking', false)
on conflict (public_id) do nothing;

create function sponsor_of(p_entity text) returns sponsors
language sql stable set search_path = public as $$
  select s.* from sponsors s join entities e on e.public_id = s.public_id where e.id = p_entity
$$;

-- every decision, logged when it is made: offered or held out
create table target_decisions (
  quest_id    uuid not null references quests (quest_id) on delete cascade,
  band_id     uuid not null,
  at          timestamptz not null default now(),
  grp         text not null check (grp in ('offered', 'holdout')),
  would_offer boolean,                 -- holdout: would have ranked inside the slots
  reasons     text[] not null default '{}',
  score       real not null default 0,
  arrived_at  timestamptz,             -- tapped the destination inside the quest's window
  primary key (quest_id, band_id)
);
create index target_decisions_band_idx on target_decisions (band_id);
alter table target_decisions enable row level security;
revoke all on target_decisions from anon, authenticated;

-- the latest decision per quest: how many were eligible, ranked below the slots, excluded and why
create table target_last (
  quest_id   uuid primary key references quests (quest_id) on delete cascade,
  at         timestamptz not null,
  eligible   int not null,
  ranked_out int not null,
  excluded   jsonb not null default '{}'
);
alter table target_last enable row level security;
revoke all on target_last from anon, authenticated;

alter table quest_offers add column reasons text[];
alter table game_config add column holdout_share real not null default 0.1 check (holdout_share between 0 and 1);

-- ---------------------------------------------------------------- small helpers

create function sponsor_competes(p_from text, p_to text) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select a.category = b.category and a.brand <> b.brand
                     from sponsor_of(p_from) a, sponsor_of(p_to) b), false)
$$;

create function sponsor_alcohol(p_entity text) returns boolean
language sql stable set search_path = public as $$
  select coalesce((sponsor_of(p_entity)).alcohol, false)
$$;

-- a number in [0, 1) that is the same for the same text: random per quest and band, and reproducible
create function target_unit(p text) returns double precision
language sql immutable as $$
  select ('x' || substr(md5(p), 1, 8))::bit(32)::bigint / 4294967296.0
$$;

-- a fan who chose no interests is into anything (the fan app labels it "Anything")
create or replace function partner_eligible(p profiles, p_interests text[], p_language text) returns boolean
language sql immutable as $$
  select coalesce(p.age_band = '18+' and p.partner_offers
     and (cardinality(p_interests) = 0 or cardinality(p.interests) = 0 or p.interests && p_interests)
     and (p_language = 'any' or p.language = p_language), false)
$$;

-- how many more fans a quest may reach: the engine's cap less its accepts, or the campaign's stock left. For a
-- campaign, accepting reserves nothing (stock is checked on arrival), but no more cards wait unanswered than stock is left.
create function target_slots(p_quest uuid) returns int
language sql stable set search_path = public as $$
  select greatest(0, case
    when q.campaign_id is null then q.cap - q.accepts - q.sim_accepts  -- the engine's size; the cap counts accepts (tap contract)
    else
      coalesce((select k.cap from campaigns k where k.campaign_id = q.campaign_id and k.status = 'live'), 0)
        - (select coalesce(sum(completed), 0) from quests x where x.campaign_id = q.campaign_id)
        - (select count(*) from quest_offers o join quests x using (quest_id)
            where x.campaign_id = q.campaign_id and o.state = 'shown' and o.expires_at > now())
  end)::int
    from quests q where q.quest_id = p_quest
$$;

-- ---------------------------------------------------------------- the ranking

-- Everyone near the quest's source, judged. verdict: offer, holdout, out (ranked below the slots) or
-- x:<reason> (a hard rule). p_with_demo adds the simulated demo fans standing at a partner quest's source.
create function target_rank(p_quest uuid, p_with_demo boolean, p_slots int)
returns table (band_id uuid, verdict text, score real, reasons text[], would_offer boolean)
language sql stable set search_path = public as $$
  with q as (
    select qq.quest_id, qq.campaign_id, qq.from_entity, qq.to_entity,
           coalesce(c.interests, '{}') as c_interests, coalesce(c.language, 'any') as c_language,
           (qq.campaign_id is not null or coalesce(qq.partner ->> 'reward', 'none') <> 'none') as is_partner,
           (sponsor_alcohol(qq.to_entity) or coalesce((qq.partner ->> 'alcohol')::boolean, false)) as alcohol,
           greatest(s.wait_min, s.forecast_wait_10) as wait, partner_walk_min(qq.from_entity, qq.to_entity) as walk,
           src.lat as s_lat, src.lng as s_lng, dst.lat as d_lat, dst.lng as d_lng
      from quests qq left join campaigns c on c.campaign_id = qq.campaign_id
      join entity_state s on s.entity_id = qq.from_entity
      join entities src on src.id = qq.from_entity join entities dst on dst.id = qq.to_entity
     where qq.quest_id = p_quest
  ), cfg as (
    select g.cooldown_s, g.holdout_share, coalesce((select salt from partner_secret), '') as salt from game_config g where g.id = 1
  ), tapped as (
    select t.band_id, extract(epoch from now() - max(t.ts_client)) * 1000 as tap_ms
      from taps t, q
     where t.entity_id = q.from_entity and t.source = 'audience' and t.outcome <> 'rejected'
       and t.received_at > now() - interval '5 minutes' and t.ts_client > now() - interval '5 minutes'
     group by t.band_id
    union all
    select d.band_id, (abs(hashtext('tap' || d.band_id::text)) % 10) * 30000.0  -- tapped there 0 to 4.5 minutes ago
      from demo_fans d, q where p_with_demo and q.campaign_id is not null and d.entity_id = q.from_entity
  ), phones as (
    select l.band_id, partner_metres(l.lat, l.lon, q.s_lat, q.s_lng) as m, partner_metres(l.lat, l.lon, q.d_lat, q.d_lng) as to_dest
      from band_locations l join profiles p using (band_id), q
     where p.location and l.at > now() - interval '2 minutes' and partner_metres(l.lat, l.lon, q.s_lat, q.s_lng) <= 40
  ), cand as (
    select b.band_id, min(t.tap_ms) as tap_ms, min(ph.m) as phone_m, min(ph.to_dest) as to_dest
      from (select x.band_id from tapped x union select y.band_id from phones y) b
      left join tapped t on t.band_id = b.band_id left join phones ph on ph.band_id = b.band_id
     group by b.band_id
  ), facts as (
    select c.band_id, c.tap_ms, c.to_dest, p.band_id is not null as has_profile, p.age_band, p.interests, p.language,
           coalesce(p.partner_offers, false) as partner_offers, coalesce(p.personalised_quests, false) as personalised,
           (select count(*) from quest_offers o where o.band_id = c.band_id)::int as offers_tonight,
           -- a crowd quest isn't held back by a partner card the fan didn't take (the card that started the cooldown)
           case when (select campaign_id from q) is null and exists (
                  select 1 from quest_offers o join quests x using (quest_id)
                   where o.band_id = c.band_id and o.shown_at = bb.last_interrupt_at and x.campaign_id is not null
                     and o.accepted_at is null) then null
                else bb.last_interrupt_at end as last_interrupt_at,
           -- one decision per destination per night (one arrival never counts for two quests)
           exists (select 1 from quest_offers o join quests x using (quest_id)
                    where o.band_id = c.band_id and x.to_entity = (select to_entity from q))
             or exists (select 1 from target_decisions d join quests x using (quest_id)
                         where d.band_id = c.band_id and x.to_entity = (select to_entity from q)) as decided,
           not exists (select 1 from demo_fans d where d.band_id = c.band_id)
             and not exists (select 1 from target_decisions d where d.band_id = c.band_id)
             and not exists (select 1 from quest_offers o where o.band_id = c.band_id) as welcome,
           -- a real fan in a demo full of simulated ones is ranked first, so the presenter sees the offer;
           -- at a festival every fan is real and the order is the score's
           not exists (select 1 from demo_fans d where d.band_id = c.band_id) and coalesce(bb.source, 'audience') <> 'sim' as real_fan
      from cand c left join profiles p on p.band_id = c.band_id left join bands bb on bb.band_id = c.band_id
  ), judged as (
    select f.*, case
             when f.decided then 'decided'
             when f.last_interrupt_at is not null and now() - f.last_interrupt_at < make_interval(secs => cfg.cooldown_s) then 'cooldown'
             when q.alcohol and coalesce(f.age_band, '') <> '18+' then case when f.has_profile then 'alcohol_under_18' else 'no_profile' end
             when q.is_partner and not f.has_profile then 'no_profile'
             when q.is_partner and f.age_band <> '18+' then 'under_18'
             when q.is_partner and not f.partner_offers then 'not_opted_in'
             when f.has_profile and q.c_language <> 'any' and f.language <> q.c_language then 'language'
             when f.has_profile and cardinality(q.c_interests) > 0 and cardinality(f.interests) > 0
                  and not (f.interests && q.c_interests) then 'audience'
           end as excluded,
           case when f.has_profile and ((q.is_partner and f.partner_offers) or (not q.is_partner and f.personalised))
                then array(select i from unnest(q.c_interests) with ordinality u(i, n) where i = any (f.interests) order by n)
                else '{}'::text[] end as liked,
           f.tap_ms is not null and f.tap_ms <= 120000 and q.wait >= 5 as just_joined,
           coalesce(f.to_dest / 70.0, q.walk) as walk_min,
           q.campaign_id is not null and not f.welcome
             and target_unit(cfg.salt || ':' || p_quest || ':' || f.band_id) < cfg.holdout_share as held
      from facts f, q, cfg
  ), scored as (
    select j.*, round((2 * least(2, cardinality(j.liked))
                       + case when j.just_joined then least(3, (select wait from q) / 5.0) else 0 end
                       + greatest(0, 6 - j.walk_min) / 2.0 - j.offers_tonight)::numeric, 2)::real as score,
           array_remove(array[
             case when j.tap_ms is not null then 'near_tap' else 'near_phone' end,
             case when cardinality(j.liked) > 0 then 'likes:' || j.liked[1] end,
             case when j.just_joined then 'just_joined' end,
             'walk:' || greatest(1, round(j.walk_min))::int,
             case when j.offers_tonight = 0 then 'first_tonight' end,
             case when j.welcome then 'welcome' end], null) as reasons
      from judged j
  ), ranked as (
    select s.*, case when s.excluded is null and not s.held
                     then row_number() over (partition by (s.excluded is null and not s.held)
                                             order by s.real_fan desc, s.score desc, target_unit((select salt from cfg) || s.band_id)) end as rank
      from scored s
  ), bar as (
    select count(*) filter (where rank <= p_slots) as n, min(score) filter (where rank <= p_slots) as low from ranked
  )
  select r.band_id,
         case when r.excluded is not null then 'x:' || r.excluded when r.held then 'holdout'
              when r.rank <= p_slots then 'offer' else 'out' end,
         r.score, r.reasons,
         -- with no slots nobody would have been offered (false, as in the mock, so the fan is left out of the lift)
         case when r.held then coalesce(bar.n < p_slots or r.score >= bar.low, false) end
    from ranked r, bar
$$;

-- Decides one quest: logs the decision and makes the offers. p_band: only that fan (a tap or a pop-up);
-- null: everyone in the slots (the host's round). Returns the offers made.
create function target_decide(p_quest uuid, p_band uuid, p_with_demo boolean, p_budget int)
returns setof quest_offers
language plpgsql set search_path = public as $$
declare v_rows jsonb; q quests;
begin
  select * into q from quests where quest_id = p_quest;
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') into v_rows
    from target_rank(p_quest, p_with_demo, least(target_slots(p_quest), greatest(0, p_budget))) r;
  insert into target_last (quest_id, at, eligible, ranked_out, excluded)
  select p_quest, now(),
         count(*) filter (where x.verdict in ('offer', 'holdout', 'out')), count(*) filter (where x.verdict = 'out'),
         coalesce((select jsonb_object_agg(e.k, e.n) from (
           select substr(y.verdict, 3) as k, count(*) as n from jsonb_to_recordset(v_rows) as y(verdict text)
            where y.verdict like 'x:%' group by 1) e), '{}')
    from jsonb_to_recordset(v_rows) as x(verdict text)
  on conflict (quest_id) do update set at = excluded.at, eligible = excluded.eligible,
                                       ranked_out = excluded.ranked_out, excluded = excluded.excluded;
  insert into target_decisions (quest_id, band_id, grp, would_offer, reasons, score)
  select p_quest, x.band_id, case x.verdict when 'offer' then 'offered' else 'holdout' end, x.would_offer, x.reasons, x.score
    from jsonb_to_recordset(v_rows) as x(band_id uuid, verdict text, score real, reasons text[], would_offer boolean)
   where x.verdict in ('offer', 'holdout') and (p_band is null or x.band_id = p_band)
  on conflict do nothing;
  insert into bands (band_id, source)
  select x.band_id, case when exists (select 1 from demo_fans d where d.band_id = x.band_id) then 'sim' else 'audience' end
    from jsonb_to_recordset(v_rows) as x(band_id uuid, verdict text)
   where x.verdict = 'offer' and (p_band is null or x.band_id = p_band)
  on conflict do nothing;
  update bands b set last_interrupt_at = now()
    from jsonb_to_recordset(v_rows) as x(band_id uuid, verdict text)
   where b.band_id = x.band_id and x.verdict = 'offer' and (p_band is null or x.band_id = p_band);
  -- a crowd quest replaces a partner card the fan hasn't taken: that card is withdrawn (ended: replaced)
  if q.campaign_id is null then
    update quest_offers o set state = 'expired', ended = 'replaced'
      from quests x, jsonb_to_recordset(v_rows) as y(band_id uuid, verdict text)
     where x.quest_id = o.quest_id and x.campaign_id is not null and o.state = 'shown' and o.band_id = y.band_id
       and y.verdict = 'offer' and (p_band is null or y.band_id = p_band);
  end if;
  return query
  insert into quest_offers (quest_id, band_id, shown_at, expires_at, reasons)
  select p_quest, x.band_id, now(), least(now() + make_interval(mins => q.window_min), q.expires_at), x.reasons
    from jsonb_to_recordset(v_rows) as x(band_id uuid, verdict text, reasons text[])
   where x.verdict = 'offer' and (p_band is null or x.band_id = p_band)
  on conflict do nothing
  returning *;
end $$;

-- The quests a fan at this source may be offered, best first: partner activations (fewest arrivals), then
-- crowd quests. Never from a sponsor to its competitor.
create function target_quests_from(p_entity text, p_partner_only boolean)
returns setof quests
language sql stable set search_path = public as $$
  select q.* from quests q left join campaigns c on c.campaign_id = q.campaign_id
   where q.from_entity = p_entity and q.status = 'approved' and q.expires_at > now()
     and not sponsor_competes(q.from_entity, q.to_entity)
     and (q.campaign_id is null or c.status = 'live')
     and (q.campaign_id is not null or not p_partner_only)
   -- the crowd quests ops approved first (they move this reader's queue), then partner activations
   order by q.campaign_id is not null,
            (select coalesce(sum(completed), 0) from quests x where x.campaign_id = q.campaign_id), c.seq, q.created_at
$$;

-- A fan at this source (a tap, or a pop-up check): an offer already picked for them here is delivered;
-- otherwise each quest from here ranks everyone near it, and the fan gets it only inside the slots and not held out.
create function target_at(p_band uuid, p_entity text, p_partner_only boolean default false) returns jsonb
language plpgsql set search_path = public as $$
declare cfg game_config; q quests; o quest_offers; c2 quest_offers; v_waiting boolean;
begin
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select * into cfg from game_config where id = 1;
  -- picked earlier by the host's round and not yet handed over by a tap, while the profile still fits a partner item
  -- (a card already handed over is not shown again: the next tap is a plain tap, docs/tap-contract.md test 3)
  select o2.* into o from quest_offers o2 join quests q2 using (quest_id) left join campaigns c using (campaign_id)
   where o2.band_id = p_band and o2.state = 'shown' and o2.expires_at > now() and q2.status = 'approved'
     and not exists (select 1 from taps t where t.band_id = p_band and t.quest_id = o2.quest_id and t.outcome = 'interrupted')
     and q2.from_entity = p_entity and (q2.campaign_id is not null or not p_partner_only)
     and (q2.campaign_id is null or (c.status = 'live' and exists (
           select 1 from profiles p where p.band_id = p_band and partner_eligible(p, c.interests, c.language))))
   order by q2.campaign_id is not null, o2.shown_at desc limit 1;
  v_waiting := found;
  -- a partner card waiting here gives way to an approved crowd quest from this reader that this fan gets now
  if v_waiting and (select campaign_id from quests where quest_id = o.quest_id) is not null then
    for q in select x.* from target_quests_from(p_entity, p_partner_only) x where x.campaign_id is null loop
      if (select quest_allowed from entities where id = q.to_entity) and entity_fill(q.to_entity) < cfg.density_cap
         and q.accepts + q.sim_accepts < q.cap then
        select * into c2 from target_decide(q.quest_id, p_band, false, 1000000) limit 1;
        if c2.offer_id is not null then return jsonb_build_object('offer_id', c2.offer_id, 'quest', quest_card_json(q, c2.expires_at)); end if;
      end if;
    end loop;
  end if;
  if v_waiting then
    select * into q from quests where quest_id = o.quest_id;
    return jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at));
  end if;
  for q in select * from target_quests_from(p_entity, p_partner_only) loop
    -- a crowd quest that can no longer send anyone is closed, as the tap rules always did
    if q.campaign_id is null then
      if not (select quest_allowed from entities where id = q.to_entity) or entity_fill(q.to_entity) >= cfg.density_cap then
        perform close_quest(q.quest_id, 'closed_full', format('%s is full now', entity_name(q.to_entity)), 'warn');
        continue;
      elsif q.accepts + q.sim_accepts >= q.cap then
        perform close_quest(q.quest_id, 'closed_full', 'cap reached', 'warn');
        continue;
      end if;
    end if;
    select * into o from target_decide(q.quest_id, p_band, false, 1000000) limit 1;
    if found then return jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at)); end if;
  end loop;
  return null;
end $$;

-- The host's round: every open quest picks its best fans near the source. Returns how many offers were made.
create function target_round(p_with_demo boolean, p_budget int) returns int
language plpgsql set search_path = public as $$
declare q quests; n int := 0; m int;
begin
  if (select emergency from sim_state where id = 1) is not null then return 0; end if;
  for q in select x.* from quests x where x.status = 'approved' and x.expires_at > now()
              and not sponsor_competes(x.from_entity, x.to_entity)
              and (x.campaign_id is null or exists (select 1 from campaigns c where c.campaign_id = x.campaign_id and c.status = 'live'))
            order by x.campaign_id is not null, x.created_at loop  -- crowd quests first, as at a tap
    exit when n >= p_budget;
    if q.campaign_id is null and (entity_fill(q.to_entity) >= (select density_cap from game_config where id = 1)
                                  or q.accepts + q.sim_accepts >= q.cap) then continue; end if;
    select count(*) into m from target_decide(q.quest_id, null, p_with_demo, p_budget - n);
    n := n + m;
  end loop;
  return n;
end $$;

-- Cards a real phone holds for a crowd quest and hasn't answered yet. The simulated crowd (sim_accepts) fills a
-- crowd quest's cap on its own; these slots are kept out of that fill, so the real fan's card is still good.
create function target_promised(p_quest uuid) returns int
language sql stable set search_path = public as $$
  select count(*)::int from quest_offers o left join bands b using (band_id)
   where o.quest_id = p_quest and o.state = 'shown' and o.expires_at > now()
     and coalesce(b.source, 'audience') <> 'sim' and not exists (select 1 from demo_fans d where d.band_id = o.band_id)
$$;

create function target_keep_promised() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.campaign_id is null and new.sim_accepts > old.sim_accepts then
    new.sim_accepts := greatest(old.sim_accepts, least(new.sim_accepts, new.cap - new.accepts - target_promised(new.quest_id)));
    new.sim_completed := least(new.sim_completed, new.sim_accepts);
  end if;
  return new;
end $$;
create trigger target_keep_promised before update of sim_accepts on quests
  for each row execute function target_keep_promised();

-- Ops approve (0016), and the quest's offers go out per person at once to everyone near the source, real phones
-- first, instead of waiting for whoever taps next. Their phones show it on the next poll (partner_pop).
CREATE OR REPLACE FUNCTION public.ops_approve(p_passcode text, p_quest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare q quests; cfg game_config;
begin
  perform ops_check(p_passcode);
  select * into cfg from game_config where id = 1;
  select * into q from quests where quest_id = p_quest_id for update;
  if not found or q.status <> 'proposed' then
    return jsonb_build_object('result', 'refused', 'reason', 'not_proposed');
  end if;
  if q.expires_at < now() then
    perform close_quest(q.quest_id, 'closed_expired', format('approval expired (%s min)', cfg.approval_s / 60));
    return jsonb_build_object('result', 'refused', 'reason', 'expired');
  end if;
  -- high risk is never approved; a destination at or above the density cap is refused (spec 7, 8)
  if q.risk_tier = 'high' or entity_fill(q.to_entity) >= cfg.density_cap
     or not (select quest_allowed from entities where id = q.to_entity) then
    perform close_quest(q.quest_id, 'closed_by_ops',
                        format('blocked: %s above density cap', entity_name(q.to_entity)), 'critical');
    return jsonb_build_object('result', 'refused', 'reason', 'density');
  end if;
  update quests set status = 'approved', expires_at = now() + make_interval(secs => cfg.quest_duration_s)
   where quest_id = q.quest_id;
  perform add_alert('info', format('Ops approved quest: %s → %s', entity_name(q.from_entity), entity_name(q.to_entity)), q.quest_id);
  if (select emergency from sim_state where id = 1) is null and not sponsor_competes(q.from_entity, q.to_entity) then
    perform target_decide(q.quest_id, null, false, 1000000);
  end if;
  return jsonb_build_object('result', 'approved', 'quest_id', q.quest_id);
end $function$
;

-- Why a card ended before its own timer, for the fan app's words (endedReason in src/lib/targeting.ts).
alter table quest_offers add column ended text;

create function target_ended(q quests) returns text
language sql stable set search_path = public as $$
  select case
    when q.status = 'closed_expired' then case when q.campaign_id is not null and q.closed_reason = 'paused' then 'partner' else 'window' end
    when q.status = 'closed_full' then case when q.closed_reason = 'cap reached' then 'filled' else 'dest_full' end
    when q.status = 'closed_by_ops' then case q.closed_reason
      when 'queue back to normal' then 'cleared' when 'better destination found' then 'replaced' when 'planned window done' then 'window'
      else case when q.campaign_id is not null and coalesce(q.closed_reason, '') not like '%ops%' then 'partner' else 'ops' end end
    -- the quest is still open: the accept was refused
    else case when q.campaign_id is null and q.accepts + q.sim_accepts >= q.cap then 'filled' else 'profile' end
  end
$$;

create function target_offer_ended() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.state = 'expired' and old.state = 'shown' and new.ended is null and old.expires_at > now() then
    new.ended := (select target_ended(q) from quests q where q.quest_id = new.quest_id);
  end if;
  return new;
end $$;
create trigger target_offer_ended before update of state on quest_offers
  for each row execute function target_offer_ended();

-- ---------------------------------------------------------------- arrivals, for the lift

-- offered or held out, a fan who taps the quest's destination inside its window has arrived. The tap's own
-- time counts, so a reader that forwards its taps late (store and forward) still credits the arrival.
create function target_note_arrival() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update target_decisions d set arrived_at = coalesce(new.ts_client, new.received_at)
    from quests q
   where d.band_id = new.band_id and d.arrived_at is null and q.quest_id = d.quest_id and q.to_entity = new.entity_id
     and coalesce(new.ts_client, new.received_at) between d.at - interval '1 minute'
                                                    and d.at + make_interval(mins => q.window_min + 5);
  return null;
end $$;

create trigger taps_target_arrival after insert on taps
  for each row when (new.source = 'audience' and new.outcome <> 'rejected')
  execute function target_note_arrival();

-- arrivals at the destination among offered fans against the comparable holdout (would have been offered)
create function target_lift(p_quests uuid[]) returns jsonb
language sql stable set search_path = public as $$
  with d as (select * from target_decisions where quest_id = any (p_quests) and not ('welcome' = any (reasons))),
  g as (
    select count(*) filter (where grp = 'offered') as o_n, count(*) filter (where grp = 'offered' and arrived_at is not null) as o_a,
           count(*) filter (where grp = 'holdout' and coalesce(would_offer, true)) as h_n,
           count(*) filter (where grp = 'holdout' and coalesce(would_offer, true) and arrived_at is not null) as h_a
      from d)
  select jsonb_build_object(
    'offered', jsonb_build_object('fans', o_n, 'arrived', o_a),
    'holdout', jsonb_build_object('fans', h_n, 'arrived', h_a),
    'lift_pts', case when o_n > 0 and h_n > 0 then round((o_a::numeric / o_n - h_a::numeric / h_n) * 100, 1) end)
    from g
$$;

-- The lift as a partner may see it (k-anonymity, as every partner count): null until both groups have 50 fans,
-- then sizes rounded with noise (partner_count), arrivals at the true rate of those sizes, and whole points.
-- Ops see the exact counts (ops_targeting). Same as partnerLift() in src/lib/partnerRules.ts.
create function partner_lift(l jsonb, p_seed text) returns jsonb
language sql immutable as $$
  with n as (select partner_count((l #>> '{offered,fans}')::int, p_seed || 'o') as o,
                    partner_count((l #>> '{holdout,fans}')::int, p_seed || 'h') as h)
  select case when n.o is not null and n.h is not null then jsonb_build_object(
    'offered', jsonb_build_object('fans', n.o, 'arrived', round((l #>> '{offered,arrived}')::numeric / (l #>> '{offered,fans}')::numeric * n.o)),
    'holdout', jsonb_build_object('fans', n.h, 'arrived', round((l #>> '{holdout,arrived}')::numeric / (l #>> '{holdout,fans}')::numeric * n.h)),
    'lift_pts', round((l ->> 'lift_pts')::numeric)) end
    from n
$$;

-- ---------------------------------------------------------------- the callers

-- partner quests offered at a tap or a pop-up now go through the ranking (tap() step 7 calls this)
create or replace function partner_offer(p_band uuid, p_entities text[]) returns jsonb
language plpgsql set search_path = public as $$
declare e text; v jsonb;
begin
  foreach e in array coalesce(p_entities, '{}') loop
    v := target_at(p_band, e, true);
    if v is not null then return v; end if;
  end loop;
  return null;
end $$;

-- the app's pop-up: the open offer first, then any open quest whose source the fan is near
create or replace function partner_pop(p_band_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_band uuid; v_open jsonb; e text; v jsonb;
begin
  begin
    v_band := p_band_id::uuid;
  exception when others then
    return null;
  end;
  if (select emergency from sim_state where id = 1) is not null then return null; end if;
  select jsonb_build_object('offer_id', o.offer_id, 'quest', quest_card_json(q, o.expires_at)) into v_open
    from quest_offers o join quests q using (quest_id) left join campaigns c using (campaign_id)
   where o.band_id = v_band and o.state = 'shown' and o.expires_at > now() and q.status = 'approved'
     and (q.campaign_id is null or (c.status = 'live' and exists (
           select 1 from profiles p where p.band_id = v_band and partner_eligible(p, c.interests, c.language))))
   order by q.campaign_id is not null, o.shown_at desc limit 1;  -- a crowd quest's card first
  if v_open is not null then return v_open; end if;
  if not exists (select 1 from profiles where band_id = v_band) then return null; end if;
  -- near: its reader tapped in the last 5 minutes, or a consented phone within 40 m; never a no-quest entity
  for e in select distinct q.from_entity from quests q join entities z on z.id = q.from_entity and z.quest_allowed
            where q.status = 'approved'
              and (q.campaign_id is null or (q.partner ->> 'promo_until')::bigint > ms(now()))
              and (exists (select 1 from taps t where t.band_id = v_band and t.entity_id = q.from_entity and t.source = 'audience'
                            and t.outcome <> 'rejected' and t.received_at > now() - interval '5 minutes'
                            and t.ts_client > now() - interval '5 minutes')
                   or exists (select 1 from band_locations l join profiles p using (band_id)
                               where l.band_id = v_band and p.location and l.at > now() - interval '2 minutes'
                                 and partner_metres(l.lat, l.lon, z.lat, z.lng) <= 40)) loop
    v := target_at(v_band, e);
    if v is not null then return v; end if;
  end loop;
  return null;
end $$;

-- the simulated demo fans: ranked like everyone else (at most five offers a tick); six in ten accept, seven in
-- ten of those walk over, and one in ten held-out fans walks there anyway. All simulated, labelled so.
create or replace function demo_fans_step() returns void
language plpgsql security definer set search_path = public as $$
declare o record; v_roll int;
begin
  if (select emergency from sim_state where id = 1) is not null then return; end if;
  -- with /admin in use, its fans tap for real and nothing is made up here
  if (select feeder_at from sim_state where id = 1) is not null then return; end if;

  perform target_round(true, 5);
  for o in select x.offer_id, x.band_id, q.quest_id, q.campaign_id, q.window_min
             from quest_offers x join quests q using (quest_id) join demo_fans d on d.band_id = x.band_id
            where x.state = 'shown' and q.campaign_id is not null loop
    v_roll := abs(hashtext(o.band_id::text || o.campaign_id::text)::bigint) % 10;
    if v_roll < 6 then
      update quest_offers set state = 'accepted', accepted_at = now(), deadline_at = now() + make_interval(mins => o.window_min)
       where offer_id = o.offer_id;
      update quests set accepts = accepts + 1 where quest_id = o.quest_id;
    else
      update quest_offers set state = 'declined' where offer_id = o.offer_id;
      update quests set declined = declined + 1 where quest_id = o.quest_id;
    end if;
  end loop;

  for o in select x.offer_id, x.band_id, q.quest_id, q.campaign_id, q.to_entity
             from quest_offers x join quests q using (quest_id) join demo_fans d on d.band_id = x.band_id
            where x.state = 'accepted' and q.campaign_id is not null
              and x.accepted_at <= now() - make_interval(secs => partner_walk_min(q.from_entity, q.to_entity) * 10)
              and abs(hashtext('arrive' || x.band_id::text || q.campaign_id::text)::bigint) % 10 < 7 loop
    if exists (select 1 from campaigns k where k.campaign_id = o.campaign_id and k.status = 'live'
                and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
      update quest_offers set state = 'completed', completed_at = now() where offer_id = o.offer_id;
      update quests set completed = completed + 1 where quest_id = o.quest_id;
      update target_decisions set arrived_at = now() where quest_id = o.quest_id and band_id = o.band_id and arrived_at is null;
    else
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
    end if;
  end loop;

  update target_decisions d set arrived_at = now()
    from quests q
   where d.quest_id = q.quest_id and d.grp = 'holdout' and d.arrived_at is null
     and exists (select 1 from demo_fans f where f.band_id = d.band_id)
     and d.at <= now() - make_interval(secs => partner_walk_min(q.from_entity, q.to_entity) * 10)
     and now() <= d.at + make_interval(mins => q.window_min + 5)
     and abs(hashtext('organic' || d.band_id::text || q.quest_id::text)::bigint) % 10 = 0;
end $$;

-- ---------------------------------------------------------------- what ops and partners see (counts only)

-- consented phones per place: shared in the last 2 minutes, counted at the nearest place within 40 m
create function phone_counts() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(entity_id, n), '{}') from (
    select near.entity_id, count(*)::int as n
      from band_locations l join profiles p on p.band_id = l.band_id and p.location
      cross join lateral (
        select z.id as entity_id from entities z
         where partner_metres(l.lat, l.lon, z.lat, z.lng) <= 40
         order by partner_metres(l.lat, l.lon, z.lat, z.lng) limit 1) near
     where l.at > now() - interval '2 minutes'
     group by near.entity_id) c
$$;

create function ops_phone_counts(p_passcode text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return phone_counts();
end $$;

create function ops_targeting(p_passcode text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return jsonb_build_object(
    'quests', (select coalesce(jsonb_agg(jsonb_build_object(
        'quest_id', q.quest_id, 'from_entity', q.from_entity, 'to_entity', q.to_entity, 'campaign_id', q.campaign_id,
        'partner_name', q.partner ->> 'name', 'status', q.status,
        'offered', (select count(*) from target_decisions d where d.quest_id = q.quest_id and d.grp = 'offered'),
        'holdout', (select count(*) from target_decisions d where d.quest_id = q.quest_id and d.grp = 'holdout'),
        'eligible', l.eligible, 'ranked_out', l.ranked_out, 'excluded', l.excluded,
        'reasons', (select coalesce(jsonb_object_agg(k, n), '{}') from (
            select case when r like 'walk:%' then 'walk' else r end as k, count(*) as n
              from target_decisions d, unnest(d.reasons) r
             where d.quest_id = q.quest_id and d.grp = 'offered' group by 1) rc),
        'lift', target_lift(array[q.quest_id])) order by q.created_at), '[]')
        from quests q join target_last l using (quest_id)),
    'lift', target_lift(array(select quest_id from target_last)),
    'phones', phone_counts());
end $$;

-- partners see the lift of their own campaign, as counts
create or replace function partner_campaign_json(c campaigns) returns jsonb
language sql stable set search_path = public as $$
  with live as (
    select count(o.offer_id)::int as offered, count(o.accepted_at)::int as accepted,
           count(*) filter (where o.state = 'declined')::int as declined, count(o.completed_at)::int as completed
      from quests q join quest_offers o using (quest_id) where q.campaign_id = c.campaign_id
  ), past as (
    select coalesce(sum(offered), 0)::int as offered, coalesce(sum(accepted), 0)::int as accepted,
           coalesce(sum(declined), 0)::int as declined, coalesce(sum(completed), 0)::int as completed
      from campaign_history where campaign_id = c.campaign_id
  ), total as (
    select live.offered + past.offered as offered, live.accepted + past.accepted as accepted,
           live.declined + past.declined as declined, live.completed + past.completed as completed from live, past
  ), seed as (select salt || c.campaign_id as s from partner_secret)
  select c.brief || jsonb_build_object(
    'campaign_id', c.campaign_id, 'partner_id', c.partner_id, 'status', c.status,
    'demo', c.demo, 'created_at', ms(c.created_at),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('label', to_char(h.day, 'MM-DD') || ' ' || lpad(h.hour::text, 2, '0'),
                'offered', h.offered, 'completed', h.completed) order by h.day, (h.hour < 6), h.hour), '[]')
                from campaign_history h where h.campaign_id = c.campaign_id), 'approved_at', ms(c.approved_at),
    'launched', exists (select 1 from quests where campaign_id = c.campaign_id and status = 'approved'),
    'promoted', exists (select 1 from quests where campaign_id = c.campaign_id and status = 'approved'
                          and (partner ->> 'promo_until')::bigint > ms(now())),
    'lift', partner_lift(target_lift(array(select quest_id from quests where campaign_id = c.campaign_id)),
                         (select s from seed) || 'lift'),
    'results', (select jsonb_build_object(
      'offered', partner_count(offered, s || 'offered'), 'accepted', partner_count(accepted, s || 'accepted'),
      'declined', partner_count(declined, s || 'declined'), 'completed', partner_count(completed, s || 'completed'))
      from total, seed))
$$;

-- ---------------------------------------------------------------- partner launches: no competitor, alcohol flagged

CREATE OR REPLACE FUNCTION public.partner_tick(p_passcode text, p_tab_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare h sim_host; v_emergency boolean; v_clock real; v_want jsonb; v_on uuid[];
begin
  perform ops_check(p_passcode);
  select * into h from sim_host where id = 1 for update;
  if not found or h.tab_id <> p_tab_id then return; end if;
  select emergency is not null, clock into v_emergency, v_clock from sim_state where id = 1;

  -- the campaign's cap ends it
  update campaigns k set status = 'closed'
   where k.status = 'live' and k.cap <= (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id);

  -- where each campaign should be live right now: a crowded place (never a no-quest entity, never a competitor
  -- of the brand in the same category), a short walk from a stand with room. A launched quest holds a little
  -- longer (70%) so it does not flicker.
  select coalesce(jsonb_agg(w), '[]') into v_want from (
    select k.campaign_id, z.id as from_entity, k.stand_id, partner_walk_min(z.id, k.stand_id) as walk
      from campaigns k
      join entities z on z.quest_allowed and z.id <> k.stand_id
      join entity_state s on s.entity_id = z.id
      left join quests e on e.campaign_id = k.campaign_id and e.from_entity = z.id and e.status = 'approved'
     where k.status = 'live' and not v_emergency and not sponsor_competes(z.id, k.stand_id)
       and (entity_fill(z.id) >= case when e.quest_id is null then 0.8 else 0.7 end - 0.0001
            or s.wait_min >= case when e.quest_id is null then 12 else 10.5 end
            or s.flag = 'bottleneck')
       and partner_walk_min(z.id, k.stand_id) <= 5
       and entity_fill(k.stand_id) < case when e.quest_id is null then 0.6 else 0.7 end - 0.0001
       and not exists (select 1 from partner_near_entities(k.stand_id) n where n <> z.id and entity_fill(n) >= 0.8)
  ) w;

  -- the campaigns already on screen before this tick
  v_on := array(select distinct campaign_id from quests where campaign_id is not null and status = 'approved');

  update quest_offers set state = 'expired' where state = 'shown' and quest_id in (
    select pq.quest_id from quests pq where pq.campaign_id is not null and pq.status = 'approved'
       and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
                        where w.campaign_id = pq.campaign_id and w.from_entity = pq.from_entity));
  update quests pq set status = 'closed_expired', closed_reason = 'paused', closed_at = now()
   where pq.campaign_id is not null and pq.status = 'approved'
     and not exists (select 1 from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
                      where w.campaign_id = pq.campaign_id and w.from_entity = pq.from_entity);

  -- relaunching reopens the same record: one per campaign and place, however often the crowd moves
  update quests pq set status = 'approved', closed_reason = null, closed_at = null, expires_at = now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text)
   where pq.campaign_id = w.campaign_id and pq.from_entity = w.from_entity and pq.status <> 'approved'
     and pq.quest_id = (select x.quest_id from quests x where x.campaign_id = w.campaign_id and x.from_entity = w.from_entity
                          order by x.created_at desc, x.quest_id limit 1)
     and not exists (select 1 from quests y where y.campaign_id = w.campaign_id and y.from_entity = w.from_entity and y.status = 'approved');

  insert into quests (from_entity, to_entity, campaign_id, partner, title, body, copy, window_min, cap, status, risk_tier, expires_at)
  select w.from_entity, w.stand_id, k.campaign_id,
         jsonb_build_object('name', en.name, 'demo', k.demo, 'reward', k.brief -> 'reward', 'alcohol', sponsor_alcohol(k.stand_id),
           'disclaimer', jsonb_build_object('en', k.brief #> '{copy,en,disclaimer}', 'ro', k.brief #> '{copy,ro,disclaimer}')),
         k.brief #>> '{copy,en,title}', k.brief #>> '{copy,en,body}', k.brief -> 'copy', ceil(w.walk * 1.5) + 2,
         1000000, 'approved', 'low', now() + interval '1 day'
    from jsonb_to_recordset(v_want) as w(campaign_id uuid, from_entity text, stand_id text, walk int)
    join campaigns k using (campaign_id)
    join entities en on en.id = k.stand_id
   where not exists (select 1 from quests pq where pq.campaign_id = w.campaign_id and pq.from_entity = w.from_entity);

  -- a promotion is one 10 minute slot: it starts when a campaign with nothing on screen is switched on,
  -- and not again while the last slot is still running
  with k as (
    select campaign_id, max((partner ->> 'promo_until')::bigint) as last from quests
     where campaign_id in (select campaign_id from quests where campaign_id is not null and status = 'approved')
     group by campaign_id)
  update quests pq set partner = pq.partner || jsonb_build_object('promo_until',
           case when k.last > ms(now()) or (k.last is not null and pq.campaign_id = any(v_on)) then k.last
                else ms(now() + interval '10 minutes') end)
    from k where pq.campaign_id = k.campaign_id;

  -- who gets which offer: the simulated demo fans, or (with /admin feeding real taps) phones near a source
  if (select feeder_at from sim_state where id = 1) is null then perform demo_fans_step();
  else perform target_round(false, 50);
  end if;

  -- crowd history for partners: one sample per festival minute, two hours kept
  if not exists (select 1 from entity_history where clock > v_clock - 1) then
    insert into entity_history (entity_id, clock, fill, wait_min)
    select s.entity_id, v_clock, entity_fill(s.entity_id), s.wait_min from entity_state s;
    delete from entity_history where clock < v_clock - 120;
  end if;
end $function$
;

-- ---------------------------------------------------------------- tap(): step 7 goes through the ranking

-- copied from 0024_late_taps.sql (late and offline taps); only step 7 changes
create or replace function tap(p_event_id text, p_band_id text, p_entity_id text, p_type text, p_ts text, p_source text,
                    p_sent_at text default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg game_config; z entities; b bands; q quests; o quest_offers;
  v_event uuid; v_band uuid; v_ts timestamptz; v_now timestamptz := now();
  v_tap uuid; v_prev jsonb; v_n int; v_emerg text; v_hype int; v_card timestamptz; v_reply jsonb; v_partner jsonb;
  v_sent timestamptz; v_at timestamptz; v_late boolean;
begin
  select * into cfg from game_config where id = 1;

  -- 1. validate. bad_request and unknown_entity are not stored.
  begin
    v_event := p_event_id::uuid;
    v_band := p_band_id::uuid;
    v_ts := p_ts::timestamptz;
    v_sent := p_sent_at::timestamptz;
  exception when others then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end;
  if v_event is null or v_band is null or v_ts is null or coalesce(p_entity_id, '') = ''
     or p_type is null or p_type not in ('pos', 'gate', 'totem', 'redeem')
     or p_source is null or p_source not in ('audience', 'sim', 'nfc') then
    return jsonb_build_object('result', 'rejected', 'reason', 'bad_request');
  end if;
  select * into z from entities where id = p_entity_id;
  if not found then
    return jsonb_build_object('result', 'rejected', 'reason', 'unknown_entity');
  end if;

  -- 3. de-duplicate (checked first so a late resend of an accepted tap is still just a duplicate)
  select result into v_prev from taps where event_id = v_event;
  if found then
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;

  -- 2. clock check. The sender's clock may be wrong, but not by more than 10 minutes (sim is exempt).
  -- With p_sent_at (the sender's clock when this attempt was sent), the check is on that: a tap kept
  -- offline (a phone without signal, a reader without Wi-Fi) is accepted late, up to max_late_s after
  -- it was made. Its capture time is moved onto the server clock by the sender's offset.
  -- Without p_sent_at a late tap cannot be told from a wrong clock, so ts itself must be within 10 min.
  v_at := least(v_now, v_ts + coalesce(v_now - v_sent, interval '0'));
  if p_source <> 'sim' and (
       (v_sent is null and abs(extract(epoch from v_now - v_ts)) > cfg.skew_s)
    or (v_sent is not null and (abs(extract(epoch from v_now - v_sent)) > cfg.skew_s
                                or v_ts > v_sent + make_interval(secs => cfg.skew_s)))) then
    insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
    values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, 'rejected',
            jsonb_build_object('result', 'rejected', 'reason', 'clock_skew'))
    on conflict (event_id) do nothing;
    return jsonb_build_object('result', 'rejected', 'reason', 'clock_skew');
  end if;
  if p_source <> 'sim' and v_now - v_at > make_interval(secs => cfg.max_late_s) then
    insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
    values (v_event, v_band, p_entity_id, p_type, p_source, v_at, 'rejected',
            jsonb_build_object('result', 'rejected', 'reason', 'too_old'))
    on conflict (event_id) do nothing;
    return jsonb_build_object('result', 'rejected', 'reason', 'too_old');
  end if;
  -- a late tap is logged and can complete a quest made in time, but never starts one or counts as presence
  v_late := p_source <> 'sim' and extract(epoch from v_now - v_at) > cfg.late_tap_s;

  -- 4. rate limit: more than 5 taps from one band in 10 seconds
  if p_source <> 'sim' then
    select count(*) into v_n from taps
     where band_id = v_band and outcome <> 'rejected'
       and received_at > v_now - make_interval(secs => cfg.rate_window_s);
    if v_n >= cfg.rate_limit_n then
      insert into taps (event_id, band_id, entity_id, type, source, ts_client, outcome, result)
      values (v_event, v_band, p_entity_id, p_type, p_source, v_ts, 'rejected',
              jsonb_build_object('result', 'rejected', 'reason', 'rate_limited'))
      on conflict (event_id) do nothing;
      return jsonb_build_object('result', 'rejected', 'reason', 'rate_limited');
    end if;
  end if;

  -- 5. insert
  insert into taps (event_id, band_id, entity_id, type, source, ts_client, received_at)
  values (v_event, v_band, p_entity_id, p_type, p_source, case when p_source = 'sim' then v_ts else v_at end, v_now)
  on conflict (event_id) do nothing returning tap_id into v_tap;
  if v_tap is null then  -- a concurrent request with the same event_id won the race
    select result into v_prev from taps where event_id = v_event;
    return coalesce(v_prev, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;
  insert into bands (band_id, source) values (v_band, case when p_source = 'sim' then 'sim' else 'audience' end)
  on conflict do nothing;
  select * into b from bands where band_id = v_band for update;
  if p_source <> 'sim' and not v_late then
    update entity_state set audience_taps = audience_taps + 1 where entity_id = p_entity_id;
  end if;

  -- 6. completion check: an accepted offer for this entity, tapped (captured) before its deadline.
  -- A tap made in time but synced later still counts, also when the host has expired the offer since:
  -- an offer that was accepted (accepted_at set) and expired is still completed by a tap made in time.
  update quest_offers set state = 'expired' where band_id = v_band and state = 'accepted' and deadline_at < v_now;
  select o2.* into o
    from quest_offers o2 join quests qq on qq.quest_id = o2.quest_id
   where o2.band_id = v_band and o2.state in ('accepted', 'expired') and o2.accepted_at is not null
     and v_at >= o2.accepted_at - make_interval(secs => cfg.skew_s)
     and v_at <= o2.deadline_at and qq.to_entity = p_entity_id
   order by o2.shown_at limit 1
     for update of o2;
  if found then
    select * into q from quests where quest_id = o.quest_id;
    -- only eligible fans complete a partner quest
    if q.campaign_id is not null and not exists (
         select 1 from profiles p join campaigns c on c.campaign_id = q.campaign_id
          where p.band_id = v_band and partner_eligible(p, c.interests, c.language)) then
      update quest_offers set state = 'expired' where offer_id = o.offer_id;
      return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
        'entity', jsonb_build_object('entity_id', p_entity_id,
                                   'wait_min', (select round(wait_min)::int from entity_state where entity_id = p_entity_id))), 'ok');
    end if;
    -- accepting reserves nothing: the campaign must still be on and in stock when the fan arrives
    if q.campaign_id is not null then
      perform 1 from campaigns where campaign_id = q.campaign_id for update;
      if not exists (select 1 from campaigns k where k.campaign_id = q.campaign_id and k.status = 'live'
                      and k.cap > (select coalesce(sum(completed), 0) from quests where campaign_id = k.campaign_id)) then
        update quest_offers set state = 'expired' where offer_id = o.offer_id;
        return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
          'entity', jsonb_build_object('entity_id', p_entity_id, 'wait_min', 0), 'note', 'ran_out'), 'ok', q.quest_id);
      end if;
    end if;
    -- a fan at a brand stand is already there: the density rule is for sending people, not for arriving
    if q.campaign_id is null and entity_fill(p_entity_id) >= cfg.density_cap then
      -- the destination is over density: the reward stays pending (spec 7, assumption)
      return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
        'entity', jsonb_build_object('entity_id', p_entity_id,
                                   'wait_min', (select round(wait_min)::int from entity_state where entity_id = p_entity_id)),
        'note', 'reward_pending_entity_full'), 'ok');
    end if;
    update quest_offers set state = 'completed', completed_at = v_now where offer_id = o.offer_id;
    update quests set completed = completed + 1 where quest_id = q.quest_id;
    update bands set hype_level = least(5, hype_level + 1) where band_id = v_band returning hype_level into v_hype;
    return finish_tap(v_tap, jsonb_build_object('result', 'quest_complete', 'tap_id', v_tap,
      'hype_level', v_hype, 'quest_id', q.quest_id), 'ok', q.quest_id);
  end if;

  -- 7. interrupt check: who gets which offer is decided per person (target_at, docs/targeting.md):
  -- partner activations first, then crowd quests; the fan gets one only inside the slots and not held out
  select emergency into v_emerg from sim_state where id = 1;
  if p_source in ('audience', 'sim') and v_emerg is null and z.quest_allowed
     and not v_late then
    v_partner := target_at(v_band, p_entity_id);
    if v_partner is not null then
      return finish_tap(v_tap, jsonb_build_object('result', 'quest', 'tap_id', v_tap) || v_partner, 'interrupted',
                        (v_partner #>> '{quest,quest_id}')::uuid);
    end if;
  end if;

  -- 8. plain tap
  return finish_tap(v_tap, jsonb_build_object('result', 'ok', 'tap_id', v_tap,
    'entity', jsonb_build_object('entity_id', p_entity_id,
                               'wait_min', (select round(wait_min)::int from entity_state where entity_id = p_entity_id))), 'ok');
end $function$
;

-- New functions are executable by everyone by default: revoke, then grant only what the browser calls.
revoke execute on function target_ended(quests), target_offer_ended(), partner_lift(jsonb, text), target_promised(uuid), target_keep_promised() from public, anon, authenticated;
revoke execute on function sponsor_of(text), sponsor_competes(text, text), sponsor_alcohol(text), target_unit(text), target_slots(uuid),
  target_rank(uuid, boolean, int), target_decide(uuid, uuid, boolean, int), target_quests_from(text, boolean),
  target_at(uuid, text, boolean), target_round(boolean, int), target_note_arrival(), target_lift(uuid[]), phone_counts(),
  ops_phone_counts(text), ops_targeting(text), partner_offer(uuid, text[]), demo_fans_step()
  from public, anon, authenticated;
revoke execute on function tap(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function tap(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function ops_phone_counts(text), ops_targeting(text) to anon, authenticated;
