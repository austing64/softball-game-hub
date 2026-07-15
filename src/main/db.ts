import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import schemaSql from './schema.sql?raw'

let db: Database.Database | null = null
let file: string | null = null

/**
 * Point the database at a specific file, instead of the one in userData.
 * The verification script uses this to run against a throwaway database.
 * Must be called before the first getDb().
 */
export function setDbFile(path: string): void {
  closeDb()
  file = path
}

function resolveFile(): string {
  if (file) return file
  file = join(app.getPath('userData'), 'league.db')
  return file
}

export function getDb(): Database.Database {
  if (db) return db

  db = new Database(resolveFile())
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  // The schema is inlined into the bundle at build time, so it is always present —
  // there is no schema.sql on disk to find in a packaged app.
  db.exec(schemaSql)

  return db
}

export function closeDb(): void {
  db?.close()
  db = null
}

export function dbPath(): string {
  return resolveFile()
}

/** Run a set of writes as one transaction — used wherever a single user action
 *  touches several tables (persisting an at-bat, generating a schedule, finalizing). */
export function tx<T>(fn: () => T): T {
  const database = getDb()
  return database.transaction(fn)()
}
