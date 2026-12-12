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

-- A game zone is a real place (entity) that taps, quests and the heatmap refer to.
create table zones (
  id               text primary key,                -- same as entities.public_id
  entity_public_id text references entities (public_id) on update cascade on delete set null,
  name             text not null,
  short_name       text not null,
  kind             text not null check (kind in ('stage', 'bar', 'activation', 'gate', 'toilet', 'topup', 'totem')),
  capacity         int not null,
  lat              double precision not null,
  lng              double precision not null,
  sort_order       int not null default 0
);

-- The scripted demo night: which real event is the headliner, which bar clogs, which zone is quiet.
create table scenario (
  id                 int primary key check (id = 1),
  headliner_event_id int references events (id) on delete set null,
  headliner_zone     text not null references zones (id) on delete cascade,
  hot_bar_zone       text not null references zones (id) on delete cascade,
  quiet_zone         text not null references zones (id) on delete cascade,
  start_clock        real not null             -- sim clock (minutes since midnight) the night starts at
);

-- Hard-coded safety limits (not learned). Read by tap() and the quest functions.
create table game_config (
  id                 int primary key check (id = 1),
  cooldown_s         int  not null default 180,   -- one interrupt per band per 3 minutes
  density_cap        real not null default 0.8,   -- never send people to a zone this full
  offer_window_s     int  not null default 300,   -- time to tap at the destination
  quest_duration_s   int  not null default 600,
  approval_s         int  not null default 120,   -- proposed quests auto-expire
  host_stale_s       int  not null default 5
);
insert into game_config (id) values (1);

-- ---------------------------------------------------------------- live state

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

-- The sim-host lock. The token is secret: never readable by clients.
create table sim_host (
  id        int primary key check (id = 1),
  token     uuid not null,
  tab_id    text not null,
  heartbeat timestamptz not null default now()
);

-- Hashed ops PIN (see set_ops_pin()). Never readable by clients.
create table ops_config (
  id       int primary key check (id = 1),
  pin_hash text not null
);

create table zone_state (
  zone_id        text primary key references zones (id) on delete cascade,
  wait_min       real not null default 1,
  forecast_min   real not null default 1,
  fill           real not null default 0.45,
  flag           text check (flag in ('bottleneck', 'quiet', 'exit_surge')),
  confidence     real not null default 0,
  audience_taps  int  not null default 0
);

-- Anonymous "virtual bands" (a session id, no login).
create table bands (
  band_id        text primary key,
  hype           int  not null default 1 check (hype between 1 and 5),
  credit_lei     int  not null default 0,
  pending_lei    int  not null default 0,
  last_offer_at  timestamptz,
  created_at     timestamptz not null default now()
);

-- Tap events. event_id is unique so replays from the offline outbox never double count.
create table taps (
  event_id  text primary key,
  band_id   text not null,
  zone_id   text not null references zones (id) on delete cascade,
  type      text not null check (type in ('pos', 'gate', 'totem', 'redeem')),
  source    text not null check (source in ('sim', 'audience', 'nfc')),
  ts        timestamptz not null default now()
);
create index taps_ts_idx on taps (ts desc);
create index taps_band_idx on taps (band_id, ts desc);

create table quests (
  id            uuid primary key default gen_random_uuid(),
  from_zone     text not null references zones (id) on delete cascade,
  to_zone       text not null references zones (id) on delete cascade,
  reward_lei    int  not null,
  reward_kind   text not null default 'drink_credit' check (reward_kind in ('drink_credit', 'fast_lane')),
  title_en      text not null,
  body_en       text not null,
  body_ro       text not null,
  status        text not null default 'proposed' check (status in ('proposed', 'active', 'closed')),
  risk          text not null default 'medium' check (risk in ('low', 'medium', 'high')),
  window_min    int  not null default 5,
  cap           int  not null,
  sent          int  not null default 0,      -- accepted by real (audience) phones
  sim_sent      int  not null default 0,      -- sent by simulated agents
  completed     int  not null default 0,
  sim_completed int  not null default 0,
  declined      int  not null default 0,
  created_at    timestamptz not null default now(),
  approve_by    timestamptz,
  expires_at    timestamptz,
  closed_reason text
);
create index quests_status_idx on quests (status, from_zone);

create table quest_offers (
  id         uuid primary key default gen_random_uuid(),
  quest_id   uuid not null references quests (id) on delete cascade,
  band_id    text not null,
  status     text not null default 'offered' check (status in ('offered', 'accepted', 'declined', 'completed', 'expired')),
  offered_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (quest_id, band_id)
);
create index quest_offers_band_idx on quest_offers (band_id, status);

create table alerts (
  id        uuid primary key default gen_random_uuid(),
  ts        timestamptz not null default now(),
  sim_clock real not null default 0,
  level     text not null check (level in ('info', 'warn', 'critical')),
  text      text not null,
  quest_id  uuid references quests (id) on delete set null
);
create index alerts_ts_idx on alerts (ts desc);

create table sim_history (
  id                 bigserial primary key,
  clock              real not null,
  actual             real not null,
  forecast_no_quest  real not null
);
