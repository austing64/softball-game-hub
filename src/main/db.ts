import Database from 'better-sqlite3'
import schemaSql from './schema.sql?raw'
import { defaultTeamIdentity } from '../shared/engine/pokemon'

let db: Database.Database | null = null
let file: string | null = null

/**
 * Point the database at a file: the open region's save (services/regions.ts), or a throwaway
 * one for the verification script. null closes it, and every call then fails until a region
 * is opened.
 */
export function setDbFile(path: string | null): void {
  closeDb()
  file = path
}

function resolveFile(): string {
  if (file) return file
  throw new Error('No region is open. Open or create one on the Regions page.')
}

export function getDb(): Database.Database {
  if (db) return db

  db = new Database(resolveFile())
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  // The stats views hold no data, so they are rebuilt from the current schema on every start —
  // CREATE VIEW IF NOT EXISTS would otherwise keep an older build's definition forever.
  db.exec(
    ['v_batting', 'v_runs', 'v_pitching', 'v_fielding_plays', 'v_final_ab']
      .map((v) => `DROP VIEW IF EXISTS ${v};`)
      .join('\n')
  )
  // A short-lived first cut of the All-Star tables (a mid-season game) is replaced outright:
  // it has no Pokémon columns to migrate into.
  const allStarColumns = db.prepare('PRAGMA table_info(allstar_games)').all() as { name: string }[]
  if (allStarColumns.length > 0 && !allStarColumns.some((c) => c.name === 'away_pokemon')) {
    db.exec('DROP TABLE IF EXISTS allstar_players; DROP TABLE IF EXISTS allstar_games;')
  }
  // The schema is inlined into the bundle at build time, so it is always present —
  // there is no schema.sql on disk to find in a packaged app.
  db.exec(schemaSql)
  migrate(db)

  return db
}

/**
 * Bring a database made by an older build up to date. CREATE TABLE IF NOT EXISTS leaves an
 * existing table alone, so a column added to schema.sql later has to be added here as well.
 */
function migrate(database: Database.Database): void {
  const columns = database.prepare('PRAGMA table_info(players)').all() as { name: string }[]
  if (!columns.some((c) => c.name === 'sprite')) {
    database.exec('ALTER TABLE players ADD COLUMN sprite TEXT')
  }
  if (!columns.some((c) => c.name === 'league')) {
    database.exec('ALTER TABLE players ADD COLUMN league TEXT')
  }
  if (!columns.some((c) => c.name === 'potential_star')) {
    database.exec('ALTER TABLE players ADD COLUMN potential_star INTEGER NOT NULL DEFAULT 0')
  }
  database.exec('CREATE INDEX IF NOT EXISTS idx_players_sprite ON players(sprite)')

  const teamColumns = database.prepare('PRAGMA table_info(teams)').all() as { name: string }[]
  if (!teamColumns.some((c) => c.name === 'element')) {
    database.exec("ALTER TABLE teams ADD COLUMN element TEXT NOT NULL DEFAULT 'normal'")
  }
  if (!teamColumns.some((c) => c.name === 'pokemon')) {
    database.exec('ALTER TABLE teams ADD COLUMN pokemon TEXT')
    // Teams from before team identities get a Pokémon picked from their name, so every
    // badge has a face. They can change it on the Teams page.
    const teams = database.prepare('SELECT id, name FROM teams').all() as { id: number; name: string }[]
    const set = database.prepare('UPDATE teams SET pokemon = ?, element = ? WHERE id = ?')
    for (const t of teams) {
      const identity = defaultTeamIdentity(t.name)
      set.run(identity.pokemon, identity.element, t.id)
    }
  }
  // Leagues arrived later still. Everyone who played before then played in one league, the majors.
  if (!teamColumns.some((c) => c.name === 'league')) {
    database.exec("ALTER TABLE teams ADD COLUMN league TEXT NOT NULL DEFAULT 'major'")
  }
  const seasonTeamColumns = database.prepare('PRAGMA table_info(season_teams)').all() as { name: string }[]
  if (!seasonTeamColumns.some((c) => c.name === 'league')) {
    database.exec("ALTER TABLE season_teams ADD COLUMN league TEXT NOT NULL DEFAULT 'major'")
  }
  const gameColumns = database.prepare('PRAGMA table_info(games)').all() as { name: string }[]
  if (!gameColumns.some((c) => c.name === 'effects_rolled')) {
    // Games played before buffs and debuffs existed had none, and get none after the fact.
    database.exec('ALTER TABLE games ADD COLUMN effects_rolled INTEGER NOT NULL DEFAULT 0')
    database.exec("UPDATE games SET effects_rolled = 1 WHERE status != 'scheduled'")
  }
  const seasonColumns = database.prepare('PRAGMA table_info(seasons)').all() as { name: string }[]
  if (!seasonColumns.some((c) => c.name === 'my_team_id')) {
    database.exec('ALTER TABLE seasons ADD COLUMN my_team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL')
  }
}

export function closeDb(): void {
  db?.close()
  db = null
}

/** The open save file, or null with no region open. */
export function dbPath(): string | null {
  return file
}

/** Run a set of writes as one transaction — used wherever a single user action
 *  touches several tables (persisting an at-bat, generating a schedule, finalizing). */
export function tx<T>(fn: () => T): T {
  const database = getDb()
  return database.transaction(fn)()
}
