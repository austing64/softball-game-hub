import Database from 'better-sqlite3'
import { app } from 'electron'
import { randomUUID } from 'crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { NewRegion, Region, RegionCreated, RegionSummary, TeamIdentity } from '../../shared/types'
import { REGION_MAX_TEAMS, starterTeams, suggestRegionName } from '../../shared/engine/regions'
import { randomSeed, seeded } from '../../shared/engine/rng'
import { closeDb, dbPath, getDb, setDbFile, tx } from '../db'
import * as players from './players'
import * as teams from './teams'

/**
 * Regions: each one is a league universe of its own — its own teams, seasons, records and
 * player development — kept in its own save file under userData/regions. Exactly one is open at
 * a time, and every other service reads and writes whichever that is. The phone uses the same
 * handlers, so it always follows the region open on the desktop.
 *
 * regions.json lists them and remembers which was open last.
 */

interface RegionIndex {
  active: string | null
  regions: Region[]
}

let dir: string | null = null

/** Keep the regions somewhere else — the verification script uses a throwaway folder. */
export function setRegionsDir(path: string): void {
  dir = path
}

function regionsDir(): string {
  dir ??= join(app.getPath('userData'), 'regions')
  mkdirSync(dir, { recursive: true })
  return dir
}

const indexFile = (): string => join(regionsDir(), 'regions.json')
const regionFile = (id: string): string => join(regionsDir(), `${id}.db`)

function readIndex(): RegionIndex {
  try {
    const parsed = JSON.parse(readFileSync(indexFile(), 'utf8')) as Partial<RegionIndex>
    return { active: parsed.active ?? null, regions: Array.isArray(parsed.regions) ? parsed.regions : [] }
  } catch {
    return { active: null, regions: [] }
  }
}

function writeIndex(index: RegionIndex): void {
  // Write then swap, so a crash mid-write can't leave the list half-written.
  const tmp = `${indexFile()}.tmp`
  writeFileSync(tmp, JSON.stringify(index, null, 2))
  renameSync(tmp, indexFile())
}

function find(index: RegionIndex, id: string): Region {
  const region = index.regions.find((r) => r.id === id)
  if (!region) throw new Error(`No region ${id}`)
  return region
}

function checkName(index: RegionIndex, name: string, except?: string): string {
  const trimmed = String(name ?? '').trim()
  if (!trimmed) throw new Error('A region needs a name.')
  if (index.regions.some((r) => r.id !== except && r.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error(`There is already a region called ${trimmed}.`)
  }
  return trimmed
}

function newId(): string {
  return `region-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`
}

/** Move a save file, with SQLite's side files, to a new name. */
function moveSave(from: string, to: string): void {
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(from + suffix)) renameSync(from + suffix, to + suffix)
  }
}

function removeSave(path: string): void {
  for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true })
}

function tableCount(db: Database.Database, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
}

function hasData(path: string): boolean {
  try {
    const db = new Database(path, { fileMustExist: true })
    try {
      return tableCount(db, 'players') + tableCount(db, 'teams') > 0
    } finally {
      db.close()
    }
  } catch {
    return false
  }
}

/**
 * Open the region that was open last, at launch. A league saved before regions existed
 * (userData/league.db) becomes the first region, so nobody loses a league to the upgrade; an
 * empty one is left where it is.
 */
export function restore(legacy = join(app.getPath('userData'), 'league.db')): Region | null {
  const index = readIndex()
  if (index.regions.length === 0 && existsSync(legacy) && hasData(legacy)) {
    const region: Region = { id: newId(), name: 'Home Region', created_at: new Date().toISOString() }
    moveSave(legacy, regionFile(region.id))
    index.regions.push(region)
    index.active = region.id
    writeIndex(index)
  }
  const active = index.active ? index.regions.find((r) => r.id === index.active) : undefined
  if (!active || !existsSync(regionFile(active.id))) {
    setDbFile(null)
    return null
  }
  setDbFile(regionFile(active.id))
  getDb()
  return active
}

