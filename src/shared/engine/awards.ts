import type { AwardKey, Ratings } from '../types'
import { averageRating } from './ratings'
import { pitchingFit } from './lineup'

/**
 * Season awards and the All-Star Game: the rules, with no database in sight.
 *
 * Awards are judged on the regular season only, league by league, so a minor-league slugger
 * can win the minors' home-run crown without being measured against the majors. Stat crowns
 * (most home runs, most RBI, ...) are shared on a tie; the judged awards (MVP, Gold Glove, ...)
 * go to one player.
 */

export interface AwardInfo {
  title: string
  icon: string
  blurb: string
}

export const AWARD_INFO: Record<AwardKey, AwardInfo> = {
  mvp: { title: 'Most Valuable Player', icon: '🏅', blurb: 'Most runs worth, at the plate and on the mound' },
  pitcher: { title: 'Pitcher of the Year', icon: '🔥', blurb: 'Lowest ERA among qualified pitchers' },
  batting_title: { title: 'Batting Title', icon: '🏏', blurb: 'Highest average among qualified hitters' },
  hr: { title: 'Home Run Crown', icon: '💥', blurb: 'Most home runs' },
  rbi: { title: 'RBI Crown', icon: '🎯', blurb: 'Most runners batted in' },
  hits: { title: 'Hit King', icon: '⚾', blurb: 'Most hits' },
  runs: { title: 'Runs Leader', icon: '👟', blurb: 'Most runs scored' },
  strikeouts: { title: 'Strikeout King', icon: '🌀', blurb: 'Most strikeouts pitched' },
  wins: { title: 'Wins Leader', icon: '✌️', blurb: 'Most wins as pitcher of record' },
  gold_glove: { title: 'Gold Glove', icon: '🧤', blurb: 'Best fielding percentage among regulars' },
  rookie: { title: 'Rookie of the Year', icon: '🌱', blurb: 'Most valuable player in their first season' },
  improved: { title: 'Most Improved', icon: '📈', blurb: 'Biggest rise in overall rating over the season' },
  finals_mvp: { title: 'Finals MVP', icon: '🏆', blurb: 'Best player on the champions in the final' },
  allstar_mvp: { title: 'All-Star Game MVP', icon: '⭐', blurb: 'Best player on the winning All-Star squad' }
}

/** The order awards are listed in. */
export const AWARD_ORDER: AwardKey[] = [
  'mvp',
  'pitcher',
  'rookie',
  'finals_mvp',
  'allstar_mvp',
  'improved',
  'gold_glove',
  'batting_title',
  'hr',
  'rbi',
  'hits',
  'runs',
  'strikeouts',
  'wins'
]

/**
 * Everyone tied for the most of something, as long as the most is more than zero. `value`
 * returns the number to maximise.
 */
export function crown<T>(rows: T[], value: (row: T) => number): T[] {
  const best = Math.max(0, ...rows.map(value))
  if (best <= 0) return []
  return rows.filter((r) => value(r) === best)
}

/** The single best row by `score`, with tie-breaks in order, or null for an empty list. */
export function best<T>(rows: T[], ...scores: ((row: T) => number)[]): T | null {
  if (rows.length === 0) return null
  return [...rows].sort((a, b) => {
    for (const s of scores) {
      const d = s(b) - s(a)
      if (d !== 0) return d
    }
    return 0
  })[0]
}

/** What a regular needs: two plate appearances, or one inning pitched, per team game. */
export const QUALIFY_PA_PER_GAME = 2
export const QUALIFY_OUTS_PER_GAME = 3

// ---------------------------------------------------------------------------
// One game's worth
// ---------------------------------------------------------------------------

export interface GameLine {
  ab: number
  h: number
  bb: number
  tb: number
  rbi: number
  r: number
  outs: number
  runs_allowed: number
  pitch_k: number
}

/**
 * How much one player did in one game, for picking a game's MVP: runs created, half a point
 * for every run driven in or scored, and runs saved on the mound against the season's average.
 */
export function gameScore(l: GameLine, runsPerOut: number): number {
  const chances = l.ab + l.bb
  const created = chances > 0 ? ((l.h + l.bb) * l.tb) / chances : 0
  const saved = l.outs > 0 ? l.outs * runsPerOut - l.runs_allowed + l.pitch_k * 0.1 : 0
  return created + 0.5 * (l.rbi + l.r) + saved
}

// ---------------------------------------------------------------------------
// The All-Star Game
// ---------------------------------------------------------------------------

/** Nine to a squad: everyone selected plays the whole game. */
export const ALLSTAR_SQUAD = 9
/**
 * Of the eighteen All-Stars, this many are the season's most improved players: those whose
 * overall rating rose the most over the season's games. The rest are its best performers.
 */
export const ALLSTAR_IMPROVED = 6

export type AllStarSelection = 'performance' | 'improved'

export interface AllStarCandidate extends Ratings {
  id: number
  team_id: number | null
  /** Runs worth over the season. */
  value: number
  /** How far their overall rating rose over the season's games. */
  improvement: number
  /** Outs recorded on the mound this season. */
  outs: number
  /** Runs saved on the mound this season. */
  pitchValue: number
}

