import type { GameState, OutcomeKind, PitchKind, Runner, SimStep } from '../types'
import { OUTCOMES, primaryFielder } from './outcomes'
import { BASE_SPOTS, FIELDER_SPOTS, basePath, baseSpot, lerp, type Point } from './field'

/**
 * Turns one simulated plate appearance into a broadcast: a list of timed steps the autoplay
 * view plays in order. Each step carries the scoreboard state to show once it starts, what the
 * ball and runners do, and which effects to fire. It is pure, so the whole show is decided
 * before a single frame is drawn, and it is tested like the rest of the engine.
 */

export type TeamSide = 'away' | 'home'

export type FxKind =
  | 'ball'
  | 'strike'
  | 'strikeout'
  | 'walk'
  | 'single'
  | 'double'
  | 'triple'
  | 'homerun'
  | 'grand_slam'
  | 'out'
  | 'double_play'
  | 'sacfly'
  | 'error'
  | 'fielders_choice'
  | 'run'
  | 'half_end'
  | 'game_end'

/**
 * How big an effect is, 0 (a pitch) to 6 (a grand slam). The particle layer scales count,
 * size, speed and duration from it; 5 and up take over the whole screen.
 */
export type FxTier = 0 | 1 | 2 | 3 | 4 | 5 | 6

export interface FxCue {
  kind: FxKind
  /** Whose element the effect wears: hits and runs are the batting team's, outs the defense's. */
  team: TeamSide
  tier: FxTier
  at: Point
  /** Milliseconds into the step before it fires. */
  delay?: number
  /** For runs: which run of the play this is, from 1. Each one lands bigger than the last. */
  seq?: number
}

/**
 * How a call is drawn, in pixel-art letters over the field:
 * - `pop`: a quick word that hops up off a spot (a pitch, a routine out, an out at a base);
 * - `stamp`: a big code slammed down with a word under it (hits, strikeouts, double plays);
 * - `beam`: letters dropping in over a pillar of light (home runs and the winner);
 * - `ribbon`: a banner that unrolls (side retired, final).
 */
export type CalloutStyle = 'pop' | 'stamp' | 'beam' | 'ribbon'

export interface Callout {
  style: CalloutStyle
  text: string
  /** The word stamped under a `stamp`. */
  label?: string
  /** Whose element the letters wear. */
  team: TeamSide
  at: Point
  /** Milliseconds into the step before it shows. */
  delay?: number
  /** How much bigger than normal to draw it. */
  scale?: number
}

export interface RunnerAnim {
  runnerId: number
  fromBase: number
  /** 1-3 a base, 4 scored, -1 out on the play. */
  toBase: number
  path: Point[]
}

export interface BallAnim {
  path: Point[]
  /** Fly balls arc up and over; grounders skim. */
  arc: 'ground' | 'line' | 'fly'
}

export type StepKind = 'pitch' | 'contact' | 'play' | 'score' | 'half_end' | 'game_end' | 'next'

export interface PlaybackStep {
  kind: StepKind
  /** Milliseconds at 1x speed. */
  duration: number
  /** The scoreboard and diamond to show from the start of this step. */
  state: GameState
  /** Whether the batter still stands in at home (gone once they run or sit down). */
  batterAtPlate: boolean
  pitch?: PitchKind
  ball?: BallAnim
  runners?: RunnerAnim[]
  /** A fielder who handled the ball, to highlight. */
  fielder?: number | null
  fx: FxCue[]
  /** The call, in pixel letters. */
  callouts?: Callout[]
  /** A line for the play-by-play ticker. */
  caption?: string
}

export const STEP_MS = {
  pitch: 650,
  finalPitch: 800,
  contact: 750,
  contactHomerun: 1300,
  play: 1000,
  playBig: 1500,
  perBase: 380,
  score: 520,
  halfEnd: 1700,
  gameEnd: 3200,
  next: 250
} as const

export function isDoublePlay(pa: SimStep['pa']): boolean {
  return pa.outs_recorded >= 2
}

export function isGrandSlam(pa: SimStep['pa']): boolean {
  return pa.outcome === 'homerun' && pa.runs_scored >= 4
}

const HIT_TIER: Partial<Record<OutcomeKind, FxTier>> = {
  single: 2,
  double: 3,
  triple: 4,
  homerun: 5
}