/** The open region, or null if none is. */
export function currentRegion(): Region | null {
  const index = readIndex()
  if (!index.active || dbPath() !== regionFile(index.active)) return null
  return index.regions.find((r) => r.id === index.active) ?? null
}

interface Counts {
  teams: number | null
  players: number | null
  seasons: number | null
  badges: TeamIdentity[]
}

function counts(db: Database.Database): Counts {
  return {
    teams: tableCount(db, 'teams'),
    players: tableCount(db, 'players'),
    seasons: tableCount(db, 'seasons'),
    badges: db.prepare('SELECT name, color, element, pokemon FROM teams ORDER BY id LIMIT 8').all() as TeamIdentity[]
  }
}

function regionCounts(id: string, active: boolean): Counts {
  try {
    if (active) return counts(getDb())
    const db = new Database(regionFile(id), { fileMustExist: true })
    try {
      return counts(db)
    } finally {
      db.close()
    }
  } catch {
    return { teams: null, players: null, seasons: null, badges: [] }
  }
}

export function listRegions(): RegionSummary[] {
  const current = currentRegion()
  return readIndex().regions.map((r) => {
    const active = r.id === current?.id
    return { ...r, active, ...regionCounts(r.id, active) }
  })
}

/** A name for the next region: a place from the Pokémon world no region has taken yet. */
export function suggestName(seed = randomSeed()): string {
  return suggestRegionName(
    readIndex().regions.map((r) => r.name),
    seeded(seed)
  )
}

export function openRegion(id: string): Region {
  const index = readIndex()
  const region = find(index, id)
  if (!existsSync(regionFile(id))) throw new Error(`${region.name}'s save file is missing.`)
  setDbFile(regionFile(id))
  getDb()
  index.active = id
  writeIndex(index)
  return region
}

/**
 * Make a region and open it. Every stock trainer joins at their base ratings, and if asked,
 * `teams` teams are made — of as many different types and Pokémon as there can be — and filled
 * from the trainers at random.
 */
export function createRegion(input: NewRegion, seed = randomSeed()): RegionCreated {
  const index = readIndex()
  const name = checkName(index, input.name)
  const count = Math.floor(Number(input.teams) || 0)
  if (count < 0 || count > REGION_MAX_TEAMS) {
    throw new Error(`A new region can have 0 to ${REGION_MAX_TEAMS} teams.`)
  }
  if (input.splitLeagues && count < 4) throw new Error('Two leagues need at least 4 teams — 2 in each.')

  const region: Region = { id: newId(), name, created_at: new Date().toISOString() }
  const file = regionFile(region.id)
  const previous = dbPath()
  const rng = seeded(seed)

  try {
    setDbFile(file)
    const added = players.seedTrainers().added
    tx(() => {
      for (const t of starterTeams(count, rng)) teams.createTeam(t.name, t.color, t.element, t.pokemon, 'major')
    })
    const { short } = count > 0 ? teams.autoCompleteRosters(Math.floor(rng() * 0xffffffff)) : { short: [] }
    if (input.splitLeagues) teams.autoSplitLeagues()

    index.regions.push(region)
    index.active = region.id
    writeIndex(index)
    return { region, players: added, teams: teams.listTeams().length, short }
  } catch (err) {
    // Leave things as they were: no half-made save, and the old region still open.
    closeDb()
    removeSave(file)
    setDbFile(previous)
    throw err
  }
}

export function renameRegion(id: string, name: string): Region {
  const index = readIndex()
  const region = find(index, id)
  region.name = checkName(index, name, id)
  writeIndex(index)
  return region
}

/** Delete a region and its save for good. Deleting the open one leaves no region open. */
export function deleteRegion(id: string): void {
  const index = readIndex()
  find(index, id)
  if (dbPath() === regionFile(id)) setDbFile(null)
  removeSave(regionFile(id))
  index.regions = index.regions.filter((r) => r.id !== id)
  if (index.active === id) index.active = null
  writeIndex(index)
}
