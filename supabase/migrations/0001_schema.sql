-- QUESTLINE schema.
-- Reference data (locations, entities, events) mirrors nibiru-data/ and is loaded by seed.sql.
-- Live game data (taps, bands, quests, ...) is written only through the functions in 0002.

-- ---------------------------------------------------------------- reference data

create table locations (
  id                int primary key,
  parent_id         int references locations (id) on delete set null,
  title             text not null,
  short_description text,
  description       text,
  url_key           text,
  type              text,
  landscape_image   text,
  show_on_map       boolean not null default false,
  tags              jsonb not null default '[]'
);

-- Real NIBIRU stands (nibiru-data/entities.json, is_dummy = false only).
create table entities (
  id                uuid primary key,
  public_id         text not null unique,
  name              text not null,
  description       text,
  category          text,
  type              text,
  lat               double precision,
  lng               double precision,
  logo_url          text,
  banner_url        text,
  allow_public_chat boolean not null default false,
  verified          boolean not null default false,
  venue_feature_ids text[] not null default '{}',
  parent_public_ids text[] not null default '{}'
);
create index entities_category_idx on entities (category);

create table events (
  id                int primary key,
  title             text not null,
  url               text,
  starts_at         timestamptz not null,
  ends_at           timestamptz not null,
  location_id       int references locations (id) on delete set null,
  sublocation_id    int references locations (id) on delete set null,
  tags              text[] not null default '{}',
  min_price         numeric,
  is_featured       boolean not null default false,
  short_description text,
  poster            text,
  products          jsonb not null default '[]'
);
create index events_starts_at_idx on events (starts_at);

-- ---------------------------------------------------------------- game configuration
-- Field names follow docs/tech spec tap contract.md section 4. Extra columns are marked (extra).

-- A game zone is a real place (entity) that taps, quests and the heatmap refer to.
create table zones (
  zone_id           text primary key,                -- same as entities.public_id
  entity_public_id  text references entities (public_id) on update cascade on delete set null,
  name              text not null,
  short_name        text not null,                   -- (extra) label on the map
  kind              text not null check (kind in ('bar', 'stage', 'gate', 'activation', 'rest')),
  capacity          int not null,
  service_rate      real,                            -- people served per minute (bars, gates); null otherwise
  linked_activation text,                            -- the real on-site activity this zone represents
  quest_allowed     boolean not null default true,   -- false for front-of-stage and other no-quest zones
  polygon           text,                            -- SVG path (building footprint, site-map metres)
  lat               double precision not null,       -- (extra)
  lng               double precision not null,       -- (extra)
  sort_order        int not null default 0           -- (extra)
);

-- (extra) The scripted demo night: which real event is the headliner, which bar clogs, which zone is quiet.
create table scenario (
  id                 int primary key check (id = 1),
  headliner_event_id int references events (id) on delete set null,
  headliner_zone     text not null references zones (zone_id) on delete cascade,
  hot_bar_zone       text not null references zones (zone_id) on delete cascade,
  quiet_zone         text not null references zones (zone_id) on delete cascade,
  start_clock        real not null             -- sim clock (minutes since midnight) the night starts at
);

-- Hard-coded safety limits (spec section 8). Not tunable from the app.
create table game_config (
  id                 int primary key check (id = 1),
  cooldown_s         int  not null default 180,   -- interrupts per band: 1 per 3 minutes
  density_cap        real not null default 0.8,   -- destination density below 80% of capacity
  approval_s         int  not null default 120,   -- medium-risk quests expire if not approved
  quest_duration_s   int  not null default 600,
  skew_s             int  not null default 600,   -- reject taps whose ts is >10 min from server time (not sim)
  rate_limit_n       int  not null default 5,     -- more than 5 taps from one band ...
  rate_window_s      int  not null default 10,    -- ... in 10 seconds
  late_tap_s         int  not null default 120,   -- (extra) a replayed old tap never triggers a quest
  host_stale_s       int  not null default 5
);
insert into game_config (id) values (1);

-- ---------------------------------------------------------------- live state

-- (extra) clock, speed and the emergency message for the scripted night.
create table sim_state (
  id               int primary key check (id = 1),
  clock            real not null default 0,
  speed            int not null default 1 check (speed in (1, 10)),
  running          boolean not null default true,
  agents           int not null default 5000,
  emergency        text,
  people_moved     real not null default 0,
  queue_min_saved  real not null default 0,
  host_tab         text,
  host_heartbeat   timestamptz
);
insert into sim_state (id, clock) values (1, 1418);

-- The sim-host lock row (spec section 10): one host at a time, a second /ops tab is read-only.
create table sim_host (
  id        int primary key check (id = 1),
  tab_id    text not null,
  heartbeat timestamptz not null default now()
);

