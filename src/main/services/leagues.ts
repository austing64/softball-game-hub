import type {
  League,
  LeagueMove,
  Player,
  PoolSummary,
  PotentialAward,
  PotentialOutcome,
  PromotionPlan
} from '../../shared/types'
import {
  POOL_VARIANCE,
  POTENTIAL_STAR_CHANCE,
  bubble,
  cutoffLine,
  majorShareOf,
  promotion,
  promotionSpots,
  seasonValue,
  sortIntoPools,
  topPerformer,
  worstPerformers,
  type SeasonLine
} from '../../shared/engine/leagues'
import { averageRating, isStar } from '../../shared/engine/ratings'
import { randomSeed, seeded } from '../../shared/engine/rng'
import type { RNG } from '../../shared/engine/simulate'
import { getDb, tx } from '../db'
import { hasTwoLeagues, regularSeasonComplete, standings } from './seasons'
import { battingStats, pitchingStats } from './stats'

/**
 * The service side of engine/leagues.ts: grading the player base into pools, and moving teams
 * between leagues at the end of a season.
 */

function teamShare(): number {
  const rows = getDb().prepare('SELECT league, COUNT(*) AS n FROM teams GROUP BY league').all() as {
    league: League
    n: number
  }[]
  const count = (l: League): number => rows.find((r) => r.league === l)?.n ?? 0
  return majorShareOf(count('major'), count('minor'))
}

/** Where the line falls today, and how the player base is currently graded around it. */
export function poolSummary(): PoolSummary {
  const players = getDb().prepare('SELECT * FROM players').all() as Player[]
  const majorShare = teamShare()
  const line = cutoffLine(players.map(averageRating), majorShare)
  return {
    line,
    variance: POOL_VARIANCE,
    majorShare,
    bubble: bubble(line),
    major: players.filter((p) => p.league === 'major').length,
    minor: players.filter((p) => p.league === 'minor').length,
    unsorted: players.filter((p) => p.league == null).length
  }
}

/**
 * Grade every player into the major or minor pool. The line comes from current ratings, so
 * players who developed over the season are judged on who they are now, and the scouting noise
 * is re-rolled each time.
 */
export function sortPlayers(seed = randomSeed()): PoolSummary {
  const players = getDb().prepare('SELECT * FROM players ORDER BY id').all() as Player[]
  const { grades } = sortIntoPools(players, teamShare(), seeded(seed))
  tx(() => {
    const set = getDb().prepare('UPDATE players SET league = ? WHERE id = ?')
    for (const g of grades) set.run(g.league, g.id)
  })
  return poolSummary()
}

/** The seed for a season's pre-season sort, so re-running an offseason sorts the same way. */
export function seasonSortSeed(seasonId: number): number {
  return (Math.imul(seasonId, 2654435761) + 0x1ea9) >>> 0
}

export function leagueMoves(seasonId: number): LeagueMove[] {
  return getDb()
    .prepare(
      `SELECT m.*, t.name AS team_name, t.color, t.element, t.pokemon
       FROM league_moves m JOIN teams t ON t.id = m.team_id
       WHERE m.season_id = ?
       ORDER BY m.to_league, t.name`
    )
    .all(seasonId) as LeagueMove[]
}

/**
 * Who goes up and who comes down at the end of a two-league season. Before the regular season
 * is done this is a projection off the current tables; once the offseason has started it is the
 * record of what actually happened. Null for a season with only one league.
 */
export function promotionPlan(seasonId: number): PromotionPlan | null {
  if (!hasTwoLeagues(seasonId)) return null

  const major = standings(seasonId, 'major')
  const minor = standings(seasonId, 'minor')
  const moves = leagueMoves(seasonId)

  if (moves.length > 0) {
    const moved = (to: League): Set<number> =>
      new Set(moves.filter((m) => m.to_league === to).map((m) => m.team_id))
    const up = moved('major')
    const down = moved('minor')
    return {
      spots: up.size,
      promoted: minor.filter((r) => up.has(r.team_id)),
      relegated: major.filter((r) => down.has(r.team_id)),
      settled: true,
      applied: true
    }
  }

  const { promoted, relegated } = promotion(major, minor)
  return {
    spots: promotionSpots(major.length, minor.length),
    promoted,
    relegated,
    settled: regularSeasonComplete(seasonId),
    applied: false
  }
}

/**
 * Carry out promotion and relegation. Runs once, when the season's offseason opens. Callers hold
 * the transaction.
 */
export function applyPromotion(seasonId: number): LeagueMove[] {
  const plan = promotionPlan(seasonId)
  if (!plan || plan.applied || plan.spots === 0) return leagueMoves(seasonId)
  if (!plan.settled) throw new Error('Promotion waits until every regular-season game is final.')

  const db = getDb()
  const setLeague = db.prepare('UPDATE teams SET league = ? WHERE id = ?')
  const record = db.prepare(
    'INSERT INTO league_moves (season_id, team_id, from_league, to_league) VALUES (?, ?, ?, ?)'
  )
  for (const t of plan.promoted) {
    setLeague.run('major', t.team_id)
    record.run(seasonId, t.team_id, 'minor', 'major')
  }
  for (const t of plan.relegated) {
    setLeague.run('minor', t.team_id)
    record.run(seasonId, t.team_id, 'major', 'minor')
  }
  return leagueMoves(seasonId)
}

