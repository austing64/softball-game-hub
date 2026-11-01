import type { GameState, Half, OutcomeKind, Pitch, Ratings, RunnerEvent } from '../types'
import { OUTCOMES, fieldersFor, notation } from './outcomes'
import { applyOutcome, battingSide, fieldingSide, type GameRules } from './state'
import {
  BASE_DOUBLE_PLAY_CHANCE,
  BASE_ERROR_CHANCE,
  BASE_EXTRA_BASE_CHANCE,
  BASE_GROUNDOUT_ADVANCE_CHANCE,
  BASE_TAG_UP_CHANCE,
  LAMBDA,
  LEAGUE_BASE,
  mult
} from './ratings'

export type RNG = () => number

export interface SimSlot {
  player_id: number
  order_slot: number // 1-9
  position: number // 1-9
  ratings: Ratings
}

export interface SimLineup {
  team_id: number
  slots: SimSlot[]
}

export interface SimContext {
  away: SimLineup
  home: SimLineup
  rng: RNG
}

/** A fully simulated plate appearance, shaped exactly like a hand-scored one. */
export interface SimPA {
  inning: number
  half: Half
  batting_team_id: number
  batter_id: number
  pitcher_id: number | null
  order_slot: number
  balls: number
  strikes: number
  outcome: OutcomeKind
  fielders: string | null
  rbi: number
  outs_before: number
  outs_recorded: number
  runs_scored: number
  pitches: Pitch[]
  runners: RunnerEvent[]
}

/** Outcomes the sampler can draw directly. `error` is derived afterwards, from a
 *  fielder-specific roll, so that it depends on who the ball was actually hit to. */
const SAMPLEABLE: OutcomeKind[] = [
  'strikeout',
  'walk',
  'homerun',
  'triple',
  'double',
  'single',
  'groundout',
  'flyout',
  'lineout',
  'popout',
  'sacfly',
  'fielders_choice'
]

const INFIELD = [1, 3, 4, 5, 6]
/** How each infielder starts a double play: lead runner forced at second, batter at first. */
const DOUBLE_PLAY_RELAY: Record<number, string> = { 1: '1-6-3', 3: '3-6-3', 4: '4-6-3', 5: '5-4-3', 6: '6-4-3' }
const OUTFIELD = [7, 8, 9]
/** Grounders to these fielders are hit behind a runner on second. */
const RIGHT_SIDE = [1, 3, 4]

function pick<T>(rng: RNG, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)]
}

function sample(rng: RNG, weights: Record<string, number>): string {
  const total = Object.values(weights).reduce((a, b) => a + b, 0)
  let roll = rng() * total
  for (const [key, w] of Object.entries(weights)) {
    roll -= w
    if (roll <= 0) return key
  }
  return Object.keys(weights)[0]
}

/**
 * Turn the batter's ratings, the pitcher's ratings, and the defense's overall glove work
 * into a probability for every outcome. Every adjustment here is one of the effects
 * described in ATTRIBUTES — the help text in ratings.ts documents exactly this function.
 */
export function outcomeWeights(batter: Ratings, pitcher: Ratings, defenseFielding: number): Record<string, number> {
  const w: Record<string, number> = {}
  for (const k of SAMPLEABLE) w[k] = LEAGUE_BASE[k]

  // Contact keeps the bat on the ball; the pitcher's Velocity misses it.
  w.strikeout *= mult(pitcher.velocity) / mult(batter.contact)

  // Eye draws the walk; the pitcher's Control prevents it.
  w.walk *= mult(batter.eye) / mult(pitcher.control)

  // Power doesn't create hits, it upgrades them — extra-base hits rise, singles slip.
  w.homerun *= mult(batter.power, LAMBDA * 2)
  w.triple *= mult(batter.power) * mult(batter.speed)
  w.double *= mult(batter.power)
  w.single *= mult(batter.speed, LAMBDA * 0.4) / mult(batter.power, LAMBDA * 0.5)

  // A good defense turns balls in play into outs; a bad one lets them through as hits.
  const glove = mult(defenseFielding, LAMBDA * 0.5)
  for (const k of ['groundout', 'flyout', 'lineout', 'popout'] as const) w[k] *= glove
  w.single /= glove
  w.double /= glove

  return w
}

export function defenseAvgFielding(lineup: SimLineup): number {
  if (lineup.slots.length === 0) return 8
  return lineup.slots.reduce((sum, s) => sum + s.ratings.fielding, 0) / lineup.slots.length
}