-- Hashed ops passcode. Set from the SQL editor with set_ops_passcode(); never stored in the repo.
create table ops_config (
  id            int primary key check (id = 1),
  passcode_hash text not null
);

create table zone_state (
  zone_id          text primary key references zones (zone_id) on delete cascade,
  occupancy        int  not null default 0,        -- people currently in the zone; density = occupancy / capacity
  queue_len        int  not null default 0,        -- people waiting
  wait_min         real not null default 1,        -- Little's Law: people in line / service rate
  forecast_wait_10 real not null default 1,        -- 10-minute forecast
  flag             text not null default 'none' check (flag in ('none', 'bottleneck', 'quiet')),
  updated_at       timestamptz not null default now(),
  confidence       real not null default 0,        -- (extra) flag confidence
  audience_taps    int  not null default 0         -- (extra) taps from real phones, for the ops table
);

-- Virtual bands. hype_level is cosmetic (0-5).
create table bands (
  band_id           uuid primary key,
  created_at        timestamptz not null default now(),
  source            text not null default 'audience' check (source in ('audience', 'sim')),
  hype_level        int  not null default 0 check (hype_level between 0 and 5),
  last_interrupt_at timestamptz
);

-- Append-only tap log. event_id is the idempotency key.
create table taps (
  tap_id      uuid primary key default gen_random_uuid(),
  event_id    uuid not null unique,
  band_id     uuid not null,
  zone_id     text not null references zones (zone_id) on delete cascade,
  type        text not null check (type in ('pos', 'gate', 'totem', 'redeem')),
  source      text not null check (source in ('audience', 'sim', 'nfc')),
  ts_client   timestamptz,
  received_at timestamptz not null default now(),   -- server time: the ordering truth
  outcome     text not null default 'ok' check (outcome in ('ok', 'interrupted', 'rejected')),
  quest_id    uuid,
  result      jsonb                                 -- (extra) the reply, returned again with duplicate: true
);
create index taps_received_idx on taps (received_at desc);
create index taps_band_idx on taps (band_id, received_at desc);

create table quests (
  quest_id      uuid primary key default gen_random_uuid(),
  from_zone     text not null references zones (zone_id) on delete cascade,
  to_zone       text not null references zones (zone_id) on delete cascade,
  title         text not null,
  body          text not null,
  copy          jsonb not null default '{}',        -- { en: {title, body}, ro: {title, body} }
  reward_lei    int  not null,
  window_min    int  not null default 5,
  cap           int  not null,
  accepts       int  not null default 0,            -- accepts by real phones, counted in quest_accept
  status        text not null default 'proposed'
                check (status in ('proposed', 'approved', 'closed_full', 'closed_expired', 'closed_by_ops')),
  risk_tier     text not null default 'medium' check (risk_tier in ('low', 'medium', 'high')),
  expires_at    timestamptz not null,               -- proposed: approval deadline; approved: end of the quest
  sim_accepts   int  not null default 0,            -- (extra) accepts by simulated agents
  completed     int  not null default 0,            -- (extra) counters for the ops card
  sim_completed int  not null default 0,
  declined      int  not null default 0,
  created_at    timestamptz not null default now(),
  closed_at     timestamptz,                        -- (extra)
  closed_reason text                                -- (extra) text shown to ops and on the LED wall
);
create index quests_status_idx on quests (status, from_zone);

-- One offer per band per quest shown.
create table quest_offers (
  offer_id     uuid primary key default gen_random_uuid(),
  quest_id     uuid not null references quests (quest_id) on delete cascade,
  band_id      uuid not null,
  state        text not null default 'shown' check (state in ('shown', 'accepted', 'declined', 'completed', 'expired')),
  shown_at     timestamptz not null default now(),
  accepted_at  timestamptz,
  completed_at timestamptz,
  deadline_at  timestamptz,                         -- accepted_at + window_min
  expires_at   timestamptz not null,                -- (extra) how long the card can be answered
  unique (quest_id, band_id)
);
create index quest_offers_band_idx on quest_offers (band_id, state);

-- (extra) ops alert feed and the impact-card chart.
create table alerts (
  id        uuid primary key default gen_random_uuid(),
  ts        timestamptz not null default now(),
  sim_clock real not null default 0,
  level     text not null check (level in ('info', 'warn', 'critical')),
  text      text not null,
  quest_id  uuid references quests (quest_id) on delete set null
);
create index alerts_ts_idx on alerts (ts desc);

create table sim_history (
  id                 bigserial primary key,
  clock              real not null,
  actual             real not null,
  forecast_no_quest  real not null
);
