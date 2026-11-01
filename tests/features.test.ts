import { describe, expect, it } from 'vitest'
import { advance, type Bases } from '@shared/engine/advance'
import { applyOutcome, initialState, REGULAR_RULES } from '@shared/engine/state'
import { averageRating, averageRatings, isPotentialStar, isStar, STAR_OVERALL } from '@shared/engine/ratings'
import { simulatePA, type SimContext, type SimLineup, type SimPA } from '@shared/engine/simulate'
import { buildTimeline } from '@shared/engine/timeline'
import { BASE_SPOTS } from '@shared/engine/field'
import { OUTCOMES } from '@shared/engine/outcomes'
import { ELEMENTS, POKEMON, defaultTeamIdentity, findPokemon, isElement } from '@shared/engine/pokemon'
import { EXCLUDED, TRAINERS, trainerPlayers } from '@shared/engine/trainers'
import {
  DEVELOPMENT_CHANCE,
  POTENTIAL_DEVELOPMENT_CHANCE,
  STAR_DEVELOPMENT_CHANCE,
  STAR_OVERALL_CAP,
  STAR_RATING_CAP,
  developGame,
  performanceSignals,
  type GamePlayer
} from '@shared/engine/development'
import { buildScorecard } from '@shared/engine/scorecard'
import { ballFx, calloutFx, elementRamp, fieldFx, type FxSpec } from '../src/renderer/src/autoplay/elementFx'
import * as ballTrail from '../src/renderer/src/autoplay/ballTrail'
import { createFrame, createFx } from 'pixelfx'
import { seeded } from '@shared/engine/rng'
import type { AtBatFull, GameState, GameWithTeams, OutcomeKind, Ratings, Runner, SimStep } from '@shared/types'

const r = (id: number, slot = id): Runner => ({ player_id: id, order_slot: slot })

/**
 * Score a run of plate appearances for the batting team through the real engine, and return
 * them as ledger rows. Batter ids are the order slot (top) or slot + 100 (bottom).
 */
function score(
  plays: (OutcomeKind | { outcome: OutcomeKind; fielders?: string; thrownOut?: [boolean, boolean, boolean] })[],
  start: GameState = initialState(),
  firstId = 1
): { atBats: AtBatFull[]; state: GameState } {
  let s = start
  const atBats: AtBatFull[] = []
  plays.forEach((p, i) => {
    const play = typeof p === 'string' ? { outcome: p } : p
    const side = s.half === 'top' ? 'away' : 'home'
    const slot = s.lineupIdx[side] + 1
    const batterId = side === 'away' ? slot : slot + 100
    const res = applyOutcome(s, REGULAR_RULES, {
      batter: r(batterId, slot),
      outcome: play.outcome,
      thrownOut: play.thrownOut
    })
    atBats.push({
      id: firstId + i,
      game_id: 1,
      inning: res.inning,
      half: res.half,
      batting_team_id: side === 'away' ? 1 : 2,
      batter_id: batterId,
      pitcher_id: side === 'away' ? 101 : 1,
      order_slot: slot,
      seq: firstId + i,
      balls: 0,
      strikes: 0,
      outcome: play.outcome,
      fielders: play.fielders ?? null,
      rbi: res.rbi,
      outs_before: res.outsBefore,
      outs_recorded: res.outsRecorded,
      runs_scored: res.runs,
      pitches: [],
      runners: res.events
    })
    s = res.state
  })
  return { atBats, state: s }
}

const flat = (v: number): Ratings => ({
  contact: v,
  power: v,
  eye: v,
  speed: v,
  fielding: v,
  arm: v,
  control: v,
  velocity: v
})

// ---- Trainer roster -----------------------------------------------------------------------