function fielderFor(rng: RNG, outcome: OutcomeKind): number | null {
  switch (outcome) {
    case 'groundout':
    case 'fielders_choice':
      return pick(rng, INFIELD)
    case 'flyout':
    case 'sacfly':
      return pick(rng, OUTFIELD)
    case 'lineout':
      return pick(rng, [...INFIELD, ...OUTFIELD])
    case 'popout':
      return pick(rng, [...INFIELD, 2])
    case 'single':
    case 'double':
    case 'triple':
      return pick(rng, [...INFIELD, ...OUTFIELD])
    default:
      return null
  }
}

function buildPitchSequence(rng: RNG, outcome: OutcomeKind): { pitches: Pitch[]; balls: number; strikes: number } {
  const pitches: Pitch[] = []
  let balls = 0
  let strikes = 0
  const push = (kind: Pitch['kind']): void => {
    pitches.push({ seq: pitches.length + 1, kind })
  }

  if (outcome === 'walk') {
    strikes = Math.floor(rng() * 3) // 0-2 strikes before ball four
    const seq = shuffle(rng, [...Array(4).fill('ball'), ...Array(strikes).fill('strike')])
    // Ball four has to come last.
    const idx = seq.lastIndexOf('ball')
    seq.splice(idx, 1)
    seq.push('ball')
    seq.forEach((k) => push(k as Pitch['kind']))
    return { pitches, balls: 4, strikes }
  }

  if (outcome === 'strikeout') {
    balls = Math.floor(rng() * 4) // 0-3 balls before strike three
    const seq = shuffle(rng, [...Array(2).fill('strike'), ...Array(balls).fill('ball')])
    seq.push('strike')
    seq.forEach((k) => push(k as Pitch['kind']))
    return { pitches, balls, strikes: 3 }
  }

  // Anything else was put in play on some count.
  balls = Math.floor(rng() * 4)
  strikes = Math.floor(rng() * 3)
  const seq = shuffle(rng, [...Array(balls).fill('ball'), ...Array(strikes).fill('strike')])
  seq.forEach((k) => push(k as Pitch['kind']))
  push('in_play')
  return { pitches, balls, strikes }
}