/** Where a ball in play ends up, as seen from the press box. */
function ballTarget(outcome: OutcomeKind, fielder: number | null, rngish: number): Point {
  const spot = fielder !== null ? FIELDER_SPOTS[fielder] : FIELDER_SPOTS[8]
  switch (outcome) {
    case 'homerun':
      // Out over the fence and off the top of the field.
      return [20 + rngish * 60, -8]
    case 'triple':
      // Down a line into the corner.
      return rngish < 0.5 ? [6, 34] : [94, 34]
    case 'double':
      // Into a gap, near the wall.
      return rngish < 0.5 ? [32, 14] : [68, 14]
    case 'single':
      // Through the infield, in front of an outfielder.
      return fielder !== null && fielder >= 7 ? lerp(spot, BASE_SPOTS[2], 0.35) : lerp(BASE_SPOTS[2], FIELDER_SPOTS[8], 0.45 + rngish * 0.2)
    case 'error':
      // Off the glove and away.
      return lerp(BASE_SPOTS[0], spot, 1.15)
    default:
      return spot
  }
}

function arcFor(outcome: OutcomeKind): BallAnim['arc'] {
  if (outcome === 'groundout' || outcome === 'fielders_choice' || outcome === 'error' || outcome === 'single') return 'ground'
  if (outcome === 'lineout') return 'line'
  return 'fly'
}

/** A tiny deterministic jitter so the same play always lands in the same spot. */
function jitter(pa: SimStep['pa']): number {
  const seed = (pa.batter_id * 31 + pa.inning * 7 + pa.outs_before * 3 + pa.pitches.length) % 97
  return seed / 97
}

/** Where pitch calls hop up: just off the plate, clear of the batter. */
const PITCH_CALL_AT: Point = [60, 80]
/** Where the big calls land: the shallow outfield, clear of the bases and the runners. */
const STAGE: Point = [50, 27]
/** Where the beams rise from: the mound, so the letters stay on the field. */
const BEAM_AT: Point = [50, 66]

const HIT_CODE: Partial<Record<OutcomeKind, [string, string]>> = {
  single: ['1B', 'SINGLE'],
  double: ['2B', 'DOUBLE'],
  triple: ['3B', 'TRIPLE']
}

function pitchCall(kind: PitchKind, next: GameState): string {
  if (kind === 'ball') return next.balls >= 4 ? 'BALL 4' : 'BALL'
  if (kind === 'foul') return 'FOUL'
  return next.strikes >= 3 ? 'STRIKE 3' : 'STRIKE'
}

/** The calls for a ball in play (or a strikeout or walk): the result, plus OUT at every base a runner was put out. */
function playCallouts(pa: SimStep['pa'], offense: TeamSide, defense: TeamSide, ballEnd: Point): Callout[] {
  const out: Callout[] = []
  const dp = isDoublePlay(pa)
  const hit = HIT_CODE[pa.outcome]
  if (isGrandSlam(pa)) out.push({ style: 'beam', text: 'GRAND SLAM!', team: offense, at: BEAM_AT, scale: 1.6 })
  else if (pa.outcome === 'homerun') out.push({ style: 'beam', text: 'HOME RUN!', team: offense, at: BEAM_AT, scale: 1.3 })
  else if (dp) out.push({ style: 'stamp', text: 'x2', label: 'DOUBLE PLAY', team: defense, at: STAGE, delay: 700 })
  else if (hit) out.push({ style: 'stamp', text: hit[0], label: hit[1], team: offense, at: STAGE })
  else if (pa.outcome === 'strikeout') out.push({ style: 'stamp', text: 'K', label: 'STRIKEOUT', team: defense, at: STAGE })
  else if (pa.outcome === 'walk') out.push({ style: 'pop', text: 'WALK', team: offense, at: BASE_SPOTS[1] })
  else if (pa.outcome === 'sacfly') out.push({ style: 'pop', text: 'SAC FLY', team: offense, at: ballEnd })
  else if (pa.outcome === 'error') out.push({ style: 'pop', text: 'ERROR!', team: offense, at: ballEnd })
  else if (pa.outcome === 'fielders_choice') out.push({ style: 'pop', text: "FIELDER'S CHOICE", team: defense, at: ballEnd })
  else out.push({ style: 'pop', text: OUTCOMES[pa.outcome].label.toUpperCase(), team: defense, at: ballEnd })
  // OUT where each runner was cut down; on a double play, the batter at first too.
  for (const r of pa.runners) {
    if (r.to_base !== -1) continue
    if (r.from_base >= 1) out.push({ style: 'pop', text: 'OUT', team: defense, at: baseSpot(r.from_base + 1), delay: 300 })
    else if (dp) out.push({ style: 'pop', text: 'OUT', team: defense, at: BASE_SPOTS[1], delay: 600 })
  }
  return out
}