export interface AllStarPick<C> {
  player: C
  squad: 'away' | 'home'
  captain: boolean
  /** Takes the mound for their squad. */
  pitcher: boolean
  /** Why they were picked. */
  selection: AllStarSelection
}

/**
 * Pick two squads of All-Stars from one season's players.
 *
 * Selection: the season's two best arms are always in, then the best performers by runs worth
 * fill all but ALLSTAR_IMPROVED of the places, and the season's most improved players (any
 * rise at all) take the rest. If too few players improved, the next-best performers fill in.
 *
 * Then the two best performers captain a squad each, take one of the two arms apiece, and pick
 * the rest schoolyard-style, best available, in a snake (B, A, A, B, B, ...).
 *
 * Returns nothing if there aren't enough players who have played to fill both squads.
 */
export function pickAllStars<C extends AllStarCandidate>(
  candidates: C[],
  squad = ALLSTAR_SQUAD,
  improvedPlaces = ALLSTAR_IMPROVED
): AllStarPick<C>[] {
  const size = squad * 2
  const byValue = [...candidates].sort(
    (a, b) => b.value - a.value || averageRating(b) - averageRating(a) || a.id - b.id
  )
  if (byValue.length < size) return []

  const why = new Map<C, AllStarSelection>()

  // The two best arms: whoever has saved the most runs, among those who have pitched; if
  // nobody has, the two with the best pitching ratings.
  const pitched = byValue.filter((c) => c.outs > 0)
  const arms = (
    pitched.length >= 2
      ? [...pitched].sort((a, b) => b.pitchValue - a.pitchValue || b.outs - a.outs)
      : [...byValue].sort((a, b) => pitchingFit(b) - pitchingFit(a))
  ).slice(0, 2)
  arms.forEach((a) => why.set(a, 'performance'))

  const performers = Math.max(size - improvedPlaces, 2)
  for (const c of byValue) if (why.size < performers && !why.has(c)) why.set(c, 'performance')

  const improvers = byValue
    .filter((c) => !why.has(c) && c.improvement > 0)
    .sort((a, b) => b.improvement - a.improvement || b.value - a.value || a.id - b.id)
  for (const c of improvers) if (why.size < size) why.set(c, 'improved')

  for (const c of byValue) if (why.size < size && !why.has(c)) why.set(c, 'performance')

  const selected = byValue.filter((c) => why.has(c))
  const [captainA, captainB] = selected
  const picks = new Map<C, AllStarPick<C>>()
  const squadOf = (s: 'away' | 'home'): C[] => [...picks.values()].filter((p) => p.squad === s).map((p) => p.player)
  const put = (player: C, s: 'away' | 'home', extra: Partial<AllStarPick<C>> = {}): void => {
    picks.set(player, { player, squad: s, captain: false, pitcher: false, selection: why.get(player)!, ...extra })
  }

  // The season's best performer captains the home side.
  put(captainA, 'home', { captain: true })
  put(captainB, 'away', { captain: true })

  // One arm to each squad. An arm who is a captain pitches for their own squad, so they go first.
  for (const arm of [...arms].sort((a, b) => Number(picks.has(b)) - Number(picks.has(a)))) {
    const existing = picks.get(arm)
    const hasArm = (s: 'away' | 'home'): boolean => [...picks.values()].some((p) => p.squad === s && p.pitcher)
    if (existing) {
      if (!hasArm(existing.squad)) existing.pitcher = true
      continue
    }
    const s = !hasArm('away') ? 'away' : 'home'
    put(arm, s, { pitcher: true })
  }

  // The snake: B, A, A, B, B, A, ... skipping a squad once it's full.
  const order: ('away' | 'home')[] = []
  for (let round = 0; order.length < size * 2; round++) {
    order.push(...(round % 2 === 0 ? (['away', 'home'] as const) : (['home', 'away'] as const)))
  }
  let turn = 0
  for (const c of selected) {
    if (picks.has(c)) continue
    while (squadOf(order[turn % order.length]).length >= squad) turn++
    put(c, order[turn % order.length])
    turn++
  }

  // A squad whose arm went elsewhere still needs someone on the mound: its best arm.
  for (const s of ['away', 'home'] as const) {
    const mine = [...picks.values()].filter((p) => p.squad === s)
    if (!mine.some((p) => p.pitcher)) {
      const ace = [...mine].sort((a, b) => b.player.pitchValue - a.player.pitchValue || pitchingFit(b.player) - pitchingFit(a.player))[0]
      ace.pitcher = true
    }
  }

  return selected.map((c) => picks.get(c)!)
}

/**
 * Two different Pokémon for the All-Star squads, preferring ones no club in the season already
 * flies, drawn with `rng`.
 */
export function allStarPokemon<P extends { id: string }>(pool: P[], taken: Set<string>, rng: () => number): [P, P] {
  const fresh = pool.filter((p) => !taken.has(p.id))
  const from = fresh.length >= 2 ? fresh : pool
  const first = from[Math.floor(rng() * from.length)]
  const rest = from.filter((p) => p.id !== first.id)
  return [first, rest[Math.floor(rng() * rest.length)]]
}
