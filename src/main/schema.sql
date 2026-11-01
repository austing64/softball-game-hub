PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS players (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  gender     TEXT NOT NULL DEFAULT 'M',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  contact    INTEGER NOT NULL DEFAULT 8,
  power      INTEGER NOT NULL DEFAULT 8,
  eye        INTEGER NOT NULL DEFAULT 8,
  speed      INTEGER NOT NULL DEFAULT 8,
  fielding   INTEGER NOT NULL DEFAULT 8,
  arm        INTEGER NOT NULL DEFAULT 8,
  control    INTEGER NOT NULL DEFAULT 8,
  velocity   INTEGER NOT NULL DEFAULT 8,
  sprite     TEXT, -- trainer sprite key; older databases gain this column in db.ts
  league     TEXT, -- major | minor talent pool from the pre-season sort; NULL = not sorted yet
  potential_star INTEGER NOT NULL DEFAULT 0 -- named on promotion; develops at double speed
);

CREATE TABLE IF NOT EXISTS teams (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL DEFAULT '#3b82f6',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  element    TEXT NOT NULL DEFAULT 'normal', -- Pokémon type; older databases gain these in db.ts
  pokemon    TEXT,                           -- Showdown sprite id of the team's Pokémon
  league     TEXT NOT NULL DEFAULT 'major'   -- major | minor: where the team plays next
);

CREATE TABLE IF NOT EXISTS team_players (
  team_id   INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (team_id, player_id)
);

CREATE TABLE IF NOT EXISTS seasons (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'setup',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  my_team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL -- the club run from the My Team hub
);

-- The My Team hub's saved lineup: the batting order and positions the user set for their club this
-- season. Each of its games starts from it, so the lineup is picked once rather than every game.
CREATE TABLE IF NOT EXISTS team_lineups (
  season_id     INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id     INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  batting_order INTEGER NOT NULL,  -- 1-9
  position      INTEGER NOT NULL,  -- 1-9
  PRIMARY KEY (season_id, team_id, batting_order)
);

CREATE TABLE IF NOT EXISTS season_teams (
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_id   INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  league    TEXT NOT NULL DEFAULT 'major', -- the league the team played this season in
  PRIMARY KEY (season_id, team_id)
);