describe('trainer roster', () => {
  it('has one player per non-hyphenated trainer sprite', () => {
    expect(TRAINERS.length).toBe(556)
    for (const t of TRAINERS) expect(t.sprite).not.toContain('-')
    for (const key of EXCLUDED) expect(TRAINERS.some((t) => t.sprite === key)).toBe(false)
    expect(new Set(TRAINERS.map((t) => t.sprite)).size).toBe(TRAINERS.length)
    expect(new Set(TRAINERS.map((t) => t.name)).size).toBe(TRAINERS.length)
  })

  it('seeds the same ratings every time', () => {
    expect(trainerPlayers()).toEqual(trainerPlayers())
  })

  it('makes 2-5% of the league all-stars, and exactly the star tier', () => {
    const players = trainerPlayers()
    const stars = players.filter(isStar)
    const share = stars.length / players.length
    expect(share).toBeGreaterThanOrEqual(0.02)
    expect(share).toBeLessThanOrEqual(0.05)

    const starSprites = new Set(TRAINERS.filter((t) => t.tier === 'star').map((t) => t.sprite))
    expect(new Set(stars.map((p) => p.sprite))).toEqual(starSprites)
  })

  it('spreads everyone else out below the star line', () => {
    const others = trainerPlayers().filter((p) => !isStar(p)).map(averageRating)
    expect(Math.max(...others)).toBeLessThan(STAR_OVERALL)
    expect(Math.min(...others)).toBeLessThan(7)
    for (const p of trainerPlayers()) expect(p.sprite).toBeTruthy()
  })
})

// ---- Development --------------------------------------------------------------------------

