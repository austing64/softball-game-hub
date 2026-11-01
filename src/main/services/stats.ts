import type {
  BattingStats,
  FieldingStats,
  OutcomeKind,
  PitchingStats,
  PlayerStatLines,
  StatPhase,
  TeamRecord
} from '../../shared/types'
import { creditPlay } from '../../shared/engine/outcomes'
import { REGULATION_INNINGS } from '../../shared/engine/state'
import { getDb } from '../db'

/**
 * Every function here reads from the views in schema.sql, which only see at-bats belonging
 * to games with status='final'. Nothing is stored or incremented, so finalizing a game
 * updates every stat below by construction — there are no totals that can drift.
 *
 * Pass a seasonId to scope to one season, or null for career totals across every season, and a
 * phase to count only regular-season or only playoff games.
 */
export type Scope = number | null

/** SQL for "this row's round_type belongs to @phase". */
const inPhase = (column: string): string =>
  `(@phase = 'all' OR (@phase = 'regular') = (${column} = 'regular'))`

function div(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0
}

function round(value: number, places: number): number {
  const f = 10 ** places
  return Math.round(value * f) / f
}

/** Innings pitched in the traditional notation, where 6.2 means six innings and two outs. */
export function formatIP(outs: number): string {
  return `${Math.floor(outs / 3)}.${outs % 3}`
}

// ---------------------------------------------------------------------------
// Batting
// ---------------------------------------------------------------------------

interface BattingRow {
  player_id: number
  player_name: string
  g: number
  pa: number
  ab: number
  h: number
  singles: number
  doubles: number
  triples: number
  hr: number
  rbi: number
  bb: number
  k: number
  sf: number
  tb: number
  r: number
}

export function battingStats(seasonId: Scope = null, phase: StatPhase = 'all'): BattingStats[] {
  const rows = getDb()
    .prepare(
      `SELECT
         b.player_id,
         p.name          AS player_name,
         SUM(b.g)        AS g,
         SUM(b.pa)       AS pa,
         SUM(b.ab)       AS ab,
         SUM(b.h)        AS h,
         SUM(b.singles)  AS singles,
         SUM(b.doubles)  AS doubles,
         SUM(b.triples)  AS triples,
         SUM(b.hr)       AS hr,
         SUM(b.rbi)      AS rbi,
         SUM(b.bb)       AS bb,
         SUM(b.k)        AS k,
         SUM(b.sf)       AS sf,
         SUM(b.tb)       AS tb,
         COALESCE(r.r, 0) AS r
       FROM v_batting b
       JOIN players p ON p.id = b.player_id
       LEFT JOIN (
         SELECT player_id, SUM(r) AS r
         FROM v_runs
         WHERE (@season IS NULL OR season_id = @season) AND ${inPhase('round_type')}
         GROUP BY player_id
       ) r ON r.player_id = b.player_id
       WHERE (@season IS NULL OR b.season_id = @season) AND ${inPhase('b.round_type')}
       GROUP BY b.player_id
       ORDER BY p.name`
    )
    .all({ season: seasonId, phase }) as BattingRow[]

  return rows.map((row) => {
    const avg = div(row.h, row.ab)
    // A sac fly is not an at-bat, but it still costs you on-base percentage.
    const obp = div(row.h + row.bb, row.ab + row.bb + row.sf)
    const slg = div(row.tb, row.ab)
    return {
      player_id: row.player_id,
      player_name: row.player_name,
      g: row.g,
      pa: row.pa,
      ab: row.ab,
      r: row.r,
      h: row.h,
      singles: row.singles,
      doubles: row.doubles,
      triples: row.triples,
      hr: row.hr,
      rbi: row.rbi,
      bb: row.bb,
      k: row.k,
      sf: row.sf,
      tb: row.tb,
      avg: round(avg, 3),
      obp: round(obp, 3),
      slg: round(slg, 3),
      ops: round(obp + slg, 3)
    }
  })
}

// ---------------------------------------------------------------------------
// Pitching
// ---------------------------------------------------------------------------

interface PitchingRow {
  player_id: number
  player_name: string
  g: number
  outs: number
  r: number
  h: number
  k: number
  bb: number
  hr: number
}

/**
 * Each pitcher's decisions and complete games. A side's pitcher of record is whoever recorded
 * the most outs for it (the first to pitch, on a tie); the winning side's takes the win, the
 * losing side's the loss.
 */
