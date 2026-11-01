import type { AtBatFull, AttributeKey, RatingChange, Ratings } from '../../shared/types'
import { developGame, type GamePlayer } from '../../shared/engine/development'
import { ATTRIBUTE_KEYS, clampRating } from '../../shared/engine/ratings'
import { seeded } from '../../shared/engine/rng'
import { getDb } from '../db'

/**
 * Persisting player development (engine/development.ts). A game hands out its rating changes
 * the moment it goes final, and takes them back if it is ever un-finalized by an undo or a
 * reset — the rating_changes ledger is what makes that reversible.
 *
 * Callers run these inside the transaction that changes the game's status.
 */

const isAttribute = (key: string): key is AttributeKey => (ATTRIBUTE_KEYS as string[]).includes(key)

/** Roll and apply development for a game that has just gone final. Does nothing twice. */
export function applyDevelopment(gameId: number, atBats: AtBatFull[]): RatingChange[] {
  const db = getDb()
  const already = db.prepare('SELECT COUNT(*) AS n FROM rating_changes WHERE game_id = ?').get(gameId) as {
    n: number
  }
  if (already.n > 0) return gameRatingChanges(gameId)

  const players = (
    db
      .prepare(
        `SELECT gl.player_id, gl.team_id, gl.position,
                p.contact, p.power, p.eye, p.speed, p.fielding, p.arm, p.control, p.velocity,
                p.potential_star
         FROM game_lineups gl
         JOIN players p ON p.id = gl.player_id
         WHERE gl.game_id = ?`
      )
      .all(gameId) as (Ratings & {
      player_id: number
      team_id: number
      position: number
      potential_star: number
    })[]
  ).map(
    (row): GamePlayer => ({
      player_id: row.player_id,
      team_id: row.team_id,
      position: row.position,
      ratings: Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, row[k]])) as Ratings,
      potential: row.potential_star === 1
    })
  )

  // Seeded by the game, so the same game develops the same way if it is replayed.
  const changes = developGame(players, atBats, seeded((gameId * 2654435761 + atBats.length) >>> 0))

  const insert = db.prepare(
    'INSERT INTO rating_changes (game_id, player_id, attribute, delta, reason) VALUES (?, ?, ?, ?, ?)'
  )
  for (const c of changes) {
    if (!isAttribute(c.attribute)) continue
    db.prepare(`UPDATE players SET ${c.attribute} = ? WHERE id = ?`).run(
      clampRating(currentRating(c.player_id, c.attribute) + c.delta),
      c.player_id
    )
    insert.run(gameId, c.player_id, c.attribute, c.delta, c.reason)
  }

  return gameRatingChanges(gameId)
}

/** Take back everything a game handed out, for a game leaving 'final'. */
export function revertDevelopment(gameId: number): void {
  const db = getDb()
  const rows = db
    .prepare('SELECT player_id, attribute, delta FROM rating_changes WHERE game_id = ?')
    .all(gameId) as { player_id: number; attribute: string; delta: number }[]

  for (const r of rows) {
    if (!isAttribute(r.attribute)) continue
    db.prepare(`UPDATE players SET ${r.attribute} = ? WHERE id = ?`).run(
      clampRating(currentRating(r.player_id, r.attribute) - r.delta),
      r.player_id
    )
  }
  db.prepare('DELETE FROM rating_changes WHERE game_id = ?').run(gameId)
}

function currentRating(playerId: number, attribute: AttributeKey): number {
  const row = getDb().prepare(`SELECT ${attribute} AS v FROM players WHERE id = ?`).get(playerId) as
    | { v: number }
    | undefined
  return row?.v ?? 8
}

export function gameRatingChanges(gameId: number): RatingChange[] {
  return getDb()
    .prepare(
      `SELECT rc.game_id, rc.player_id, rc.attribute, rc.delta, rc.reason,
              p.name AS player_name, p.sprite AS player_sprite
       FROM rating_changes rc
       JOIN players p ON p.id = rc.player_id
       WHERE rc.game_id = ?
       ORDER BY rc.id`
    )
    .all(gameId) as RatingChange[]
}

/** A player's whole development history, newest first. */
export function playerRatingChanges(playerId: number): RatingChange[] {
  return getDb()
    .prepare(
      `SELECT rc.game_id, rc.player_id, rc.attribute, rc.delta, rc.reason
       FROM rating_changes rc
       WHERE rc.player_id = ?
       ORDER BY rc.id DESC`
    )
    .all(playerId) as RatingChange[]
}