describe('development', () => {
  // Batter 1 goes 3-for-3 with a double; batter 2 strikes out three times.
  const game = score([
    'double', 'strikeout', 'groundout', 'groundout',
  ]).atBats
  // Three innings where only slots 1 and 2 bat: renumber so the same two hitters keep coming up.
  const innings = [game, game.map((ab) => ({ ...ab, outcome: ab.outcome === 'double' ? ('single' as const) : ab.outcome })), game]
  const ledger: AtBatFull[] = innings.flatMap((inn, i) =>
    inn.map((ab, j) => ({ ...ab, id: i * 10 + j, seq: i * 10 + j, inning: i + 1 }))
  )

  const hitter: GamePlayer = { player_id: 1, team_id: 1, position: 8, ratings: flat(8) }
  const whiffer: GamePlayer = { player_id: 2, team_id: 1, position: 7, ratings: flat(8) }

  it('reads performance off the ledger in the right direction', () => {
    const good = performanceSignals(hitter, ledger)
    expect(good).toContainEqual(expect.objectContaining({ attribute: 'contact', direction: 1 }))
    expect(good).toContainEqual(expect.objectContaining({ attribute: 'power', direction: 1 }))

    const bad = performanceSignals(whiffer, ledger)
    expect(bad).toContainEqual(expect.objectContaining({ attribute: 'contact', direction: -1 }))
    expect(bad).toContainEqual(expect.objectContaining({ attribute: 'eye', direction: -1 }))
  })

  it('moves a rating about 30% of the time, one point, with the performance', () => {
    // One long stream of dice, the way a season rolls them game after game.
    const rng = seeded(7)
    const signals = performanceSignals(hitter, ledger)
    let rolls = 0
    let moved = 0
    for (let i = 0; i < 2000; i++) {
      const changes = developGame([hitter], ledger, rng)
      rolls += signals.length
      moved += changes.length
      for (const c of changes) {
        expect(Math.abs(c.delta)).toBe(1)
        expect(signals.find((sig) => sig.attribute === c.attribute)?.direction).toBe(c.delta)
      }
    }
    expect(moved / rolls).toBeGreaterThan(DEVELOPMENT_CHANCE - 0.03)
    expect(moved / rolls).toBeLessThan(DEVELOPMENT_CHANCE + 0.03)

    const whifferRng = seeded(8)
    for (let i = 0; i < 200; i++) {
      for (const c of developGame([whiffer], ledger, whifferRng)) expect(c.delta).toBe(-1)
    }
  })

  it('develops stars at a reduced rate', () => {
    const star: GamePlayer = { ...hitter, ratings: flat(12) }
    expect(isStar(star.ratings)).toBe(true)
    const rng = seeded(9)
    let rolls = 0
    let moved = 0
    for (let i = 0; i < 2000; i++) {
      moved += developGame([star], ledger, rng).length
      rolls += performanceSignals(star, ledger).length
    }
    expect(moved / rolls).toBeGreaterThan(STAR_DEVELOPMENT_CHANCE - 0.03)
    expect(moved / rolls).toBeLessThan(STAR_DEVELOPMENT_CHANCE + 0.03)
  })

  it('develops potential stars at double the rate', () => {
    expect(POTENTIAL_DEVELOPMENT_CHANCE).toBe(DEVELOPMENT_CHANCE * 2)
    const prospect: GamePlayer = { ...hitter, potential: true }
    const rng = seeded(11)
    let rolls = 0
    let moved = 0
    for (let i = 0; i < 2000; i++) {
      moved += developGame([prospect], ledger, rng).length
      rolls += performanceSignals(prospect, ledger).length
    }
    expect(moved / rolls).toBeGreaterThan(POTENTIAL_DEVELOPMENT_CHANCE - 0.03)
    expect(moved / rolls).toBeLessThan(POTENTIAL_DEVELOPMENT_CHANCE + 0.03)
  })

  it('treats a potential star who has become a star as a star', () => {
    const arrived: GamePlayer = { ...hitter, ratings: flat(12), potential: true }
    const rng = seeded(12)
    let rolls = 0
    let moved = 0
    for (let i = 0; i < 2000; i++) {
      moved += developGame([arrived], ledger, rng).length
      rolls += performanceSignals(arrived, ledger).length
    }
    expect(moved / rolls).toBeLessThan(STAR_DEVELOPMENT_CHANCE + 0.03)
    expect(isPotentialStar({ ...arrived.ratings, potential_star: 1 })).toBe(false)
    expect(isPotentialStar({ ...flat(8), potential_star: 1 })).toBe(true)
    expect(isPotentialStar({ ...flat(8), potential_star: 0 })).toBe(false)
  })

  it('never pushes a star past the caps', () => {
    const capped: GamePlayer = { ...hitter, ratings: { ...flat(13), contact: STAR_RATING_CAP, power: 14 } }
    const rng = seeded(10)
    for (let i = 0; i < 500; i++) {
      for (const c of developGame([capped], ledger, rng)) {
        expect(c.delta).toBeLessThan(0)
      }
    }

    const nearOverall: GamePlayer = { ...hitter, ratings: { ...flat(STAR_OVERALL_CAP), contact: 13, power: 13 } }
    for (let i = 0; i < 500; i++) {
      const after = { ...nearOverall.ratings }
      for (const c of developGame([nearOverall], ledger, rng)) after[c.attribute] += c.delta
      expect(averageRating(after)).toBeLessThanOrEqual(STAR_OVERALL_CAP)
    }
  })

  it('is deterministic for a given seed', () => {
    expect(developGame([hitter, whiffer], ledger, seeded(42))).toEqual(
      developGame([hitter, whiffer], ledger, seeded(42))
    )
  })
})

// ---- Baserunning calls --------------------------------------------------------------------

describe('runner calls', () => {
  it('puts a runner out when the scorer calls them out', () => {
    const bases: Bases = [r(1), null, null]
    const res = advance({ bases, batter: r(2), outcome: 'single', outs: 0, thrownOut: [true, false, false] })
    expect(res.outsRecorded).toBe(1)
    expect(res.bases).toEqual([r(2), null, null])
    expect(res.events.find((e) => e.runner_id === 1)?.out_on_play).toBe(true)
  })

  it('keeps a run that crossed before a timing-play third out', () => {
    // Runners on second and third, two out: the single scores the runner from third, and the
    // runner from second (not forced) is thrown out trying to follow — the run still counts.
    const bases: Bases = [null, r(1), r(2)]
    const res = advance({ bases, batter: r(3), outcome: 'single', outs: 2, thrownOut: [false, true, false] })
    expect(res.outsRecorded).toBe(1)
    expect(res.runs).toBe(1)
  })

  it('erases runs when the third out is a force', () => {
    // Bases loaded, two out, a single — but the forced runner from first is out at second.
    const bases: Bases = [r(1), r(2), r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'single', outs: 2, thrownOut: [true, false, false] })
    expect(res.outsRecorded).toBe(1)
    expect(res.runs).toBe(0)
    expect(res.events.some((e) => e.scored)).toBe(false)
  })
})

