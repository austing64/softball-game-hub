import type { League, Player, RosterFillResult, Team, TeamElement } from '../../shared/types'
import { isElement } from '../../shared/engine/pokemon'
import { averageRating } from '../../shared/engine/ratings'
import { fillRosters } from '../../shared/engine/roster'
import { randomSeed, seeded } from '../../shared/engine/rng'
import { LEAGUES, ROSTER_MAX, ROSTER_MIN } from '../../shared/types'
import { getDb, tx } from '../db'

export function listTeams(): Team[] {
  return getDb().prepare('SELECT * FROM teams ORDER BY name').all() as Team[]
}

export function getTeam(id: number): Team | undefined {
  return getDb().prepare('SELECT * FROM teams WHERE id = ?').get(id) as Team | undefined
}

export function createTeam(
  name: string,
  color: string,
  element: TeamElement = 'normal',
  pokemon: string | null = null,
  league: League = 'major'
): Team {
  const info = getDb()
    .prepare('INSERT INTO teams (name, color, element, pokemon, league) VALUES (?, ?, ?, ?, ?)')
    .run(name.trim(), color, checkElement(element), pokemon || null, checkLeague(league))
  return getTeam(Number(info.lastInsertRowid))!
}

export function updateTeam(
  id: number,
  name: string,
  color: string,
  element?: TeamElement,
  pokemon?: string | null
): Team {
  const current = getTeam(id)
  if (!current) throw new Error(`No team ${id}`)
  getDb()
    .prepare('UPDATE teams SET name = ?, color = ?, element = ?, pokemon = ? WHERE id = ?')
    .run(
      name.trim(),
      color,
      checkElement(element ?? current.element),
      pokemon === undefined ? current.pokemon : pokemon || null,
      id
    )
  return getTeam(id)!
}

function checkLeague(league: unknown): League {
  if (!LEAGUES.includes(league as League)) throw new Error(`Unknown league: ${String(league)}`)
  return league as League
}

/**
 * Move a team to the other league. This sets where it plays from the next season on; a season
 * already under way keeps the leagues it started with.
 */
export function setLeague(id: number, league: League): Team {
  if (!getTeam(id)) throw new Error(`No team ${id}`)
  getDb().prepare('UPDATE teams SET league = ? WHERE id = ?').run(checkLeague(league), id)
  return getTeam(id)!
}

/**
 * Split every team into two leagues by roster strength: the stronger half plays in the majors
 * and the rest in the minors. With an odd count, the extra team goes to the majors.
 */
export function autoSplitLeagues(): Team[] {
  const teams = listTeams()
  if (teams.length < 4) throw new Error('Two leagues need at least 4 teams — 2 in each.')

  const strength = (teamId: number): number => {
    const roster = getRoster(teamId)
    return roster.length === 0 ? 0 : roster.reduce((s, p) => s + averageRating(p), 0) / roster.length
  }
  const ranked = teams
    .map((t) => ({ id: t.id, strength: strength(t.id) }))
    .sort((a, b) => b.strength - a.strength || a.id - b.id)
  const majors = Math.ceil(ranked.length / 2)

  tx(() => {
    const set = getDb().prepare('UPDATE teams SET league = ? WHERE id = ?')
    ranked.forEach((t, i) => set.run(i < majors ? 'major' : 'minor', t.id))
  })
  return listTeams()
}

function checkElement(element: unknown): TeamElement {
  if (!isElement(element)) throw new Error(`Unknown element: ${String(element)}`)
  return element
}

export function deleteTeam(id: number): void {
  const played = getDb().prepare('SELECT COUNT(*) AS n FROM games WHERE home_team_id = ? OR away_team_id = ?').get(id, id) as {
    n: number
  }
  if (played.n > 0) {
    throw new Error('This team is on a season schedule and cannot be deleted. Delete the season first.')
  }
  getDb().prepare('DELETE FROM teams WHERE id = ?').run(id)
}