/** The calls when the game ends: the FINAL banner, then the winner's beam. */
export function finalCallouts(winner: TeamSide | null): Callout[] {
  if (!winner) return [{ style: 'ribbon', text: 'FINAL - TIE', team: 'home', at: STAGE }]
  return [
    { style: 'ribbon', text: 'FINAL', team: winner, at: [50, 26] },
    { style: 'beam', text: 'WINNER!', team: winner, at: BEAM_AT, delay: 500, scale: 1.4 }
  ]
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function clone(s: GameState): GameState {
  return {
    ...s,
    bases: [...s.bases] as GameState['bases'],
    lineupIdx: { ...s.lineupIdx }
  }
}

/**
 * Build the broadcast for one plate appearance.
 * `names` is optional and only used for captions.
 */
export function buildTimeline(step: SimStep, names?: (playerId: number) => string): PlaybackStep[] {
  const { pa, before, after } = step
  const offense: TeamSide = before.half === 'top' ? 'away' : 'home'
  const defense: TeamSide = offense === 'away' ? 'home' : 'away'
  const name = (id: number): string => names?.(id) ?? 'Batter'
  const steps: PlaybackStep[] = []
  const plate = BASE_SPOTS[0]

  // ---- The pitches ----
  let cur = clone(before)
  cur.balls = 0
  cur.strikes = 0
  const lastIdx = pa.pitches.length - 1
  pa.pitches.forEach((p, i) => {
    const final = i === lastIdx
    if (p.kind === 'in_play') return
    const next = clone(cur)
    if (p.kind === 'ball') next.balls = Math.min(4, next.balls + 1)
    else if (p.kind === 'strike' || (p.kind === 'foul' && next.strikes < 2)) next.strikes = Math.min(3, next.strikes + 1)
    cur = next
    steps.push({
      kind: 'pitch',
      duration: final ? STEP_MS.finalPitch : STEP_MS.pitch,
      state: next,
      batterAtPlate: true,
      pitch: p.kind,
      ball: { path: [FIELDER_SPOTS[1], plate], arc: 'line' },
      callouts: [{ style: 'pop', text: pitchCall(p.kind, next), team: p.kind === 'ball' ? offense : defense, at: PITCH_CALL_AT, delay: 300 }],
      fx: [
        p.kind === 'ball'
          ? { kind: 'ball', team: offense, tier: 0, at: plate, delay: 260 }
          : { kind: 'strike', team: defense, tier: 0, at: plate, delay: 260 }
      ]
    })
  })

  // ---- The ball in play ----
  const fielder = primaryFielder(pa.fielders)
  const j = jitter(pa)
  const inPlay = OUTCOMES[pa.outcome].inPlay
  const dp = isDoublePlay(pa)
  let ballEnd: Point = plate
  if (inPlay) {
    ballEnd = ballTarget(pa.outcome, fielder, j)
    const path: Point[] = [FIELDER_SPOTS[1], plate, ballEnd]
    if (dp) {
      // Around the infield: to second for the lead runner, then on to first.
      path.push(BASE_SPOTS[2], BASE_SPOTS[1])
    }
    steps.push({
      kind: 'contact',
      duration: pa.outcome === 'homerun' ? STEP_MS.contactHomerun : dp ? STEP_MS.contact + 500 : STEP_MS.contact,
      state: cur,
      batterAtPlate: true,
      ball: { path, arc: arcFor(pa.outcome) },
      fielder,
      fx: []
    })
  }

  // ---- The play: runners move, outs go up ----
  const runners: RunnerAnim[] = pa.runners.map((r) => {
    let path: Point[]
    if (r.to_base === -1) {
      // Out on the play: they get partway to the next base.
      const from = baseSpot(r.from_base)
      path = [from, lerp(from, baseSpot(r.from_base + 1), r.from_base === 0 && pa.outcome === 'strikeout' ? 0 : 0.55)]
    } else if (r.to_base === r.from_base) {
      path = [baseSpot(r.from_base)]
    } else {
      path = basePath(r.from_base, r.to_base)
    }
    return { runnerId: r.runner_id, fromBase: r.from_base, toBase: r.to_base, path }
  })
  const longestRun = runners.reduce((m, r) => Math.max(m, r.path.length - 1), 0)

  const played = clone(cur)
  played.balls = 0
  played.strikes = 0
  played.outs = Math.min(3, pa.outs_before + pa.outs_recorded)
  const bases: GameState['bases'] = [null, null, null]
  const slotOf = (id: number): number =>
    id === pa.batter_id ? pa.order_slot : before.bases.find((b) => b?.player_id === id)?.order_slot ?? 0
  for (const r of pa.runners) {
    if (r.to_base >= 1 && r.to_base <= 3) {
      const runner: Runner = { player_id: r.runner_id, order_slot: slotOf(r.runner_id) }
      bases[r.to_base - 1] = runner
    }
  }
  played.bases = bases

  const grand = isGrandSlam(pa)
  const hitTier = HIT_TIER[pa.outcome]
  const tier: FxTier = grand ? 6 : hitTier ?? (dp || pa.outcome === 'strikeout' ? 3 : pa.outcome === 'sacfly' ? 2 : 1)
  const offenseFx = hitTier !== undefined || ['walk', 'sacfly', 'error'].includes(pa.outcome)
  const fxKind: FxKind = grand
    ? 'grand_slam'
    : dp
      ? 'double_play'
      : (['strikeout', 'walk', 'single', 'double', 'triple', 'homerun', 'sacfly', 'error', 'fielders_choice'] as FxKind[]).includes(
            pa.outcome as FxKind
          )
        ? (pa.outcome as FxKind)
        : 'out'
  const fxAt: Point =
    pa.outcome === 'strikeout'
      ? plate
      : pa.outcome === 'walk'
        ? BASE_SPOTS[1]
        : pa.outcome === 'homerun'
          ? [50, 30]
          : dp
            ? BASE_SPOTS[2]
            : ballEnd
  const fx: FxCue[] = [{ kind: fxKind, team: offenseFx ? offense : defense, tier, at: fxAt }]
  if (dp) fx.push({ kind: 'double_play', team: defense, tier: 2, at: BASE_SPOTS[1], delay: 350 })

  const big = tier >= 4
  steps.push({
    kind: 'play',
    duration: Math.max(big ? STEP_MS.playBig : STEP_MS.play, longestRun * STEP_MS.perBase + 300) + (tier >= 5 ? 900 : 0),
    state: played,
    batterAtPlate: false,
    runners,
    fielder,
    fx,
    callouts: playCallouts(pa, offense, defense, ballEnd),
    caption: `${name(pa.batter_id)}: ${OUTCOMES[pa.outcome].label}${pa.rbi ? ` (${pa.rbi} RBI)` : ''}${dp ? ' — double play' : ''}`
  })

  // ---- Bring the runs in, one at a time ----
  let scoring = clone(played)
  const scorers = pa.runners.filter((r) => r.scored)
  scorers.forEach((r, i) => {
    scoring = clone(scoring)
    if (offense === 'away') scoring.awayScore += 1
    else scoring.homeScore += 1
    // Each run off the same hit hits harder: the 4th of a grand slam is as big as it gets.
    const seq = i + 1
    const runTier = Math.min(6, 1 + seq + (pa.outcome === 'homerun' ? 1 : 0)) as FxTier
    steps.push({
      kind: 'score',
      duration: STEP_MS.score + (seq - 1) * 160,
      state: scoring,
      batterAtPlate: false,
      fx: [{ kind: 'run', team: offense, tier: runTier, at: plate, seq }],
      caption: `${name(r.runner_id)} scores`
    })
  })

  // ---- Between plays ----
  if (after.isOver) {
    const winner: TeamSide | null = after.awayScore > after.homeScore ? 'away' : after.homeScore > after.awayScore ? 'home' : null
    steps.push({
      kind: 'game_end',
      duration: STEP_MS.gameEnd,
      state: after,
      batterAtPlate: false,
      fx: winner ? [{ kind: 'game_end', team: winner, tier: 6, at: [50, 50] }] : [],
      callouts: finalCallouts(winner),
      caption: 'Final'
    })
  } else if (after.inning !== before.inning || after.half !== before.half) {
    steps.push({
      kind: 'half_end',
      duration: STEP_MS.halfEnd,
      state: after,
      batterAtPlate: false,
      fx: [{ kind: 'half_end', team: defense, tier: 1, at: [50, 50] }],
      callouts: [{ style: 'ribbon', text: 'SIDE RETIRED', team: defense, at: STAGE }],
      caption: `Side retired — ${after.half === 'top' ? 'top' : 'bottom'} of the ${ordinal(after.inning)}`
    })
  } else {
    steps.push({ kind: 'next', duration: STEP_MS.next, state: after, batterAtPlate: true, fx: [] })
  }

  return steps
}

/** Total running time of a broadcast at 1x. */
export function timelineDuration(steps: PlaybackStep[]): number {
  return steps.reduce((t, s) => t + s.duration, 0)
}