// ---- Scorecard ----------------------------------------------------------------------------

describe('scorecard', () => {
  it('draws each runner in the box where they reached, and shades the run', () => {
    // Single, double (runner to third), sac fly scores him, groundout ends it.
    const { atBats } = score([
      'single',
      'double',
      { outcome: 'sacfly', fielders: '8' },
      { outcome: 'groundout', fielders: '6-3' },
      'strikeout'
    ])
    const card = buildScorecard(atBats, 'top', 7)

    const first = card.rows[0][0]!
    expect(first.scored).toBe(true)
    expect(first.segments).toEqual([
      { from: 0, to: 1, by: null },
      { from: 1, to: 3, by: 2 },
      { from: 3, to: 4, by: 3 }
    ])

    const second = card.rows[1][0]!
    expect(second.scored).toBe(false)
    expect(second.stranded).toBe(true)

    expect(card.rows[2][0]!.outNo).toBe(1)
    expect(card.rows[2][0]!.notation).toBe('SF8')
    expect(card.rows[3][0]!.outNo).toBe(2)
    expect(card.rows[3][0]!.notation).toBe('6-3')
  })

  it('totals runs, hits and left on base per inning', () => {
    const { atBats } = score(['single', 'walk', 'strikeout', 'flyout', 'popout'])
    const card = buildScorecard(atBats, 'top', 7)
    expect(card.innings[0]).toMatchObject({ played: true, r: 0, h: 1, lob: 2 })
    expect(card.rows[4][0]!.endsHalf).toBe(true)
    expect(card.innings[1].played).toBe(false)
    expect(card.slotTotals[0]).toMatchObject({ ab: 1, h: 1 })
    expect(card.slotTotals[1]).toMatchObject({ ab: 0, bb: 1 })
  })

  it('adds a column when the order bats around', () => {
    const plays: OutcomeKind[] = [...Array(9).fill('single'), 'strikeout', 'strikeout', 'strikeout']
    const { atBats } = score(plays)
    const card = buildScorecard(atBats, 'top', 7)
    expect(card.columns.slice(0, 3)).toEqual([
      { inning: 1, sub: 0 },
      { inning: 1, sub: 1 },
      { inning: 2, sub: 0 }
    ])
    expect(card.rows[0][1]?.outcome).toBe('strikeout')
    expect(card.innings[0].span).toBe(2)
    expect(card.totals.r).toBe(atBats.reduce((n, ab) => n + ab.runs_scored, 0))
  })

  it('marks the runner thrown out on the bases in their own box', () => {
    const { atBats } = score(['single', { outcome: 'single', thrownOut: [true, false, false] }])
    const card = buildScorecard(atBats, 'top', 7, { inning: 1, slot: 3 })
    expect(card.rows[0][0]).toMatchObject({ outNo: 1, outFrom: 1 })
    expect(card.live).toEqual({ slot: 3, column: 0 })
  })
})

// ---------------------------------------------------------------------------
// Double plays, the autoplay timeline, and team identity
// ---------------------------------------------------------------------------

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function simLineup(team_id: number, startId: number): SimLineup {
  const ratings = averageRatings()
  return {
    team_id,
    slots: Array.from({ length: 9 }, (_, i) => ({ player_id: startId + i, order_slot: i + 1, position: i + 1, ratings }))
  }
}

