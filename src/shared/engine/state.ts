import type { GameState, Half, OutcomeKind, PitchKind, Runner, RunnerEvent } from '../types'
import { advance, emptyBases, type Bases } from './advance'
import { OUTCOMES } from './outcomes'

export interface GameRules {
  innings: number
  /** Playoff games can't end in a tie, so they keep going. */
  extraInnings: boolean
}

export const REGULATION_INNINGS = 7

export const REGULAR_RULES: GameRules = { innings: REGULATION_INNINGS, extraInnings: false }
export const PLAYOFF_RULES: GameRules = { innings: REGULATION_INNINGS, extraInnings: true }

export function rulesFor(roundType: string): GameRules {
  return roundType === 'regular' ? REGULAR_RULES : PLAYOFF_RULES
}

export function initialState(): GameState {
  return {
    inning: 1,
    half: 'top',
    outs: 0,
    balls: 0,
    strikes: 0,
    bases: emptyBases(),
    awayScore: 0,
    homeScore: 0,
    lineupIdx: { away: 0, home: 0 },
    isOver: false
  }
}

export function battingSide(state: GameState): 'away' | 'home' {
  return state.half === 'top' ? 'away' : 'home'
}

export function fieldingSide(state: GameState): 'away' | 'home' {
  return state.half === 'top' ? 'home' : 'away'
}

export interface PitchResult {
  state: GameState
  /**
   * Set when the count itself decided the plate appearance — the caller should
   * immediately apply this outcome. Four balls walks; three strikes is a strikeout.
   */
  forced: OutcomeKind | null
}

export function applyPitch(state: GameState, kind: PitchKind): PitchResult {
  if (state.isOver) return { state, forced: null }
  const next = clone(state)

  switch (kind) {
    case 'ball':
      next.balls++
      if (next.balls >= 4) return { state: next, forced: 'walk' }
      break
    case 'strike':
      next.strikes++
      if (next.strikes >= 3) return { state: next, forced: 'strikeout' }
      break
    case 'foul':
      // A foul can't be the third strike.
      if (next.strikes < 2) next.strikes++
      break
    case 'in_play':
      break
  }
  return { state: next, forced: null }
}

export interface OutcomeInput {
  batter: Runner
  outcome: OutcomeKind
  /** Extra bases for the runners starting on first/second/third. */
  extra?: [number, number, number]
  /** Runners put out on the bases during the play, by starting base. */
  thrownOut?: [boolean, boolean, boolean]
}

export interface OutcomeResult {
  state: GameState
  events: RunnerEvent[]
  runs: number
  rbi: number
  outsRecorded: number
  outsBefore: number
  /** The count the plate appearance ended on, for the scorecard's count boxes. */
  balls: number
  strikes: number
  inning: number
  half: Half
  /** True when this play ended the half-inning. */
  halfEnded: boolean
}

/**
 * Apply a completed plate appearance: move the runners, score the runs, record the outs,
 * advance the batting order, and roll the half-inning or end the game if that's what
 * this play did. Manual scoring and simulation both funnel through here, which is why a
 * simmed game produces exactly the same records as a hand-scored one.
 */
export function applyOutcome(state: GameState, rules: GameRules, input: OutcomeInput): OutcomeResult {
  const outsBefore = state.outs
  const inning = state.inning
  const half = state.half
  const balls = state.balls
  const strikes = state.strikes

  const res = advance({
    bases: state.bases as Bases,
    batter: input.batter,
    outcome: input.outcome,
    outs: state.outs,
    extra: input.extra,
    thrownOut: input.thrownOut
  })

  const next = clone(state)
  const side = battingSide(state)

  next.bases = res.bases
  next.outs = state.outs + res.outsRecorded
  if (side === 'away') next.awayScore += res.runs
  else next.homeScore += res.runs
  next.lineupIdx[side] = (next.lineupIdx[side] + 1) % 9
  next.balls = 0
  next.strikes = 0

  let halfEnded = false

  // A walk-off: once the home team goes ahead in the bottom of the final inning or later,
  // the game is over the moment the run scores.
  if (
    next.half === 'bottom' &&
    next.inning >= rules.innings &&
    next.homeScore > next.awayScore &&
    res.runs > 0
  ) {
    next.isOver = true
    return { state: next, ...pack(res), outsBefore, balls, strikes, inning, half, halfEnded: false }
  }

  if (next.outs >= 3) {
    halfEnded = true
    endHalf(next, rules)
  }

  return { state: next, ...pack(res), outsBefore, balls, strikes, inning, half, halfEnded }
}

function pack(res: { events: RunnerEvent[]; runs: number; rbi: number; outsRecorded: number }) {
  return { events: res.events, runs: res.runs, rbi: res.rbi, outsRecorded: res.outsRecorded }
}

function endHalf(s: GameState, rules: GameRules): void {
  s.outs = 0
  s.bases = emptyBases()
  s.balls = 0
  s.strikes = 0

  if (s.half === 'top') {
    // The home team doesn't bat in the bottom of the final inning if it's already ahead.
    if (s.inning >= rules.innings && s.homeScore > s.awayScore) {
      s.isOver = true
      return
    }
    s.half = 'bottom'
    return
  }

  // Bottom half just ended.
  if (s.inning >= rules.innings) {
    if (s.homeScore !== s.awayScore) {
      s.isOver = true
      return
    }
    // Tied after regulation: playoff games keep going, regular-season games end in a tie.
    if (!rules.extraInnings) {
      s.isOver = true
      return
    }
  }
  s.inning++
  s.half = 'top'
}

function clone(s: GameState): GameState {
  return {
    ...s,
    bases: [s.bases[0], s.bases[1], s.bases[2]],
    lineupIdx: { ...s.lineupIdx }
  }
}

/** Runs scored in each half-inning, for the line score across the top of the scorecard. */
export function lineScore(
  atBats: { inning: number; half: Half; runs_scored: number }[],
  innings: number
): { away: (number | null)[]; home: (number | null)[] } {
  const maxInning = Math.max(innings, ...atBats.map((a) => a.inning), 1)
  const away: (number | null)[] = Array(maxInning).fill(null)
  const home: (number | null)[] = Array(maxInning).fill(null)
  for (const ab of atBats) {
    const arr = ab.half === 'top' ? away : home
    const i = ab.inning - 1
    arr[i] = (arr[i] ?? 0) + ab.runs_scored
  }
  return { away, home }
}

export { OUTCOMES }
