import type {
  AtBatFull,
  BoxBattingLine,
  BoxPitchingLine,
  BoxScore,
  GameState,
  GameWithTeams,
  LineupInput,
  LineupSlot,
  OutcomeKind,
  Pitch,
  Player,
  PlayByPlayEntry,
  Ratings,
  RunnerEvent,
  SimStep
} from '../../shared/types'
import { lineScore, rulesFor } from '../../shared/engine/state'
import { replayState } from '../../shared/engine/replay'
import { randomSeed, seeded } from '../../shared/engine/rng'
import {
  simulateHalfInning,
  simulatePA,
  simulateToEnd,
  type SimContext,
  type SimLineup,
  type SimPA
} from '../../shared/engine/simulate'
import { getDb, tx } from '../db'
import { applyDevelopment, revertDevelopment } from './development'
import { effectKeys, prepareGame } from './effects'
import { advancePlayoffs } from './seasons'
import { getRoster } from './teams'
import { buildLineup } from '../../shared/engine/lineup'
import { applyEffects } from '../../shared/engine/effects'
import { maybePlayAllStarGame } from './allstar'

/** A plate appearance ready to be persisted. Simulation and manual scoring produce
 *  the identical shape — see engine/simulate.ts — so they store identically. */
export type PlateAppearance = SimPA

const GAME_COLUMNS = `
  g.*,
  a.name  AS away_team_name,
  a.color AS away_team_color,
  h.name  AS home_team_name,
  h.color AS home_team_color,
  a.element AS away_team_element,
  h.element AS home_team_element,
  a.pokemon AS away_team_pokemon,
  h.pokemon AS home_team_pokemon
`

export function getGame(gameId: number): GameWithTeams | undefined {
  return getDb()
    .prepare(
      `SELECT ${GAME_COLUMNS}
       FROM games g
       JOIN teams a ON a.id = g.away_team_id
       JOIN teams h ON h.id = g.home_team_id
       WHERE g.id = ?`
    )
    .get(gameId) as GameWithTeams | undefined
}

function requireGame(gameId: number): GameWithTeams {
  const game = getGame(gameId)
  if (!game) throw new Error(`No such game: ${gameId}`)
  return game
}

// ---------------------------------------------------------------------------
// Lineups
// ---------------------------------------------------------------------------

export function getLineup(gameId: number, teamId: number): LineupSlot[] {
  return getDb()
    .prepare(
      `SELECT gl.*, p.name AS player_name, p.sprite AS player_sprite
       FROM game_lineups gl
       JOIN players p ON p.id = gl.player_id
       WHERE gl.game_id = ? AND gl.team_id = ?
       ORDER BY gl.batting_order`
    )
    .all(gameId, teamId) as LineupSlot[]
}

export function getLineups(gameId: number): { away: LineupSlot[]; home: LineupSlot[] } {
  const game = requireGame(gameId)
  return {
    away: getLineup(gameId, game.away_team_id),
    home: getLineup(gameId, game.home_team_id)
  }
}

/**
 * Replace a team's lineup for a game. Rejected once the game has started, because the
 * at-bat ledger references batting-order slots that would no longer mean the same thing.
 */
export function setLineup(gameId: number, teamId: number, slots: LineupInput[]): LineupSlot[] {
  validateSlots(slots)

  if (atBatCount(gameId) > 0) {
    throw new Error('Cannot change the lineup once the game has started')
  }

  return tx(() => {
    const db = getDb()
    db.prepare('DELETE FROM game_lineups WHERE game_id = ? AND team_id = ?').run(gameId, teamId)
    const insert = db.prepare(
      `INSERT INTO game_lineups (game_id, team_id, player_id, batting_order, position)
       VALUES (?, ?, ?, ?, ?)`
    )
    for (const s of slots) {
      insert.run(gameId, teamId, s.player_id, s.batting_order, s.position)
    }
    return getLineup(gameId, teamId)
  })
}

