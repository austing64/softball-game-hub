import type { League, Ratings, StandingZone } from '../types'
import { averageRating } from './ratings'
import type { RNG } from './simulate'

/**
 * Major and minor leagues.
 *
 * Teams: every team plays in one league. A season schedules each league on its own, and when it
 * ends the best of the minors swap places with the worst of the majors.
 *
 * Players: before each offseason the whole player base is graded into a major pool and a minor
 * pool, and teams draft from their own league's pool. The grade is a cutoff line in overall
 * rating, seen through ±12% of scouting noise. A clear star is always major-grade and a clear
 * scrub is always minor-grade, but anyone near the line can land on either side. So a player
 * having a good year can get called up before their numbers say so.
 */

/** How far either way scouting can misjudge a player's overall: ±12%. */
export const POOL_VARIANCE = 0.12

/** Teams that swap leagues each season, at most: the top three minors for the bottom three majors. */
export const PROMOTION_SPOTS = 3

/** Where the line falls when there aren't two leagues of teams to size it by: the median. */
export const DEFAULT_MAJOR_SHARE = 0.5

/**
 * What fraction of the player base should grade as major-league. The pools are sized like the
 * leagues that draw from them, so eight major teams and four minor teams put the line at the
 * top two-thirds. With only one league in use, the line sits at the median.
 */
export function majorShareOf(majorTeams: number, minorTeams: number): number {
  if (majorTeams <= 0 || minorTeams <= 0) return DEFAULT_MAJOR_SHARE
  return majorTeams / (majorTeams + minorTeams)
}

/**
 * The cutoff line: the overall that splits off the top `majorShare` of players. It sits halfway
 * between the last player above the line and the first one below it.
 */
export function cutoffLine(overalls: number[], majorShare: number): number {
  if (overalls.length === 0) return 0
  const sorted = [...overalls].sort((a, b) => b - a)
  const k = Math.min(sorted.length - 1, Math.max(0, Math.round(sorted.length * majorShare) - 1))
  const next = sorted[k + 1] ?? sorted[k]
  return (sorted[k] + next) / 2
}

/**
 * The band in which scouting can put a player on either side of the line. Above it a player
 * always grades major; below it, always minor.
 */
export function bubble(line: number, variance = POOL_VARIANCE): [number, number] {
  return [line / (1 + variance), line / (1 - variance)]
}

/** How one player came out of the sort. */
export interface PoolGrade {
  id: number
  overall: number
  /** The overall as the scouts saw it, after the noise. This is what gets compared to the line. */
  scouted: number
  league: League
}

/**
 * Grade a player base into the two pools. Each player draws their scouting noise from `rng` in
 * the order given, so the same players, seed and order always sort the same way.
 */
export function sortIntoPools<T extends Ratings & { id: number }>(
  players: T[],
  majorShare: number,
  rng: RNG,
  variance = POOL_VARIANCE
): { line: number; grades: PoolGrade[] } {
  const line = cutoffLine(players.map(averageRating), majorShare)
  const grades = players.map((p): PoolGrade => {
    const overall = averageRating(p)
    const scouted = overall * (1 + (rng() * 2 - 1) * variance)
    return { id: p.id, overall, scouted, league: scouted >= line ? 'major' : 'minor' }
  })
  return { line, grades }
}

/**
 * How many teams swap leagues. Normally three each way, but never more than half of either
 * league. Otherwise a three-team minor league would simply trade places with the majors' bottom
 * three every year.
 */
export function promotionSpots(majorTeams: number, minorTeams: number): number {
  return Math.max(0, Math.min(PROMOTION_SPOTS, Math.floor(majorTeams / 2), Math.floor(minorTeams / 2)))
}

/**
 * Given each league's final table, best first: the minors' top `n` go up and the majors' bottom
 * `n` come down. The swap keeps both leagues the same size.
 */
export function promotion<T>(majorTable: T[], minorTable: T[]): { promoted: T[]; relegated: T[] } {
  const n = promotionSpots(majorTable.length, minorTable.length)
  return {
    promoted: minorTable.slice(0, n),
    relegated: n === 0 ? [] : majorTable.slice(-n)
  }
}

/** How many teams make the playoffs, from the league whose title they decide. */
export const PLAYOFF_TEAMS = 4

/**
 * Which zone a place in a table falls in. `index` is 0-based. Promotion and relegation only
 * apply with two leagues (spots > 0); the playoff places only in the league that has playoffs.
 * Promotion and relegation take precedence — they are what the hub warns about.
 */
export function standingZone(
  index: number,
  size: number,
  league: League,
  spots: number,
  playoffLeague: League | null
): StandingZone {
  if (spots > 0 && league === 'minor' && index < spots) return 'promotion'
  if (spots > 0 && league === 'major' && index >= size - spots) return 'relegation'
  if (league === playoffLeague && size >= PLAYOFF_TEAMS && index < PLAYOFF_TEAMS) return 'playoff'
  return 'safe'
}

// ---------------------------------------------------------------------------
// Potential stars
// ---------------------------------------------------------------------------

/**
 * When a team is promoted, its best player from the season just played gets a 70% shot at being
 * named a potential star. A potential star develops at double the normal rate (see
 * engine/development.ts). A team that already has a star or a potential star on its roster
 * doesn't get another.
 */
export const POTENTIAL_STAR_CHANCE = 0.7

/** One player's season, as the potential-star pick sees it. Zeros for a side of the game they didn't play. */
export interface SeasonLine {
  id: number
  overall: number
  ab: number
  h: number
  bb: number
  /** Total bases. */
  tb: number
  /** Outs recorded as a pitcher. */
  outs: number
  /** Runs allowed as a pitcher. */
  runsAllowed: number
}

/**
 * Runs a player was worth over a season. At the plate that is runs created, (H + BB) × TB / (AB + BB).
 * On the mound it is runs saved against the league's average pitcher: the runs an average pitcher
 * would have allowed in the same outs, minus the runs this one allowed.
 */
export function seasonValue(line: SeasonLine, leagueRunsPerOut: number): number {
  const chances = line.ab + line.bb
  const batting = chances > 0 ? ((line.h + line.bb) * line.tb) / chances : 0
  const pitching = line.outs > 0 ? line.outs * leagueRunsPerOut - line.runsAllowed : 0
  return batting + pitching
}

/**
 * A team's `n` weakest performers, worst first: the fewest runs worth, then the lower overall,
 * then the higher id. A player who never got into a game is worth nothing.
 */
export function worstPerformers(lines: SeasonLine[], leagueRunsPerOut: number, n: number): SeasonLine[] {
  const value = new Map(lines.map((l) => [l.id, seasonValue(l, leagueRunsPerOut)]))
  return [...lines]
    .sort((a, b) => value.get(a.id)! - value.get(b.id)! || a.overall - b.overall || b.id - a.id)
    .slice(0, n)
}

/**
 * A team's top performer: the most runs worth, then the better overall, then the lower id.
 * Players who didn't play are skipped. Null if nobody played.
 */
export function topPerformer(lines: SeasonLine[], leagueRunsPerOut: number): SeasonLine | null {
  const played = lines.filter((l) => l.ab + l.bb > 0 || l.outs > 0)
  if (played.length === 0) return null
  const value = new Map(played.map((l) => [l.id, seasonValue(l, leagueRunsPerOut)]))
  return [...played].sort(
    (a, b) => value.get(b.id)! - value.get(a.id)! || b.overall - a.overall || a.id - b.id
  )[0]
}