/** Every plate appearance of a seeded game, with the state either side. */
function simSteps(seed: number): SimStep[] {
  const ctx: SimContext = { away: simLineup(1, 100), home: simLineup(2, 200), rng: lcg(seed) }
  const steps: SimStep[] = []
  let s = initialState()
  while (!s.isOver) {
    const { state, pa } = simulatePA(s, REGULAR_RULES, ctx)
    steps.push({ pa, before: s, after: state, game: {} as GameWithTeams })
    s = state
  }
  return steps
}

describe('double plays', () => {
  const all = Array.from({ length: 40 }, (_, i) => simSteps(i + 1)).flat()
  const dps = all.filter((s) => s.pa.outcome === 'groundout' && s.pa.outs_recorded === 2)

  it('turns some groundouts with a runner on first into two outs', () => {
    expect(dps.length).toBeGreaterThan(0)
    for (const s of dps) {
      expect(s.before.bases[0]).not.toBeNull()
      expect(s.pa.runners.some((e) => e.from_base === 1 && e.to_base === -1)).toBe(true)
      expect(s.pa.fielders).toMatch(/^\d-\d-\d$/)
    }
  })

  it('never turns two with two out', () => {
    for (const s of all) {
      if (s.before.outs === 2) expect(s.pa.outs_recorded).toBeLessThanOrEqual(1)
      expect(s.pa.outs_before + s.pa.outs_recorded).toBeLessThanOrEqual(3)
    }
  })

  it('moves the forced runners up on every groundout that is not the third out', () => {
    for (const s of all) {
      if (s.pa.outcome !== 'groundout' || s.before.outs + s.pa.outs_recorded >= 3) continue
      for (const e of s.pa.runners) {
        const forced = s.before.bases.slice(0, e.from_base).every((b) => b !== null)
        if (e.from_base >= 1 && forced && e.to_base !== -1) expect(e.to_base).toBeGreaterThan(e.from_base)
      }
    }
  })

  it('erases the run when the double play ends the inning', () => {
    const start: GameState = { ...initialState(), outs: 1, bases: [r(1), null, r(3)] }
    const res = applyOutcome(start, REGULAR_RULES, {
      batter: r(4),
      outcome: 'groundout',
      thrownOut: [true, false, false]
    })
    expect(res.outsRecorded).toBe(2)
    expect(res.runs).toBe(0)
    expect(res.state.half).toBe('bottom')
    expect(res.state.awayScore).toBe(0)
  })
})

describe('autoplay timeline', () => {
  const steps = [1, 2, 3].flatMap(simSteps)

  it('ends every plate appearance on the state the engine left', () => {
    for (const step of steps) {
      const tl = buildTimeline(step)
      expect(tl.length).toBeGreaterThan(0)
      expect(tl[tl.length - 1].state).toEqual(step.after)
      expect(tl.every((s) => s.duration > 0)).toBe(true)
    }
  })

  it('brings each run in one at a time', () => {
    for (const step of steps) {
      const tl = buildTimeline(step)
      const scores = tl.filter((s) => s.kind === 'score')
      expect(scores.length).toBe(step.pa.runs_scored)
      if (scores.length) {
        const last = scores[scores.length - 1].state
        expect(last.awayScore + last.homeScore).toBe(step.after.awayScore + step.after.homeScore)
      }
    }
  })

  it("puts strikeouts in the defense's colours and hits in the offense's", () => {
    for (const step of steps) {
      const play = buildTimeline(step).find((s) => s.kind === 'play')!
      const offense = step.before.half === 'top' ? 'away' : 'home'
      if (step.pa.outcome === 'strikeout') expect(play.fx[0].team).not.toBe(offense)
      if (OUTCOMES[step.pa.outcome].isHit) expect(play.fx[0].team).toBe(offense)
    }
  })

  it('calls a grand slam a grand slam', () => {
    const before: GameState = { ...initialState(), bases: [r(1), r(2), r(3)] }
    const res = applyOutcome(before, REGULAR_RULES, { batter: r(4), outcome: 'homerun' })
    const pa = {
      inning: 1,
      half: 'top',
      batting_team_id: 1,
      batter_id: 4,
      pitcher_id: 101,
      order_slot: 4,
      balls: 0,
      strikes: 0,
      outcome: 'homerun',
      fielders: null,
      rbi: res.rbi,
      outs_before: 0,
      outs_recorded: 0,
      runs_scored: res.runs,
      pitches: [{ seq: 1, kind: 'in_play' }],
      runners: res.events
    } as SimPA
    const tl = buildTimeline({ pa, before, after: res.state, game: {} as GameWithTeams })
    const play = tl.find((s) => s.kind === 'play')!
    expect(play.callouts?.[0]).toMatchObject({ style: 'beam', text: 'GRAND SLAM!', team: 'away' })
    expect(play.fx[0]).toMatchObject({ kind: 'grand_slam', tier: 6, team: 'away' })
    expect(tl.filter((s) => s.kind === 'score')).toHaveLength(4)
    // Each run off the slam lands bigger than the one before, the last at full size.
    const runs = tl.filter((s) => s.kind === 'score').map((s) => s.fx[0])
    expect(runs.map((c) => c.seq)).toEqual([1, 2, 3, 4])
    expect(runs.map((c) => c.tier)).toEqual([3, 4, 5, 6])
  })
})