function decisions(
  seasonId: Scope,
  phase: StatPhase
): Map<number, { w: number; l: number; cg: number; sho: number }> {
  const rows = getDb()
    .prepare(
      `SELECT ab.game_id, ab.pitcher_id,
              CASE WHEN ab.batting_team_id = ab.home_team_id THEN 'away' ELSE 'home' END AS side,
              SUM(ab.outs_recorded) AS outs, SUM(ab.runs_scored) AS runs, MIN(ab.seq) AS first,
              g.home_score, g.away_score
       FROM v_final_ab ab
       JOIN games g ON g.id = ab.game_id
       WHERE ab.pitcher_id IS NOT NULL
         AND (@season IS NULL OR ab.season_id = @season) AND ${inPhase('ab.round_type')}
       GROUP BY ab.game_id, ab.pitcher_id, side`
    )
    .all({ season: seasonId, phase }) as {
    game_id: number
    pitcher_id: number
    side: 'home' | 'away'
    outs: number
    runs: number
    first: number
    home_score: number
    away_score: number
  }[]

  const sides = new Map<string, typeof rows>()
  for (const r of rows) {
    const key = `${r.game_id}:${r.side}`
    sides.set(key, [...(sides.get(key) ?? []), r])
  }

  const out = new Map<number, { w: number; l: number; cg: number; sho: number }>()
  const bump = (id: number, k: 'w' | 'l' | 'cg' | 'sho'): void => {
    if (!out.has(id)) out.set(id, { w: 0, l: 0, cg: 0, sho: 0 })
    out.get(id)![k]++
  }
  for (const pitchers of sides.values()) {
    const { side, home_score, away_score } = pitchers[0]
    const ofRecord = [...pitchers].sort((a, b) => b.outs - a.outs || a.first - b.first)[0]
    const mine = side === 'home' ? home_score : away_score
    const theirs = side === 'home' ? away_score : home_score
    if (mine > theirs) bump(ofRecord.pitcher_id, 'w')
    if (mine < theirs) bump(ofRecord.pitcher_id, 'l')
    if (pitchers.length === 1) {
      bump(ofRecord.pitcher_id, 'cg')
      if (theirs === 0) bump(ofRecord.pitcher_id, 'sho')
    }
  }
  return out
}

export function pitchingStats(seasonId: Scope = null, phase: StatPhase = 'all'): PitchingStats[] {
  const decided = decisions(seasonId, phase)
  const rows = getDb()
    .prepare(
      `SELECT
         t.player_id,
         p.name       AS player_name,
         SUM(t.g)     AS g,
         SUM(t.outs)  AS outs,
         SUM(t.r)     AS r,
         SUM(t.h)     AS h,
         SUM(t.k)     AS k,
         SUM(t.bb)    AS bb,
         SUM(t.hr)    AS hr
       FROM v_pitching t
       JOIN players p ON p.id = t.player_id
       WHERE (@season IS NULL OR t.season_id = @season) AND ${inPhase('t.round_type')}
       GROUP BY t.player_id
       ORDER BY p.name`
    )
    .all({ season: seasonId, phase }) as PitchingRow[]

  return rows.map((row) => {
    const ip = row.outs / 3
    // We don't distinguish earned from unearned runs, so this is really runs allowed per
    // game — and a game here is seven innings, not nine.
    const era = div(row.r * REGULATION_INNINGS, ip)
    return {
      player_id: row.player_id,
      player_name: row.player_name,
      g: row.g,
      outs: row.outs,
      ip: round(ip, 2),
      r: row.r,
      h: row.h,
      k: row.k,
      bb: row.bb,
      hr: row.hr,
      era: round(era, 2),
      whip: round(div(row.h + row.bb, ip), 2),
      ...(decided.get(row.player_id) ?? { w: 0, l: 0, cg: 0, sho: 0 })
    }
  })
}

// ---------------------------------------------------------------------------
// Fielding
// ---------------------------------------------------------------------------

interface FieldingPlayRow {
  game_id: number
  season_id: number
  outcome: OutcomeKind
  fielders: string
  defense_team_id: number
}

/**
 * Fielding is credited by position: the notation says the ball went to 6, so whoever was
 * playing shortstop for that team in that game gets the credit. Putouts on strikeouts are
 * not counted — the catcher's are conventional, and the ball is never actually fielded.
 */