-- --------------------------------------------------------------------------
-- The All-Star Game: a post-season exhibition, played once the championship is decided, between
-- two squads of the season's best performers and most improved players, picked by their captains.
-- Each squad flies a Pokémon drawn at random for the occasion. It is simulated whole and kept
-- here rather than in games, so it never touches standings, stats or player development.
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS allstar_games (
  season_id     INTEGER PRIMARY KEY REFERENCES seasons(id) ON DELETE CASCADE,
  away_name     TEXT NOT NULL,
  home_name     TEXT NOT NULL,
  away_score    INTEGER NOT NULL,
  home_score    INTEGER NOT NULL,
  innings       INTEGER NOT NULL,
  linescore     TEXT NOT NULL,      -- JSON { away: number[], home: number[] }
  highlights    TEXT NOT NULL,      -- JSON string[]
  mvp_player_id INTEGER REFERENCES players(id) ON DELETE SET NULL,
  away_pokemon  TEXT NOT NULL,
  away_element  TEXT NOT NULL,
  home_pokemon  TEXT NOT NULL,
  home_element  TEXT NOT NULL,
  played_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS allstar_players (
  season_id     INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  player_id     INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team_id       INTEGER REFERENCES teams(id) ON DELETE SET NULL, -- the club they played the season for
  squad         TEXT NOT NULL,      -- away | home
  captain       INTEGER NOT NULL DEFAULT 0,
  batting_order INTEGER NOT NULL,
  position      INTEGER NOT NULL,
  selection     TEXT NOT NULL DEFAULT 'performance', -- performance | improved: why they were picked
  value         REAL NOT NULL,      -- regular-season runs worth
  improvement   REAL NOT NULL DEFAULT 0, -- overall rating gained over the season
  ab INTEGER NOT NULL DEFAULT 0, h INTEGER NOT NULL DEFAULT 0, hr INTEGER NOT NULL DEFAULT 0,
  rbi INTEGER NOT NULL DEFAULT 0, bb INTEGER NOT NULL DEFAULT 0, k INTEGER NOT NULL DEFAULT 0,
  r INTEGER NOT NULL DEFAULT 0, tb INTEGER NOT NULL DEFAULT 0,
  outs INTEGER NOT NULL DEFAULT 0, runs_allowed INTEGER NOT NULL DEFAULT 0,
  hits_allowed INTEGER NOT NULL DEFAULT 0, pitch_k INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (season_id, player_id)
);

-- Potential stars: when a team is promoted, its top performer gets a 70% shot at the title.
-- One row per promoted team, whatever happened: awarded, missed (the roll failed), blocked (the
-- roster already had a star or potential star), or none (nobody on the roster played).
CREATE TABLE IF NOT EXISTS potential_awards (
  season_id  INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id  INTEGER REFERENCES players(id) ON DELETE SET NULL,
  outcome    TEXT NOT NULL,
  blocked_by INTEGER REFERENCES players(id) ON DELETE SET NULL,
  value      REAL,
  PRIMARY KEY (season_id, team_id)
);

CREATE TABLE IF NOT EXISTS games (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id      INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  away_team_id   INTEGER NOT NULL REFERENCES teams(id),
  home_team_id   INTEGER NOT NULL REFERENCES teams(id),
  round_type     TEXT NOT NULL DEFAULT 'regular',   -- regular | semifinal | championship
  series_id      TEXT,                              -- groups the games of a best-of-3
  series_game_no INTEGER,
  round_no       INTEGER NOT NULL DEFAULT 1,        -- scheduling round, for grouping the slate
  status         TEXT NOT NULL DEFAULT 'scheduled', -- scheduled | in_progress | final
  away_score     INTEGER NOT NULL DEFAULT 0,
  home_score     INTEGER NOT NULL DEFAULT 0,
  innings_played INTEGER NOT NULL DEFAULT 0,
  played_at      TEXT,
  effects_rolled INTEGER NOT NULL DEFAULT 0          -- buffs/debuffs rolled for this game yet?
);

CREATE INDEX IF NOT EXISTS idx_games_season ON games(season_id);

-- Buffs and debuffs (engine/effects.ts). A condition is picked up before a game and carried
-- for `duration` of the player's team's games, or the rest of the season when that is NULL.
CREATE TABLE IF NOT EXISTS player_effects (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id       INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  player_id       INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  effect          TEXT NOT NULL,
  duration        INTEGER,
  games_used      INTEGER NOT NULL DEFAULT 0,
  started_game_id INTEGER REFERENCES games(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_player_effects_player ON player_effects(player_id, season_id);

-- Which conditions each player carried into each game, so a finished game always shows what
-- shaped it.
CREATE TABLE IF NOT EXISTS game_effects (
  game_id   INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  effect_id INTEGER NOT NULL REFERENCES player_effects(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team_id   INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  game_no   INTEGER NOT NULL,
  PRIMARY KEY (game_id, effect_id)
);

CREATE TABLE IF NOT EXISTS game_lineups (
  game_id       INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id     INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  batting_order INTEGER NOT NULL,  -- 1-9
  position      INTEGER NOT NULL,  -- 1-9, traditional scorekeeping numbers
  PRIMARY KEY (game_id, team_id, batting_order)
);

CREATE TABLE IF NOT EXISTS at_bats (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id         INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,  -- order within the game
  inning          INTEGER NOT NULL,
  half            TEXT NOT NULL,     -- top | bottom
  batting_team_id INTEGER NOT NULL REFERENCES teams(id),
  batter_id       INTEGER NOT NULL REFERENCES players(id),
  pitcher_id      INTEGER REFERENCES players(id),
  order_slot      INTEGER NOT NULL,  -- 1-9
  balls           INTEGER NOT NULL DEFAULT 0,
  strikes         INTEGER NOT NULL DEFAULT 0,
  outcome         TEXT NOT NULL,
  fielders        TEXT,              -- "6-3", "8", ...
  rbi             INTEGER NOT NULL DEFAULT 0,
  outs_before     INTEGER NOT NULL DEFAULT 0,
  outs_recorded   INTEGER NOT NULL DEFAULT 0,
  runs_scored     INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_atbats_game ON at_bats(game_id, seq);
CREATE INDEX IF NOT EXISTS idx_atbats_batter ON at_bats(batter_id);
CREATE INDEX IF NOT EXISTS idx_atbats_pitcher ON at_bats(pitcher_id);

CREATE TABLE IF NOT EXISTS pitches (
  at_bat_id INTEGER NOT NULL REFERENCES at_bats(id) ON DELETE CASCADE,
  seq       INTEGER NOT NULL,
  kind      TEXT NOT NULL,  -- ball | strike | foul | in_play
  PRIMARY KEY (at_bat_id, seq)
);

CREATE TABLE IF NOT EXISTS runner_events (
  at_bat_id   INTEGER NOT NULL REFERENCES at_bats(id) ON DELETE CASCADE,
  runner_id   INTEGER NOT NULL REFERENCES players(id),
  from_base   INTEGER NOT NULL,  -- 0 = batter, 1-3 = on base
  to_base     INTEGER NOT NULL,  -- 1-3 = safe, 4 = scored, -1 = out
  scored      INTEGER NOT NULL DEFAULT 0,
  out_on_play INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_runner_events_atbat ON runner_events(at_bat_id);
CREATE INDEX IF NOT EXISTS idx_runner_events_runner ON runner_events(runner_id);

-- --------------------------------------------------------------------------
-- The offseason: teams release players into a recruit pool, then draft from it in
-- reverse order of how they finished. One offseason belongs to the season it follows.
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS offseasons (
  season_id INTEGER PRIMARY KEY REFERENCES seasons(id) ON DELETE CASCADE,
  phase     TEXT NOT NULL DEFAULT 'release',  -- release | draft | done
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every player movement, kept forever. A release has no to_team; a draft records where the
-- player came from, so the log reads as "Ada Vance: Dust Devils -> River Rats".
--
-- This is a record of what happened, not a source of truth for who is on a team today —
-- that is team_players. And it is emphatically not where stats come from: batting and
-- fielding lines are derived from the at-bats of games already played, so moving a player
-- between teams never rewrites their history.
CREATE TABLE IF NOT EXISTS roster_moves (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id    INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  player_id    INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL,           -- release | draft
  from_team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  to_team_id   INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  pick_no      INTEGER,                 -- overall pick number, drafts only
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_moves_season ON roster_moves(season_id, id);
CREATE INDEX IF NOT EXISTS idx_moves_player ON roster_moves(player_id);

-- Promotion and relegation: which teams changed leagues when a season's offseason opened.
CREATE TABLE IF NOT EXISTS league_moves (
  season_id   INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_id     INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  from_league TEXT NOT NULL,
  to_league   TEXT NOT NULL,
  PRIMARY KEY (season_id, team_id)
);

-- --------------------------------------------------------------------------
-- Player development: every rating nudge a finalized game handed out. Ratings themselves live
-- on the player row; this ledger exists so that un-finalizing a game (undo, reset) can take
-- back exactly what that game gave, and so the game page can show who grew. See
-- engine/development.ts for the rules.
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS rating_changes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  attribute  TEXT NOT NULL,
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_rating_changes_game ON rating_changes(game_id);

-- --------------------------------------------------------------------------
-- Stats are DERIVED, never stored. Every view below reads only from at-bats
-- belonging to games with status='final', which is what makes "finalizing a game
-- updates all the stats" true by construction: there are no totals to drift.
-- --------------------------------------------------------------------------

-- One row per at-bat in a finalized game, with the season it belongs to and the
-- classification flags the box score needs. Everything else builds on this.
CREATE VIEW IF NOT EXISTS v_final_ab AS
SELECT
  ab.*,
  g.season_id,
  g.round_type,
  g.home_team_id,
  g.away_team_id,
  CASE WHEN ab.outcome IN ('single','double','triple','homerun') THEN 1 ELSE 0 END AS is_hit,
  CASE WHEN ab.outcome IN ('walk','sacfly') THEN 0 ELSE 1 END                      AS is_ab,
  CASE WHEN ab.outcome = 'single'   THEN 1 ELSE 0 END AS is_1b,
  CASE WHEN ab.outcome = 'double'   THEN 1 ELSE 0 END AS is_2b,
  CASE WHEN ab.outcome = 'triple'   THEN 1 ELSE 0 END AS is_3b,
  CASE WHEN ab.outcome = 'homerun'  THEN 1 ELSE 0 END AS is_hr,
  CASE WHEN ab.outcome = 'walk'     THEN 1 ELSE 0 END AS is_bb,
  CASE WHEN ab.outcome = 'strikeout'THEN 1 ELSE 0 END AS is_k,
  CASE WHEN ab.outcome = 'sacfly'   THEN 1 ELSE 0 END AS is_sf
FROM at_bats ab
JOIN games g ON g.id = ab.game_id
WHERE g.status = 'final';

-- Batting: grouped per player per season. Career = sum across seasons.
CREATE VIEW IF NOT EXISTS v_batting AS
SELECT
  ab.batter_id                       AS player_id,
  ab.season_id                       AS season_id,
  ab.round_type                      AS round_type,
  COUNT(DISTINCT ab.game_id)         AS g,
  COUNT(*)                           AS pa,
  SUM(ab.is_ab)                      AS ab,
  SUM(ab.is_hit)                     AS h,
  SUM(ab.is_1b)                      AS singles,
  SUM(ab.is_2b)                      AS doubles,
  SUM(ab.is_3b)                      AS triples,
  SUM(ab.is_hr)                      AS hr,
  SUM(ab.rbi)                        AS rbi,
  SUM(ab.is_bb)                      AS bb,
  SUM(ab.is_k)                       AS k,
  SUM(ab.is_sf)                      AS sf,
  SUM(ab.is_1b + 2*ab.is_2b + 3*ab.is_3b + 4*ab.is_hr) AS tb
FROM v_final_ab ab
GROUP BY ab.batter_id, ab.season_id, ab.round_type;

-- Runs scored, which belong to the runner who crossed the plate, not the batter.
CREATE VIEW IF NOT EXISTS v_runs AS
SELECT
  re.runner_id      AS player_id,
  ab.season_id      AS season_id,
  ab.round_type     AS round_type,
  COUNT(*)          AS r
FROM runner_events re
JOIN v_final_ab ab ON ab.id = re.at_bat_id
WHERE re.scored = 1
GROUP BY re.runner_id, ab.season_id, ab.round_type;

-- Pitching: outs and runs are charged to whoever was on the mound for the at-bat.
CREATE VIEW IF NOT EXISTS v_pitching AS
SELECT
  ab.pitcher_id              AS player_id,
  ab.season_id               AS season_id,
  ab.round_type              AS round_type,
  COUNT(DISTINCT ab.game_id) AS g,
  SUM(ab.outs_recorded)      AS outs,
  SUM(ab.runs_scored)        AS r,
  SUM(ab.is_hit)             AS h,
  SUM(ab.is_k)               AS k,
  SUM(ab.is_bb)              AS bb,
  SUM(ab.is_hr)              AS hr
FROM v_final_ab ab
WHERE ab.pitcher_id IS NOT NULL
GROUP BY ab.pitcher_id, ab.season_id, ab.round_type;

-- Fielding: every fielded play in a finalized game, paired with the defensive lineup
-- that was on the field for it. Parsing the notation ("6-3" = assist to short, putout to
-- first) happens in TypeScript, where the notation rules already live — see stats.ts.
CREATE VIEW IF NOT EXISTS v_fielding_plays AS
SELECT
  ab.game_id,
  ab.season_id,
  ab.round_type,
  ab.outcome,
  ab.fielders,
  CASE WHEN ab.batting_team_id = ab.home_team_id
       THEN ab.away_team_id ELSE ab.home_team_id END AS defense_team_id
FROM v_final_ab ab
WHERE ab.fielders IS NOT NULL;