/** Nine slots, batting 1-9, each position once, nobody twice. Throws on the first problem. */
export function validateSlots(slots: LineupInput[]): void {
  if (slots.length !== 9) throw new Error(`A lineup needs 9 slots, got ${slots.length}`)

  const orders = new Set(slots.map((s) => s.batting_order))
  const positions = new Set(slots.map((s) => s.position))
  const players = new Set(slots.map((s) => s.player_id))
  const inRange = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 9
  if (orders.size !== 9 || !slots.every((s) => inRange(s.batting_order))) {
    throw new Error('Batting order slots must be 1-9 with no duplicates')
  }
  if (positions.size !== 9 || !slots.every((s) => inRange(s.position))) {
    throw new Error('Each of the 9 fielding positions must be filled exactly once')
  }
  if (players.size !== 9) throw new Error('A player cannot occupy two lineup slots')
}

/**
 * The team's saved season lineup (see team_lineups), if it still fits the roster. A player who
 * has left the club since it was saved makes it stale, and then there is nothing to use.
 */
export function savedLineup(seasonId: number, teamId: number): LineupInput[] | null {
  const rows = getDb()
    .prepare(
      `SELECT player_id, batting_order, position FROM team_lineups
       WHERE season_id = ? AND team_id = ? ORDER BY batting_order`
    )
    .all(seasonId, teamId) as LineupInput[]
  if (rows.length !== 9) return null
  const onRoster = new Set(getRoster(teamId).map((p) => p.id))
  return rows.every((r) => onRoster.has(r.player_id)) ? rows : null
}

/**
 * Make sure a team has a lineup for a game before it starts: the saved season lineup if the
 * team has one, otherwise the automatic one. A lineup already set for the game is left alone.
 */
export function ensureLineup(gameId: number, teamId: number): void {
  if (getLineup(gameId, teamId).length === 9) return
  const game = requireGame(gameId)
  const saved = savedLineup(game.season_id, teamId)
  if (saved) setLineup(gameId, teamId, saved)
  else autoLineup(gameId, teamId)
}

/**
 * A reasonable default lineup from the team's roster: the best fielder at each position,
 * then batting order by overall offensive rating. The user is expected to tweak it.
 */
export function autoLineup(gameId: number, teamId: number): LineupSlot[] {
  const roster = getRoster(teamId)
  if (roster.length < 9) {
    throw new Error(`Team needs at least 9 players to field a lineup, has ${roster.length}`)
  }
  return setLineup(
    gameId,
    teamId,
    buildLineup(roster).map((a) => ({
      player_id: a.player.id,
      batting_order: a.batting_order,
      position: a.position
    }))
  )
}

// ---------------------------------------------------------------------------
// The at-bat ledger
// ---------------------------------------------------------------------------

function atBatCount(gameId: number): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM at_bats WHERE game_id = ?').get(gameId) as {
    n: number
  }
  return row.n
}

export function listAtBats(gameId: number): AtBatFull[] {
  const db = getDb()
  const atBats = db
    .prepare('SELECT * FROM at_bats WHERE game_id = ? ORDER BY seq')
    .all(gameId) as AtBatFull[]

  if (atBats.length === 0) return []

  const pitchRows = db
    .prepare(
      `SELECT p.* FROM pitches p
       JOIN at_bats ab ON ab.id = p.at_bat_id
       WHERE ab.game_id = ? ORDER BY p.at_bat_id, p.seq`
    )
    .all(gameId) as ({ at_bat_id: number } & Pitch)[]

  const runnerRows = db
    .prepare(
      `SELECT re.* FROM runner_events re
       JOIN at_bats ab ON ab.id = re.at_bat_id
       WHERE ab.game_id = ?`
    )
    .all(gameId) as ({ at_bat_id: number } & Omit<RunnerEvent, 'scored' | 'out_on_play'> & {
    scored: number
    out_on_play: number
  })[]

  const byId = new Map<number, AtBatFull>()
  for (const ab of atBats) {
    ab.pitches = []
    ab.runners = []
    byId.set(ab.id, ab)
  }
  for (const p of pitchRows) {
    byId.get(p.at_bat_id)?.pitches.push({ seq: p.seq, kind: p.kind })
  }
  for (const r of runnerRows) {
    byId.get(r.at_bat_id)?.runners.push({
      runner_id: r.runner_id,
      from_base: r.from_base,
      to_base: r.to_base,
      // SQLite has no boolean type, so these come back as 0/1.
      scored: !!r.scored,
      out_on_play: !!r.out_on_play
    })
  }

  return atBats
}