export function fieldingStats(seasonId: Scope = null, phase: StatPhase = 'all'): FieldingStats[] {
  const db = getDb()

  const plays = db
    .prepare(
      `SELECT game_id, season_id, outcome, fielders, defense_team_id
       FROM v_fielding_plays
       WHERE (@season IS NULL OR season_id = @season) AND ${inPhase('round_type')}`
    )
    .all({ season: seasonId, phase }) as FieldingPlayRow[]

  // Who was standing at each position, for every team in every finalized game.
  const lineupRows = db
    .prepare(
      `SELECT gl.game_id, gl.team_id, gl.position, gl.player_id, p.name AS player_name
       FROM game_lineups gl
       JOIN games g   ON g.id = gl.game_id
       JOIN players p ON p.id = gl.player_id
       WHERE g.status = 'final' AND (@season IS NULL OR g.season_id = @season) AND ${inPhase('g.round_type')}`
    )
    .all({ season: seasonId, phase }) as {
    game_id: number
    team_id: number
    position: number
    player_id: number
    player_name: string
  }[]

  const atPosition = new Map<string, { player_id: number; player_name: string }>()
  const games = new Map<number, Set<number>>()
  const names = new Map<number, string>()

  for (const row of lineupRows) {
    atPosition.set(`${row.game_id}:${row.team_id}:${row.position}`, row)
    names.set(row.player_id, row.player_name)
    if (!games.has(row.player_id)) games.set(row.player_id, new Set())
    games.get(row.player_id)!.add(row.game_id)
  }

  const tally = new Map<number, { po: number; a: number; e: number }>()
  const bump = (playerId: number, key: 'po' | 'a' | 'e'): void => {
    if (!tally.has(playerId)) tally.set(playerId, { po: 0, a: 0, e: 0 })
    tally.get(playerId)![key]++
  }
  const playerAt = (play: FieldingPlayRow, position: number): number | null =>
    atPosition.get(`${play.game_id}:${play.defense_team_id}:${position}`)?.player_id ?? null

  for (const play of plays) {
    const credit = creditPlay(play.outcome, play.fielders)

    if (credit.putout !== null) {
      const id = playerAt(play, credit.putout)
      if (id !== null) bump(id, 'po')
    }
    for (const position of credit.assists) {
      const id = playerAt(play, position)
      if (id !== null) bump(id, 'a')
    }
    if (credit.error !== null) {
      const id = playerAt(play, credit.error)
      if (id !== null) bump(id, 'e')
    }
  }

  // Everyone who took the field appears, even if no ball was hit to them.
  return [...games.keys()]
    .map((playerId) => {
      const t = tally.get(playerId) ?? { po: 0, a: 0, e: 0 }
      const chances = t.po + t.a + t.e
      return {
        player_id: playerId,
        player_name: names.get(playerId) ?? `#${playerId}`,
        g: games.get(playerId)?.size ?? 0,
        po: t.po,
        a: t.a,
        e: t.e,
        fpct: round(div(t.po + t.a, chances), 3)
      }
    })
    .sort((a, b) => a.player_name.localeCompare(b.player_name))
}

// ---------------------------------------------------------------------------
// Franchise history
// ---------------------------------------------------------------------------

/** One player's lines for a scope (a season, or null for career). Null where they have none. */
export function playerStats(playerId: number, seasonId: Scope, phase: StatPhase = 'all'): PlayerStatLines {
  return {
    batting: battingStats(seasonId, phase).find((r) => r.player_id === playerId) ?? null,
    pitching: pitchingStats(seasonId, phase).find((r) => r.player_id === playerId) ?? null,
    fielding: fieldingStats(seasonId, phase).find((r) => r.player_id === playerId) ?? null
  }
}

/** All-time team records across every season, plus championships won. */
export function teamRecords(): TeamRecord[] {
  return getDb()
    .prepare(
      `WITH results AS (
         SELECT home_team_id AS team_id, home_score AS rs, away_score AS ra FROM games WHERE status = 'final'
         UNION ALL
         SELECT away_team_id AS team_id, away_score AS rs, home_score AS ra FROM games WHERE status = 'final'
       ),
       titles AS (
         SELECT CASE WHEN home_score > away_score THEN home_team_id ELSE away_team_id END AS team_id,
                COUNT(*) AS titles
         FROM games
         WHERE status = 'final' AND round_type = 'championship' AND home_score != away_score
         GROUP BY team_id
       )
       SELECT
         tm.id                                           AS team_id,
         tm.name                                         AS team_name,
         tm.color                                        AS color,
         tm.element                                      AS element,
         tm.pokemon                                      AS pokemon,
         COALESCE(SUM(CASE WHEN r.rs > r.ra THEN 1 ELSE 0 END), 0) AS w,
         COALESCE(SUM(CASE WHEN r.rs < r.ra THEN 1 ELSE 0 END), 0) AS l,
         COALESCE(SUM(CASE WHEN r.rs = r.ra THEN 1 ELSE 0 END), 0) AS t,
         COALESCE(SUM(r.rs), 0)                          AS rs,
         COALESCE(SUM(r.ra), 0)                          AS ra,
         COALESCE(MAX(ti.titles), 0)                     AS titles
       FROM teams tm
       LEFT JOIN results r  ON r.team_id = tm.id
       LEFT JOIN titles ti  ON ti.team_id = tm.id
       GROUP BY tm.id
       ORDER BY titles DESC, w DESC, tm.name`
    )
    .all() as TeamRecord[]
}

/** The top N players by a batting stat — the league leaderboards. */
export function battingLeaders(
  seasonId: Scope,
  key: keyof BattingStats,
  limit = 10,
  minPA = 0
): BattingStats[] {
  return battingStats(seasonId)
    .filter((s) => s.pa >= minPA)
    .sort((a, b) => Number(b[key]) - Number(a[key]))
    .slice(0, limit)
}