export function getRoster(teamId: number): Player[] {
  return getDb()
    .prepare(
      `SELECT p.* FROM players p
       JOIN team_players tp ON tp.player_id = p.id
       WHERE tp.team_id = ?
       ORDER BY p.name`
    )
    .all(teamId) as Player[]
}

/** Replace a team's roster wholesale — the roster editor sends the full list. */
export function setRoster(teamId: number, playerIds: number[]): Player[] {
  // A roster over the cap could not be brought back into line by the offseason draft, which
  // only ever adds players. Reject it here rather than let it become unfixable.
  if (playerIds.length > ROSTER_MAX) {
    throw new Error(`A roster can hold at most ${ROSTER_MAX} players, got ${playerIds.length}`)
  }

  return tx(() => {
    const db = getDb()
    db.prepare('DELETE FROM team_players WHERE team_id = ?').run(teamId)
    const ins = db.prepare('INSERT INTO team_players (team_id, player_id) VALUES (?, ?)')
    for (const pid of playerIds) ins.run(teamId, pid)
    return getRoster(teamId)
  })
}

/** Everyone not on any team. */
function freeAgents(): Player[] {
  return getDb()
    .prepare('SELECT p.* FROM players p WHERE NOT EXISTS (SELECT 1 FROM team_players tp WHERE tp.player_id = p.id)')
    .all() as Player[]
}

/**
 * A roster built around the players the manager ticked: they stay, and free agents fill the
 * rest up to ROSTER_MAX at random. Nothing is saved; the roster editor shows it to be saved or
 * re-rolled. The seed is fresh each call, so asking again gives a different roster.
 */
export function suggestRoster(teamId: number, keepIds: number[], seed = randomSeed()): number[] {
  if (keepIds.length > ROSTER_MAX) {
    throw new Error(`A roster can hold at most ${ROSTER_MAX} players, got ${keepIds.length}`)
  }
  const byId = new Map((getDb().prepare('SELECT * FROM players').all() as Player[]).map((p) => [p.id, p]))
  const kept = keepIds.map((id) => byId.get(id)).filter((p): p is Player => p !== undefined)
  const filled = fillRosters([{ team_id: teamId, kept }], freeAgents(), ROSTER_MAX, seeded(seed))
  return filled.get(teamId)!.map((p) => p.id)
}

/**
 * Top up every team under ROSTER_MAX from the free agents, keeping everyone already on a roster.
 * The shortest rosters draw first, so when free agents are scarce every team still gets to nine
 * before any gets to ten.
 */
export function autoCompleteRosters(seed = randomSeed()): RosterFillResult {
  const teams = listTeams()
  const open = teams
    .map((t) => ({ team_id: t.id, kept: getRoster(t.id) }))
    .filter((t) => t.kept.length < ROSTER_MAX)
  const filled = fillRosters(open, freeAgents(), ROSTER_MAX, seeded(seed))

  let added = 0
  tx(() => {
    const ins = getDb().prepare('INSERT INTO team_players (team_id, player_id) VALUES (?, ?)')
    for (const t of open) {
      const kept = new Set(t.kept.map((p) => p.id))
      for (const p of filled.get(t.team_id)!) {
        if (kept.has(p.id)) continue
        ins.run(t.team_id, p.id)
        added++
      }
    }
  })

  const short = teams
    .map((t) => ({ team_id: t.id, team_name: t.name, size: getRoster(t.id).length }))
    .filter((t) => t.size < ROSTER_MIN)
  return { added, short }
}

/** Which team (if any) each player already belongs to, so the roster editor can warn. */
export function playerTeamMap(): Record<number, number> {
  const rows = getDb().prepare('SELECT player_id, team_id FROM team_players').all() as {
    player_id: number
    team_id: number
  }[]
  const map: Record<number, number> = {}
  for (const r of rows) map[r.player_id] = r.team_id
  return map
}