/** Maps a player to the batting-order slot they occupy in this game, for replay. */
function orderSlotLookup(gameId: number): (playerId: number) => number {
  const rows = getDb()
    .prepare('SELECT player_id, batting_order FROM game_lineups WHERE game_id = ?')
    .all(gameId) as { player_id: number; batting_order: number }[]
  const map = new Map(rows.map((r) => [r.player_id, r.batting_order]))
  return (playerId: number) => map.get(playerId) ?? 0
}

/** The live state of a game, rebuilt from its at-bats. */
export function gameState(gameId: number): GameState {
  const game = requireGame(gameId)
  return replayState(listAtBats(gameId), rulesFor(game.round_type), orderSlotLookup(gameId))
}

function insertPA(gameId: number, seq: number, pa: PlateAppearance): number {
  const db = getDb()
  const info = db
    .prepare(
      `INSERT INTO at_bats
         (game_id, seq, inning, half, batting_team_id, batter_id, pitcher_id, order_slot,
          balls, strikes, outcome, fielders, rbi, outs_before, outs_recorded, runs_scored)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      gameId,
      seq,
      pa.inning,
      pa.half,
      pa.batting_team_id,
      pa.batter_id,
      pa.pitcher_id,
      pa.order_slot,
      pa.balls,
      pa.strikes,
      pa.outcome,
      pa.fielders,
      pa.rbi,
      pa.outs_before,
      pa.outs_recorded,
      pa.runs_scored
    )

  const atBatId = Number(info.lastInsertRowid)

  const insertPitch = db.prepare('INSERT INTO pitches (at_bat_id, seq, kind) VALUES (?, ?, ?)')
  for (const p of pa.pitches) insertPitch.run(atBatId, p.seq, p.kind)

  const insertRunner = db.prepare(
    `INSERT INTO runner_events (at_bat_id, runner_id, from_base, to_base, scored, out_on_play)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
  for (const r of pa.runners) {
    insertRunner.run(atBatId, r.runner_id, r.from_base, r.to_base, r.scored ? 1 : 0, r.out_on_play ? 1 : 0)
  }

  return atBatId
}

/**
 * Recompute the game row from its at-bats. Score, innings and status are never
 * incremented in place — they are always derived from the ledger, so an undo or a
 * correction can't leave the game row out of step with the plays that produced it.
 *
 * Flipping a game to 'final' is what publishes its at-bats into the stats views
 * (see the note at the top of schema.sql), so this is also where playoff series advance.
 */
function syncGame(gameId: number): GameWithTeams {
  const game = requireGame(gameId)
  const rules = rulesFor(game.round_type)
  const atBats = listAtBats(gameId)
  const state = replayState(atBats, rules, orderSlotLookup(gameId))

  const status = atBats.length === 0 ? 'scheduled' : state.isOver ? 'final' : 'in_progress'
  const inningsPlayed = atBats.reduce((max, ab) => Math.max(max, ab.inning), 0)
  const wasFinal = game.status === 'final'

  getDb()
    .prepare(
      `UPDATE games
         SET away_score = ?, home_score = ?, innings_played = ?, status = ?,
             played_at = CASE WHEN ? = 'final' THEN COALESCE(played_at, datetime('now')) ELSE NULL END
       WHERE id = ?`
    )
    .run(state.awayScore, state.homeScore, inningsPlayed, status, status, gameId)

  // Going final hands out player development; leaving final (an undo, a reset) takes it back.
  if (status === 'final' && !wasFinal) applyDevelopment(gameId, atBats)
  if (status !== 'final' && wasFinal) revertDevelopment(gameId)

  // A playoff game going final may decide a series and create the next round; the game that
  // decides the championship brings on the All-Star Game.
  if (status === 'final' && !wasFinal && game.round_type !== 'regular') {
    advancePlayoffs(game.season_id)
    maybePlayAllStarGame(game.season_id)
  }

  return requireGame(gameId)
}

/** Persist one completed plate appearance. This is the manual-scoring entry point. */
export function recordAtBat(gameId: number, pa: PlateAppearance): GameWithTeams {
  return tx(() => {
    const game = requireGame(gameId)
    if (game.status === 'final') throw new Error('Cannot score a game that is already final')
    prepareGame(gameId)
    insertPA(gameId, atBatCount(gameId) + 1, pa)
    return syncGame(gameId)
  })
}

/** Undo the last plate appearance. Pitches and runner events cascade with it. */
export function undoAtBat(gameId: number): GameWithTeams {
  return tx(() => {
    const db = getDb()
    const last = db
      .prepare('SELECT id FROM at_bats WHERE game_id = ? ORDER BY seq DESC LIMIT 1')
      .get(gameId) as { id: number } | undefined
    if (last) db.prepare('DELETE FROM at_bats WHERE id = ?').run(last.id)
    return syncGame(gameId)
  })
}

/** Wipe every play from a game and set it back to scheduled. Lineups are kept. */
export function resetGame(gameId: number): GameWithTeams {
  return tx(() => {
    getDb().prepare('DELETE FROM at_bats WHERE game_id = ?').run(gameId)
    return syncGame(gameId)
  })
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

/**
 * Build the engine's view of a game: both lineups, with each player's ratings attached — as
 * they stand today, with any buffs and debuffs they carried into the game on top.
 */
function simContext(gameId: number, seed?: number | null): SimContext {
  const game = requireGame(gameId)
  prepareGame(gameId)
  const effects = effectKeys(gameId)
  const build = (teamId: number): SimLineup => {
    const slots = getDb()
      .prepare(
        `SELECT gl.player_id, gl.batting_order, gl.position,
                p.contact, p.power, p.eye, p.speed, p.fielding, p.arm, p.control, p.velocity
         FROM game_lineups gl
         JOIN players p ON p.id = gl.player_id
         WHERE gl.game_id = ? AND gl.team_id = ?
         ORDER BY gl.batting_order`
      )
      .all(gameId, teamId) as (Ratings & {
      player_id: number
      batting_order: number
      position: number
    })[]

    if (slots.length !== 9) {
      throw new Error(`Team ${teamId} has no lineup set for game ${gameId}`)
    }

    return {
      team_id: teamId,
      slots: slots.map((s) => ({
        player_id: s.player_id,
        order_slot: s.batting_order,
        position: s.position,
        ratings: applyEffects(
          {
            contact: s.contact,
            power: s.power,
            eye: s.eye,
            speed: s.speed,
            fielding: s.fielding,
            arm: s.arm,
            control: s.control,
            velocity: s.velocity
          },
          effects.get(s.player_id) ?? []
        )
      }))
    }
  }

  // No seed (or a null one, as a phone's request can send) means a fresh roll of the dice.
  return { away: build(game.away_team_id), home: build(game.home_team_id), rng: seeded(seed ?? randomSeed()) }
}

function persistPAs(gameId: number, pas: PlateAppearance[]): void {
  let seq = atBatCount(gameId)
  for (const pa of pas) insertPA(gameId, ++seq, pa)
}

/**
 * Simulate the rest of the game and persist every plate appearance, leaving the game final.
 * Works on a game already in progress too — it picks up from the current state.
 */
export function simulateGame(gameId: number, seed?: number | null): GameWithTeams {
  return tx(() => {
    const game = requireGame(gameId)
    if (game.status === 'final') throw new Error('Game is already final')

    const ctx = simContext(gameId, seed)
    const { pas } = simulateToEnd(gameState(gameId), rulesFor(game.round_type), ctx)
    persistPAs(gameId, pas)
    return syncGame(gameId)
  })
}

/**
 * Simulate and persist a single plate appearance. Autoplay calls this once per batter and
 * animates the result, so every play it shows is already saved — pausing or leaving mid-game
 * loses nothing.
 */
export function simulateNextPA(gameId: number, seed?: number | null): SimStep {
  return tx(() => {
    const game = requireGame(gameId)
    if (game.status === 'final') throw new Error('Game is already final')

    const ctx = simContext(gameId, seed)
    const before = gameState(gameId)
    const { state: after, pa } = simulatePA(before, rulesFor(game.round_type), ctx)
    persistPAs(gameId, [pa])
    return { pa, before, after, game: syncGame(gameId) }
  })
}

/** Simulate just the current half-inning — the "sim to next break" button. */
export function simulateHalf(gameId: number, seed?: number | null): GameWithTeams {
  return tx(() => {
    const game = requireGame(gameId)
    if (game.status === 'final') throw new Error('Game is already final')

    const ctx = simContext(gameId, seed)
    const { pas } = simulateHalfInning(gameState(gameId), rulesFor(game.round_type), ctx)
    persistPAs(gameId, pas)
    return syncGame(gameId)
  })
}

/**
 * Simulate every unplayed game in a season, so the user can skip ahead.
 *
 * Playoff games are created lazily — finalizing game 2 of a series is what creates game 3,
 * and a series that ends 2-0 never creates one at all. So we can't take a snapshot of the
 * schedule up front and walk it; we have to ask for the next unplayed game each time round,
 * after the previous one has had its chance to extend the bracket.
 */
export function simulateRemaining(seasonId: number): number {
  const nextPending = (): number | undefined =>
    (
      getDb()
        .prepare(
          `SELECT id FROM games
           WHERE season_id = ? AND status != 'final'
           ORDER BY round_no, id LIMIT 1`
        )
        .get(seasonId) as { id: number } | undefined
    )?.id

  let played = 0
  // A full season is 12 games plus at most 7 playoff games; the cap is only here so a bug
  // in the bracket logic can't spin forever.
  for (let guard = 0; guard < 200; guard++) {
    const gameId = nextPending()
    if (gameId === undefined) break

    const game = requireGame(gameId)
    ensureLineup(gameId, game.away_team_id)
    ensureLineup(gameId, game.home_team_id)
    simulateGame(gameId)
    played++
  }
  return played
}

/**
 * Simulate the unplayed games of one round. Regular-season rounds span both leagues — they share
 * round numbers — so a round is the whole slate. Games involving `skipTeam` are left for the
 * user to play. Playoff "rounds" (100, 200) create their later games lazily, so like
 * simulateRemaining this asks for the next pending game each time instead of taking a snapshot.
 * Returns the ids of the games it played.
 */
export function simulateRound(seasonId: number, roundNo: number, skipTeam?: number): number[] {
  const skip = skipTeam ?? -1
  const nextPending = (): number | undefined =>
    (
      getDb()
        .prepare(
          `SELECT id FROM games
           WHERE season_id = ? AND round_no = ? AND status != 'final'
             AND away_team_id != ? AND home_team_id != ?
           ORDER BY id LIMIT 1`
        )
        .get(seasonId, roundNo, skip, skip) as { id: number } | undefined
    )?.id

  const played: number[] = []
  for (let guard = 0; guard < 100; guard++) {
    const gameId = nextPending()
    if (gameId === undefined) break
    const game = requireGame(gameId)
    ensureLineup(gameId, game.away_team_id)
    ensureLineup(gameId, game.home_team_id)
    simulateGame(gameId)
    played.push(gameId)
  }
  return played
}

// ---------------------------------------------------------------------------
// Box score
// ---------------------------------------------------------------------------

const HITS: OutcomeKind[] = ['single', 'double', 'triple', 'homerun']
/** Walks and sac flies are plate appearances but not official at-bats. */
const NOT_AT_BATS: OutcomeKind[] = ['walk', 'sacfly']

export function boxScore(gameId: number): BoxScore {
  const game = requireGame(gameId)
  const atBats = listAtBats(gameId)
  const rules = rulesFor(game.round_type)
  const lineups = getLineups(gameId)

  const battingFor = (teamId: number): BoxBattingLine[] => {
    const lineup = teamId === game.away_team_id ? lineups.away : lineups.home
    return lineup.map((slot) => {
      const mine = atBats.filter((ab) => ab.batter_id === slot.player_id)
      return {
        player_id: slot.player_id,
        player_name: slot.player_name ?? `#${slot.player_id}`,
        order_slot: slot.batting_order,
        position: slot.position,
        ab: mine.filter((ab) => !NOT_AT_BATS.includes(ab.outcome)).length,
        // A run belongs to whoever crossed the plate, not to the batter who drove them in.
        r: atBats.reduce(
          (n, ab) => n + ab.runners.filter((e) => e.runner_id === slot.player_id && e.scored).length,
          0
        ),
        h: mine.filter((ab) => HITS.includes(ab.outcome)).length,
        rbi: mine.reduce((n, ab) => n + ab.rbi, 0),
        bb: mine.filter((ab) => ab.outcome === 'walk').length,
        k: mine.filter((ab) => ab.outcome === 'strikeout').length
      }
    })
  }

  const pitchingFor = (teamId: number): BoxPitchingLine[] => {
    const lineup = teamId === game.away_team_id ? lineups.away : lineups.home
    const pitchers = lineup.filter((slot) => atBats.some((ab) => ab.pitcher_id === slot.player_id))
    return pitchers.map((slot) => {
      const mine = atBats.filter((ab) => ab.pitcher_id === slot.player_id)
      return {
        player_id: slot.player_id,
        player_name: slot.player_name ?? `#${slot.player_id}`,
        outs: mine.reduce((n, ab) => n + ab.outs_recorded, 0),
        h: mine.filter((ab) => HITS.includes(ab.outcome)).length,
        r: mine.reduce((n, ab) => n + ab.runs_scored, 0),
        bb: mine.filter((ab) => ab.outcome === 'walk').length,
        k: mine.filter((ab) => ab.outcome === 'strikeout').length,
        hr: mine.filter((ab) => ab.outcome === 'homerun').length
      }
    })
  }

  const hitsBy = (teamId: number): number =>
    atBats.filter((ab) => ab.batting_team_id === teamId && HITS.includes(ab.outcome)).length

  // An error is charged to the defense, so it belongs to the team that was NOT batting.
  const errorsBy = (teamId: number): number =>
    atBats.filter((ab) => ab.batting_team_id !== teamId && ab.outcome === 'error').length

  return {
    game,
    line: lineScore(atBats, rules.innings),
    totals: {
      away: { r: game.away_score, h: hitsBy(game.away_team_id), e: errorsBy(game.away_team_id) },
      home: { r: game.home_score, h: hitsBy(game.home_team_id), e: errorsBy(game.home_team_id) }
    },
    batting: { away: battingFor(game.away_team_id), home: battingFor(game.home_team_id) },
    pitching: { away: pitchingFor(game.away_team_id), home: pitchingFor(game.home_team_id) }
  }
}

/** Every play in the game, newest first — the play-by-play feed. */
export function playByPlay(gameId: number): PlayByPlayEntry[] {
  const players = new Map(
    (
      getDb().prepare('SELECT id, name, sprite FROM players').all() as {
        id: number
        name: string
        sprite: string | null
      }[]
    ).map((p) => [p.id, p])
  )
  return listAtBats(gameId)
    .map((ab) => ({
      ...ab,
      batter_name: players.get(ab.batter_id)?.name ?? `#${ab.batter_id}`,
      batter_sprite: players.get(ab.batter_id)?.sprite ?? null
    }))
    .reverse()
}