describe('pixel callouts', () => {
  const steps = [1, 2, 3].flatMap(simSteps)
  // What pixelfx's pixel fonts can draw (the stamp's label uses the small one, which has the same letters).
  const DRAWABLE = /^[0-9A-Zx!?+-.,:/%*'<>=()# ]+$/

  it('calls every pitch and every play, in letters the pixel font has', () => {
    for (const step of steps) {
      const tl = buildTimeline(step)
      for (const s of tl.filter((t) => t.kind === 'pitch')) {
        expect(s.callouts).toHaveLength(1)
        expect(s.callouts![0].style).toBe('pop')
        if (s.pitch === 'foul') expect(s.callouts![0].text).toBe('FOUL')
      }
      expect(tl.find((t) => t.kind === 'play')!.callouts!.length).toBeGreaterThan(0)
      for (const c of tl.flatMap((t) => t.callouts ?? [])) {
        expect(c.text).toMatch(DRAWABLE)
        if (c.label) expect(c.label).toMatch(DRAWABLE)
      }
    }
  })

  it('stamps hits with their base count and marks both outs of a double play', () => {
    const before: GameState = { ...initialState(), bases: [r(1), null, null] }
    const res = applyOutcome(before, REGULAR_RULES, { batter: r(4), outcome: 'groundout', thrownOut: [true, false, false] })
    const pa = {
      inning: 1,
      half: 'top',
      batting_team_id: 1,
      batter_id: 4,
      pitcher_id: 101,
      order_slot: 4,
      balls: 0,
      strikes: 0,
      outcome: 'groundout',
      fielders: '6-4-3',
      rbi: 0,
      outs_before: 0,
      outs_recorded: res.outsRecorded,
      runs_scored: 0,
      pitches: [{ seq: 1, kind: 'in_play' }],
      runners: res.events
    } as SimPA
    const calls = buildTimeline({ pa, before, after: res.state, game: {} as GameWithTeams }).find((s) => s.kind === 'play')!.callouts!
    expect(calls[0]).toMatchObject({ style: 'stamp', label: 'DOUBLE PLAY', team: 'home' })
    expect(calls.filter((c) => c.text === 'OUT').map((c) => c.at)).toEqual([BASE_SPOTS[2], BASE_SPOTS[1]])

    const single = steps.find((st) => st.pa.outcome === 'single')
    if (single) {
      const call = buildTimeline(single).find((s) => s.kind === 'play')!.callouts![0]
      expect(call).toMatchObject({ style: 'stamp', text: '1B', label: 'SINGLE' })
    }
  })

  it('draws every callout as one pixel-text effect over the rest', () => {
    for (const style of ['pop', 'stamp', 'beam', 'ribbon'] as const) {
      const fx = calloutFx('fire', { style, text: 'HI', team: 'away', at: [50, 50] })
      expect(fx).toHaveLength(1)
      expect(fx[0].over).toBe(true)
    }
  })
})

describe('elemental ball', () => {
  it('draws a ball and a glowing streak along its path', () => {
    const f = createFrame(160, 160)
    const fx = createFx(ballTrail, {
      x: 20,
      y: 20,
      path: [[0, 0], [100, 100]],
      travel: 0.5,
      palette: elementRamp('fire'),
      style: 'ember',
      radius: 2.5,
      streak: 0.2,
      seed: 3
    })
    for (let i = 0; i < 15; i++) fx.update(1 / 60)
    fx.draw(f)
    expect(f.color.some((c) => c !== 0)).toBe(true)
    expect(f.light.some((c) => c !== 0)).toBe(true)
    // Halfway along by now: nothing drawn past the ball.
    expect(f.color[150 * 160 + 150]).toBe(0)
  })

  it("pitches in the pitcher's element, hits in the batter's, throws in the fielders'", () => {
    const ball = { path: [[50, 62], [50, 86], [40, 70], [50, 42], [72, 64]] as Array<[number, number]>, arc: 'ground' as const }
    const fx = ballFx('fire', 'water', ball, false, 1250, false)
    expect(fx.map((s) => s.palette)).toEqual([elementRamp('fire'), elementRamp('water'), elementRamp('fire')])
    // Each leg takes the same time, and each part starts as the last one ends.
    const leg = 1.0 / 4
    expect(fx.map((s) => s.delay ?? 0)).toEqual([0, leg, 2 * leg])
    expect(fx.map((s) => s.opts?.travel)).toEqual([leg, leg, 2 * leg])
    expect(ballFx('fire', 'water', { path: [[50, 62], [50, 86]], arc: 'line' }, true, 650, false)).toHaveLength(1)
  })
})

describe('team identity', () => {
  it('lists real types for every Pokémon, once each', () => {
    const ids = new Set<string>()
    for (const p of POKEMON) {
      expect(p.types.length).toBeGreaterThanOrEqual(1)
      expect(p.types.every(isElement)).toBe(true)
      expect(ids.has(p.id)).toBe(false)
      ids.add(p.id)
    }
    for (const e of ELEMENTS) expect(POKEMON.some((p) => p.types.includes(e))).toBe(true)
  })

  it('gives an existing team the same Pokémon every time, wearing its type', () => {
    const a = defaultTeamIdentity('River Hawks')
    expect(defaultTeamIdentity('  river hawks ')).toEqual(a)
    expect(findPokemon(a.pokemon)?.types).toContain(a.element)
  })
})

describe('element effects', () => {
  const ids = (specs: FxSpec[]): string => specs.map((s) => s.id).join('+')

  it('gives singles, doubles and triples their own effect for every element', () => {
    for (const e of ELEMENTS) {
      const hits = (['single', 'double', 'triple'] as const).map((k) => ids(fieldFx(e, k, 2, [50, 40], false)))
      expect(new Set(hits).size, e).toBe(3)
    }
  })

  it('lands each run off one hit bigger and brighter than the last', () => {
    for (const e of ELEMENTS) {
      const runs = [1, 2, 3, 4].map((n) => fieldFx(e, 'run', 2, [50, 86], false, n))
      for (let n = 1; n < 4; n++) {
        expect(runs[n][0].scale!, e).toBeGreaterThan(runs[n - 1][0].scale!)
        expect(runs[n][0].light!, e).toBeGreaterThan(runs[n - 1][0].light!)
        expect(runs[n].length, e).toBeGreaterThan(runs[n - 1].length)
      }
    }
  })
})