// ---------------------------------------------------------------------------
// Potential stars
// ---------------------------------------------------------------------------

export function potentialAwards(seasonId: number): PotentialAward[] {
  return getDb()
    .prepare(
      `SELECT a.season_id, a.team_id, a.outcome, a.player_id, a.value, a.blocked_by,
              t.name AS team_name, t.color, t.element, t.pokemon,
              p.name AS player_name, p.sprite AS player_sprite,
              b.name AS blocked_by_name
       FROM potential_awards a
       JOIN teams t ON t.id = a.team_id
       LEFT JOIN players p ON p.id = a.player_id
       LEFT JOIN players b ON b.id = a.blocked_by
       WHERE a.season_id = ?
       ORDER BY t.name`
    )
    .all(seasonId) as PotentialAward[]
}

const line0 = (id: number): SeasonLine => ({ id, overall: 0, ab: 0, h: 0, bb: 0, tb: 0, outs: 0, runsAllowed: 0 })
const seasonValueOf = (l: SeasonLine, runsPerOut: number): number =>
  Math.round(seasonValue(l, runsPerOut) * 10) / 10

/** Every rostered player's season, for the top-performer pick, and the league's runs per out. */
function seasonLines(seasonId: number): { lines: Map<number, SeasonLine>; runsPerOut: number } {
  const lines = new Map<number, SeasonLine>()
  const line = (id: number): SeasonLine => {
    if (!lines.has(id)) lines.set(id, line0(id))
    return lines.get(id)!
  }
  for (const b of battingStats(seasonId)) {
    Object.assign(line(b.player_id), { ab: b.ab, h: b.h, bb: b.bb, tb: Math.round(b.slg * b.ab) })
  }
  let outs = 0
  let runs = 0
  for (const p of pitchingStats(seasonId)) {
    Object.assign(line(p.player_id), { outs: p.outs, runsAllowed: p.r })
    outs += p.outs
    runs += p.r
  }
  return { lines, runsPerOut: outs > 0 ? runs / outs : 0 }
}

/**
 * Each team's `n` weakest performers of a season on its current roster, worst first. What a
 * club cuts on its own in the offseason when nobody makes its cuts for it.
 */
export function worstPerformersByTeam(seasonId: number, teamIds: number[], n: number): Map<number, number[]> {
  const { lines, runsPerOut } = seasonLines(seasonId)
  const roster = getDb().prepare(
    'SELECT p.* FROM team_players tp JOIN players p ON p.id = tp.player_id WHERE tp.team_id = ? ORDER BY p.id'
  )
  const out = new Map<number, number[]>()
  for (const teamId of teamIds) {
    const players = roster.all(teamId) as Player[]
    const worst = worstPerformers(
      players.map((p) => ({ ...(lines.get(p.id) ?? line0(p.id)), overall: averageRating(p) })),
      runsPerOut,
      n
    )
    out.set(teamId, worst.map((l) => l.id))
  }
  return out
}

/** The seed for a season's potential-star rolls. */
export function potentialSeed(seasonId: number): number {
  return (seasonSortSeed(seasonId) ^ 0x5f3759df) >>> 0
}

/**
 * Name potential stars for the teams this season promoted. Each promoted team's top performer
 * gets a POTENTIAL_STAR_CHANCE roll, unless the roster already has a star or a potential star.
 * Runs once, right after promotion, before anyone is released. Callers hold the transaction.
 */
export function awardPotentialStars(seasonId: number, rng: RNG = seeded(potentialSeed(seasonId))): PotentialAward[] {
  const db = getDb()
  const done = db.prepare('SELECT COUNT(*) AS n FROM potential_awards WHERE season_id = ?').get(seasonId) as {
    n: number
  }
  if (done.n > 0) return potentialAwards(seasonId)

  const promoted = leagueMoves(seasonId).filter((m) => m.to_league === 'major')
  if (promoted.length === 0) return []

  const { lines, runsPerOut } = seasonLines(seasonId)
  const roster = db.prepare(
    'SELECT p.* FROM team_players tp JOIN players p ON p.id = tp.player_id WHERE tp.team_id = ? ORDER BY p.id'
  )
  const record = db.prepare(
    `INSERT INTO potential_awards (season_id, team_id, player_id, outcome, blocked_by, value)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
  const name = db.prepare('UPDATE players SET potential_star = 1 WHERE id = ?')

  for (const move of promoted) {
    const players = roster.all(move.team_id) as Player[]
    const top = topPerformer(
      players.map((p) => ({ ...(lines.get(p.id) ?? line0(p.id)), overall: averageRating(p) })),
      runsPerOut
    )
    const value = top ? seasonValueOf(top, runsPerOut) : null
    const holder =
      players.find((p) => isStar(p)) ?? players.find((p) => Boolean(p.potential_star)) ?? null

    let outcome: PotentialOutcome
    if (!top) outcome = 'none'
    else if (holder) outcome = 'blocked'
    else outcome = rng() < POTENTIAL_STAR_CHANCE ? 'awarded' : 'missed'

    if (outcome === 'awarded') name.run(top!.id)
    record.run(seasonId, move.team_id, top?.id ?? null, outcome, outcome === 'blocked' ? holder!.id : null, value)
  }
  return potentialAwards(seasonId)
}
