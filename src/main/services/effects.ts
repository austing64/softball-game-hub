import type { ActiveEffect, GameEffect } from '../../shared/types'
import { rollEffects } from '../../shared/engine/effects'
import { seeded } from '../../shared/engine/rng'
import { getDb, tx } from '../db'

/**
 * The service side of engine/effects.ts. Before a game's first pitch, everyone on both rosters
 * carries their ongoing conditions into it and may pick up new ones; each condition carried
 * uses up one of its games. What each player carried is kept per game, so a finished game
 * always shows what shaped it.
 */

/** A game's own seed for its rolls, so they don't depend on when it happens to be played. */
function effectSeed(gameId: number): number {
  return (Math.imul(gameId, 2246822519) ^ 0x5eed) >>> 0
}

interface EffectRow {
  id: number
  effect: string
  duration: number | null
  games_used: number
}

/** Conditions a player is still carrying in a season: season-long ones, or games left. */
function carried(seasonId: number, playerId: number): EffectRow[] {
  return getDb()
    .prepare(
      `SELECT id, effect, duration, games_used FROM player_effects
       WHERE season_id = ? AND player_id = ? AND (duration IS NULL OR games_used < duration)
       ORDER BY id`
    )
    .all(seasonId, playerId) as EffectRow[]
}

/**
 * Roll a game's buffs and debuffs, once, before it starts. Safe to call again: a game that has
 * had its roll keeps it, through undos and resets too.
 */
export function prepareGame(gameId: number): void {
  const game = getDb()
    .prepare('SELECT id, season_id, away_team_id, home_team_id, effects_rolled FROM games WHERE id = ?')
    .get(gameId) as
    | { id: number; season_id: number; away_team_id: number; home_team_id: number; effects_rolled: number }
    | undefined
  if (!game || game.effects_rolled) return

  const rng = seeded(effectSeed(gameId))
  tx(() => {
    const db = getDb()
    const roster = db
      .prepare('SELECT player_id, team_id FROM team_players WHERE team_id IN (?, ?) ORDER BY team_id, player_id')
      .all(game.away_team_id, game.home_team_id) as { player_id: number; team_id: number }[]
    const add = db.prepare(
      'INSERT INTO player_effects (season_id, player_id, effect, duration, started_game_id) VALUES (?, ?, ?, ?, ?)'
    )
    const use = db.prepare('UPDATE player_effects SET games_used = games_used + 1 WHERE id = ?')
    const log = db.prepare(
      'INSERT INTO game_effects (game_id, effect_id, player_id, team_id, game_no) VALUES (?, ?, ?, ?, ?)'
    )

    for (const { player_id, team_id } of roster) {
      const ongoing = carried(game.season_id, player_id)
      for (const fresh of rollEffects(
        ongoing.map((e) => e.effect),
        rng
      )) {
        add.run(game.season_id, player_id, fresh.key, fresh.duration, gameId)
      }
      for (const e of carried(game.season_id, player_id)) {
        use.run(e.id)
        log.run(gameId, e.id, player_id, team_id, e.games_used + 1)
      }
    }
    db.prepare('UPDATE games SET effects_rolled = 1 WHERE id = ?').run(gameId)
  })
}

/** What everyone carried into a game, by team, then player. */
export function gameEffects(gameId: number): GameEffect[] {
  return getDb()
    .prepare(
      `SELECT ge.game_id, ge.player_id, p.name AS player_name, p.sprite AS player_sprite, ge.team_id,
              pe.effect, pe.duration, ge.game_no
       FROM game_effects ge
       JOIN player_effects pe ON pe.id = ge.effect_id
       JOIN players p ON p.id = ge.player_id
       WHERE ge.game_id = ?
       ORDER BY ge.team_id, p.name, pe.id`
    )
    .all(gameId) as GameEffect[]
}

/**
 * The game page asks for a game's conditions as it opens. A game whose lineups are both set is
 * about to start, so that is the moment to roll them; a finished game just shows what it had.
 */
export function gameEffectsForPage(gameId: number): GameEffect[] {
  const game = getDb().prepare('SELECT status FROM games WHERE id = ?').get(gameId) as { status: string } | undefined
  if (game && game.status !== 'final') {
    const set = getDb()
      .prepare('SELECT COUNT(*) AS n FROM game_lineups WHERE game_id = ?')
      .get(gameId) as { n: number }
    if (set.n === 18) prepareGame(gameId)
  }
  return gameEffects(gameId)
}

/** Each player's conditions in a game, as effect keys. */
export function effectKeys(gameId: number): Map<number, string[]> {
  const map = new Map<number, string[]>()
  for (const e of gameEffects(gameId)) map.set(e.player_id, [...(map.get(e.player_id) ?? []), e.effect])
  return map
}

/** Everyone's conditions still running in one season, by player. */
export function seasonEffects(seasonId: number): Map<number, ActiveEffect[]> {
  const rows = getDb()
    .prepare(
      `SELECT player_id, effect, duration, games_used, season_id FROM player_effects
       WHERE season_id = ? AND (duration IS NULL OR games_used < duration)
       ORDER BY player_id, id`
    )
    .all(seasonId) as ActiveEffect[]
  const map = new Map<number, ActiveEffect[]>()
  for (const r of rows) map.set(r.player_id, [...(map.get(r.player_id) ?? []), r])
  return map
}

/** The conditions players are carrying now, in seasons still being played. */
export function activeEffects(playerId?: number): ActiveEffect[] {
  return getDb()
    .prepare(
      `SELECT pe.player_id, pe.effect, pe.duration, pe.games_used, pe.season_id
       FROM player_effects pe
       JOIN seasons s ON s.id = pe.season_id
       WHERE s.status != 'complete'
         AND (pe.duration IS NULL OR pe.games_used < pe.duration)
         AND (? IS NULL OR pe.player_id = ?)
       ORDER BY pe.player_id, pe.id`
    )
    .all(playerId ?? null, playerId ?? null) as ActiveEffect[]
}