function shuffle<T>(rng: RNG, arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Simulate one plate appearance and fold it into the game state.
 * Returns the PA record to persist plus the resulting state.
 */
export function simulatePA(state: GameState, rules: GameRules, ctx: SimContext): { state: GameState; pa: SimPA } {
  const batSide = battingSide(state)
  const fieldSide = fieldingSide(state)
  const batLineup = batSide === 'away' ? ctx.away : ctx.home
  const fieldLineup = fieldSide === 'away' ? ctx.away : ctx.home
  const rng = ctx.rng

  const idx = state.lineupIdx[batSide]
  const batterSlot = batLineup.slots[idx]
  const pitcherSlot = fieldLineup.slots.find((s) => s.position === 1) ?? fieldLineup.slots[0]

  const byPosition = new Map(fieldLineup.slots.map((s) => [s.position, s]))
  const defFielding = defenseAvgFielding(fieldLineup)

  const weights = outcomeWeights(batterSlot.ratings, pitcherSlot.ratings, defFielding)
  let outcome = sample(rng, weights) as OutcomeKind

  // A sac fly needs a runner on third and fewer than two outs; otherwise it's just a flyout.
  if (outcome === 'sacfly' && (state.bases[2] === null || state.outs >= 2)) outcome = 'flyout'
  // A fielder's choice needs a forced runner; otherwise it's just a groundout.
  if (outcome === 'fielders_choice' && state.bases[0] === null) outcome = 'groundout'

  let pos = fielderFor(rng, outcome)

  // The ball was hit at someone: roll their glove. A poor fielder boots it and the batter
  // reaches on an error instead of being retired.
  const isFieldedOut = ['groundout', 'flyout', 'lineout', 'popout'].includes(outcome)
  if (isFieldedOut && pos !== null) {
    const fielder = byPosition.get(pos)
    const rating = fielder?.ratings.fielding ?? 8
    const errChance = Math.min(0.25, BASE_ERROR_CHANCE / mult(rating))
    if (rng() < errChance) outcome = 'error'
  }

  // A grounder with a runner on first and fewer than two outs can be turned into two: the
  // fielder's glove against the batter's legs.
  let doublePlay = false
  if (outcome === 'groundout' && pos !== null && state.bases[0] !== null && state.outs < 2) {
    const glove = byPosition.get(pos)?.ratings.fielding ?? 8
    const chance = Math.min(0.75, (BASE_DOUBLE_PLAY_CHANCE * mult(glove)) / mult(batterSlot.ratings.speed))
    doublePlay = rng() < chance
  }

  // Runners test the fielder's arm with their legs.
  const extra: [number, number, number] = [0, 0, 0]
  const arm = byPosition.get(pos ?? 8)?.ratings.arm ?? 8
  const sends = (i: number, base: number): boolean => {
    const runner = state.bases[i]
    if (!runner) return false
    const speed = batLineup.slots.find((s) => s.player_id === runner.player_id)?.ratings.speed ?? 8
    return rng() < Math.min(0.9, (base * mult(speed)) / mult(arm))
  }

  if (['single', 'double', 'error'].includes(outcome)) {
    for (let i = 0; i < 3; i++) if (sends(i, BASE_EXTRA_BASE_CHANCE)) extra[i] = 1
  }

  // A productive out: with the throw going to first, a runner who isn't forced can move up.
  // Forced runners advance on their own (see advance.ts). Pointless if the play ends the inning.
  if (outcome === 'groundout' && pos !== null && state.outs + (doublePlay ? 2 : 1) < 3) {
    const forcedSecond = state.bases[0] !== null
    const forcedThird = forcedSecond && state.bases[1] !== null
    if (!forcedThird && sends(2, BASE_GROUNDOUT_ADVANCE_CHANCE)) extra[2] = 1
    // From second, a ball to the right side is behind the runner; one to the left is in front.
    const side = RIGHT_SIDE.includes(pos) ? 1.5 : 0.5
    if (!forcedSecond && sends(1, BASE_GROUNDOUT_ADVANCE_CHANCE * side)) extra[1] = 1
  }

  // Tagging up on a fly to the outfield. A runner who tags from third makes it a sac fly.
  if ((outcome === 'flyout' || outcome === 'sacfly') && pos !== null && OUTFIELD.includes(pos) && state.outs < 2) {
    if (outcome === 'flyout' && sends(2, BASE_TAG_UP_CHANCE)) outcome = 'sacfly'
    // Second only tags if third is clear — the runner from third went, or there wasn't one.
    const thirdClear = state.bases[2] === null || outcome === 'sacfly'
    const deepRight = pos === 9 ? 1.5 : 1
    if (thirdClear && sends(1, BASE_TAG_UP_CHANCE * 0.35 * deepRight)) extra[1] = 1
  }

  const fielders = doublePlay ? DOUBLE_PLAY_RELAY[pos!] ?? '6-4-3' : fieldersFor(outcome, pos)

  const { pitches, balls, strikes } = buildPitchSequence(rng, outcome)

  const res = applyOutcome(state, rules, {
    batter: { player_id: batterSlot.player_id, order_slot: batterSlot.order_slot },
    outcome,
    extra,
    thrownOut: doublePlay ? [true, false, false] : undefined
  })

  const pa: SimPA = {
    inning: res.inning,
    half: res.half,
    batting_team_id: batLineup.team_id,
    batter_id: batterSlot.player_id,
    pitcher_id: pitcherSlot?.player_id ?? null,
    order_slot: batterSlot.order_slot,
    balls,
    strikes,
    outcome,
    fielders,
    rbi: res.rbi,
    outs_before: res.outsBefore,
    outs_recorded: res.outsRecorded,
    runs_scored: res.runs,
    pitches,
    runners: res.events
  }

  return { state: res.state, pa }
}

/** Simulate plate appearances until the current half-inning ends (or the game does). */
export function simulateHalfInning(
  state: GameState,
  rules: GameRules,
  ctx: SimContext
): { state: GameState; pas: SimPA[] } {
  const pas: SimPA[] = []
  let s = state
  const inning = s.inning
  const half = s.half
  let guard = 0
  while (!s.isOver && s.inning === inning && s.half === half && guard++ < 200) {
    const r = simulatePA(s, rules, ctx)
    s = r.state
    pas.push(r.pa)
  }
  return { state: s, pas }
}

/** Simulate everything left in the game. */
export function simulateToEnd(
  state: GameState,
  rules: GameRules,
  ctx: SimContext
): { state: GameState; pas: SimPA[] } {
  const pas: SimPA[] = []
  let s = state
  let guard = 0
  while (!s.isOver && guard++ < 2000) {
    const r = simulatePA(s, rules, ctx)
    s = r.state
    pas.push(r.pa)
  }
  return { state: s, pas }
}

export { notation, OUTCOMES }
