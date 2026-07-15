import type { Player, Team } from '../../shared/types'
import { ROSTER_MAX } from '../../shared/types'
import { getDb, tx } from '../db'

export function listTeams(): Team[] {
  return getDb().prepare('SELECT * FROM teams ORDER BY name').all() as Team[]
}

export function getTeam(id: number): Team | undefined {
  return getDb().prepare('SELECT * FROM teams WHERE id = ?').get(id) as Team | undefined
}

export function createTeam(name: string, color: string): Team {
  const info = getDb().prepare('INSERT INTO teams (name, color) VALUES (?, ?)').run(name.trim(), color)
  return getTeam(Number(info.lastInsertRowid))!
}

export function updateTeam(id: number, name: string, color: string): Team {
  getDb().prepare('UPDATE teams SET name = ?, color = ? WHERE id = ?').run(name.trim(), color, id)
  return getTeam(id)!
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
