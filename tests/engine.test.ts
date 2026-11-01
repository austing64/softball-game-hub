import { describe, expect, it } from 'vitest'
import { advance, emptyBases, type Bases } from '@shared/engine/advance'
import {
  applyOutcome,
  applyPitch,
  initialState,
  PLAYOFF_RULES,
  REGULAR_RULES
} from '@shared/engine/state'
import { LEAGUE_BASE, averageRatings, mult, ratingTier, ATTRIBUTES } from '@shared/engine/ratings'
import { outcomeWeights, simulateToEnd, type SimContext, type SimLineup } from '@shared/engine/simulate'
import type { GameState, OutcomeKind, Ratings, Runner } from '@shared/types'

const r = (id: number, slot = id): Runner => ({ player_id: id, order_slot: slot })

describe('count', () => {
  it('walks on four balls', () => {
    let s = initialState()
    let forced: OutcomeKind | null = null
    for (let i = 0; i < 4; i++) {
      const res = applyPitch(s, 'ball')
      s = res.state
      forced = res.forced
    }
    expect(s.balls).toBe(4)
    expect(forced).toBe('walk')
  })

  it('strikes out on three strikes', () => {
    let s = initialState()
    let forced: OutcomeKind | null = null
    for (let i = 0; i < 3; i++) {
      const res = applyPitch(s, 'strike')
      s = res.state
      forced = res.forced
    }
    expect(forced).toBe('strikeout')
  })

  it('does not strike out on a foul with two strikes', () => {
    let s = initialState()
    s = applyPitch(s, 'strike').state
    s = applyPitch(s, 'strike').state
    const res = applyPitch(s, 'foul')
    expect(res.forced).toBeNull()
    expect(res.state.strikes).toBe(2)
  })
})

describe('advancement', () => {
  it('a grand slam scores four', () => {
    const bases: Bases = [r(1), r(2), r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'homerun', outs: 0 })
    expect(res.runs).toBe(4)
    expect(res.rbi).toBe(4)
    expect(res.bases).toEqual(emptyBases())
  })

  it('a single moves everyone up one base by default', () => {
    const bases: Bases = [r(1), null, r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'single', outs: 0 })
    expect(res.runs).toBe(1) // the runner from third comes home
    expect(res.rbi).toBe(1)
    expect(res.bases[0]?.player_id).toBe(4) // batter on first
    expect(res.bases[1]?.player_id).toBe(1) // runner from first to second
    expect(res.bases[2]).toBeNull()
  })

  it('sends a runner home from second on a single when told to', () => {
    const bases: Bases = [null, r(2), null]
    const res = advance({ bases, batter: r(4), outcome: 'single', outs: 0, extra: [0, 1, 0] })
    expect(res.runs).toBe(1)
    expect(res.rbi).toBe(1)
    expect(res.bases[0]?.player_id).toBe(4)
  })

  it('only forces runners on a walk', () => {
    const bases: Bases = [r(1), null, r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'walk', outs: 0 })
    expect(res.runs).toBe(0)
    expect(res.bases[0]?.player_id).toBe(4)
    expect(res.bases[1]?.player_id).toBe(1)
    expect(res.bases[2]?.player_id).toBe(3) // not forced, stays put
  })

  it('walks in a run with the bases loaded', () => {
    const bases: Bases = [r(1), r(2), r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'walk', outs: 0 })
    expect(res.runs).toBe(1)
    expect(res.rbi).toBe(1)
  })

  it('scores the runner from third on a sac fly', () => {
    const bases: Bases = [null, null, r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'sacfly', outs: 1 })
    expect(res.runs).toBe(1)
    expect(res.rbi).toBe(1)
    expect(res.outsRecorded).toBe(1)
  })

  it("retires the lead runner on a fielder's choice", () => {
    const bases: Bases = [r(1), null, null]
    const res = advance({ bases, batter: r(4), outcome: 'fielders_choice', outs: 0 })
    expect(res.outsRecorded).toBe(1)
    expect(res.bases[0]?.player_id).toBe(4) // batter reaches
    expect(res.bases[1]).toBeNull() // runner from first was thrown out
  })

  it('credits no RBI on an error', () => {
    const bases: Bases = [null, null, r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'error', outs: 0 })
    expect(res.runs).toBe(1)
    expect(res.rbi).toBe(0)
  })

  it('does not score a run on a third-out batter out', () => {
    const bases: Bases = [null, null, r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'groundout', outs: 2, extra: [0, 0, 1] })
    expect(res.runs).toBe(0)
  })

  it('moves forced runners up on a groundout', () => {
    const bases: Bases = [r(1), r(2), null]
    const res = advance({ bases, batter: r(4), outcome: 'groundout', outs: 0 })
    expect(res.outsRecorded).toBe(1)
    expect(res.bases[0]).toBeNull()
    expect(res.bases[1]?.player_id).toBe(1)
    expect(res.bases[2]?.player_id).toBe(2)
  })

  it('holds runners who are not forced on a groundout unless sent', () => {
    const bases: Bases = [null, r(2), r(3)]
    const held = advance({ bases, batter: r(4), outcome: 'groundout', outs: 0 })
    expect(held.runs).toBe(0)
    expect(held.bases[1]?.player_id).toBe(2)
    expect(held.bases[2]?.player_id).toBe(3)

    const sent = advance({ bases, batter: r(4), outcome: 'groundout', outs: 1, extra: [0, 1, 1] })
    expect(sent.runs).toBe(1)
    expect(sent.rbi).toBe(1) // a productive out drives in the run
    expect(sent.bases[2]?.player_id).toBe(2)
  })

  it('scores a run on a double play with nobody out, but credits no RBI', () => {
    const bases: Bases = [r(1), r(2), r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'groundout', outs: 0, thrownOut: [true, false, false] })
    expect(res.outsRecorded).toBe(2)
    expect(res.runs).toBe(1)
    expect(res.rbi).toBe(0)
    expect(res.bases[0]).toBeNull()
    expect(res.bases[1]).toBeNull()
    expect(res.bases[2]?.player_id).toBe(2)
  })

  it('erases the run when a double play is the third out', () => {
    const bases: Bases = [r(1), r(2), r(3)]
    const res = advance({ bases, batter: r(4), outcome: 'groundout', outs: 1, thrownOut: [true, false, false] })
    expect(res.runs).toBe(0)
  })

  it('lets a runner tag up from second on a flyout', () => {
    const bases: Bases = [null, r(2), null]
    const res = advance({ bases, batter: r(4), outcome: 'flyout', outs: 0, extra: [0, 1, 0] })
    expect(res.outsRecorded).toBe(1)
    expect(res.bases[2]?.player_id).toBe(2)
  })
})

describe('game flow', () => {
  const bat = (s: GameState, outcome: OutcomeKind, rules = REGULAR_RULES): GameState =>
    applyOutcome(s, rules, { batter: r(s.lineupIdx.away + 1), outcome }).state

  it('flips the half-inning after three outs', () => {
    let s = initialState()
    s = bat(s, 'groundout')
    s = bat(s, 'groundout')
    expect(s.half).toBe('top')
    s = bat(s, 'groundout')
    expect(s.half).toBe('bottom')
    expect(s.outs).toBe(0)
    expect(s.inning).toBe(1)
  })

  it('advances the batting order and wraps at nine', () => {
    let s = initialState()
    for (let i = 0; i < 9; i++) s = applyOutcome(s, REGULAR_RULES, { batter: r(i + 1), outcome: 'single' }).state
    expect(s.lineupIdx.away).toBe(0)
  })

  it('ends the game when the home team leads after the top of the seventh', () => {
    let s = initialState()
    s.inning = 7
    s.half = 'top'
    s.homeScore = 5
    s.awayScore = 2
    s = bat(s, 'groundout')
    s = bat(s, 'groundout')
    s = bat(s, 'groundout')
    expect(s.isOver).toBe(true) // home doesn't bat in the bottom of the 7th
  })

  it('lets a regular-season game end in a tie', () => {
    let s = initialState()
    s.inning = 7
    s.half = 'bottom'
    s.homeScore = 3
    s.awayScore = 3
    s = applyOutcome(s, REGULAR_RULES, { batter: r(1), outcome: 'groundout' }).state
    s = applyOutcome(s, REGULAR_RULES, { batter: r(2), outcome: 'groundout' }).state
    s = applyOutcome(s, REGULAR_RULES, { batter: r(3), outcome: 'groundout' }).state
    expect(s.isOver).toBe(true)
    expect(s.homeScore).toBe(s.awayScore)
  })

  it('sends a tied playoff game to extra innings', () => {
    let s = initialState()
    s.inning = 7
    s.half = 'bottom'
    s.homeScore = 3
    s.awayScore = 3
    for (let i = 0; i < 3; i++) {
      s = applyOutcome(s, PLAYOFF_RULES, { batter: r(i + 1), outcome: 'groundout' }).state
    }
    expect(s.isOver).toBe(false)
    expect(s.inning).toBe(8)
    expect(s.half).toBe('top')
  })

  it('ends on a walk-off', () => {
    let s = initialState()
    s.inning = 7
    s.half = 'bottom'
    s.homeScore = 3
    s.awayScore = 4
    s.bases = [r(1), r(2), r(3)]
    const res = applyOutcome(s, REGULAR_RULES, { batter: r(4), outcome: 'homerun' })
    expect(res.state.isOver).toBe(true)
    expect(res.state.homeScore).toBe(7)
  })
})

describe('ratings', () => {
  it('treats 8 as neutral and moves in the right direction', () => {
    expect(mult(8)).toBeCloseTo(1, 5)
    expect(mult(15)).toBeGreaterThan(1)
    expect(mult(1)).toBeLessThan(1)
  })

  it('labels the tiers', () => {
    expect(ratingTier(2)).toBe('Poor')
    expect(ratingTier(8)).toBe('Average')
    expect(ratingTier(15)).toBe('Elite')
  })

  it('documents every attribute the simulator uses', () => {
    expect(ATTRIBUTES).toHaveLength(8)
    for (const a of ATTRIBUTES) {
      expect(a.detail.length).toBeGreaterThan(40)
      expect(a.label.length).toBeGreaterThan(0)
    }
  })

  it('leaves the league baseline alone for average players', () => {
    const avg = averageRatings()
    const w = outcomeWeights(avg, avg, 8)
    expect(w.strikeout).toBeCloseTo(LEAGUE_BASE.strikeout, 5)
    expect(w.walk).toBeCloseTo(LEAGUE_BASE.walk, 5)
    expect(w.homerun).toBeCloseTo(LEAGUE_BASE.homerun, 5)
  })

  it('makes contact hitters whiff less and power hitters slug more', () => {
    const avg = averageRatings()
    const contactHitter: Ratings = { ...avg, contact: 15 }
    const slugger: Ratings = { ...avg, power: 15 }
    expect(outcomeWeights(contactHitter, avg, 8).strikeout).toBeLessThan(outcomeWeights(avg, avg, 8).strikeout)
    expect(outcomeWeights(slugger, avg, 8).homerun).toBeGreaterThan(outcomeWeights(avg, avg, 8).homerun * 1.5)
  })

  it('makes a patient hitter walk more and a wild pitcher walk more batters', () => {
    const avg = averageRatings()
    const patient: Ratings = { ...avg, eye: 15 }
    const wild: Ratings = { ...avg, control: 1 }
    expect(outcomeWeights(patient, avg, 8).walk).toBeGreaterThan(outcomeWeights(avg, avg, 8).walk)
    expect(outcomeWeights(avg, wild, 8).walk).toBeGreaterThan(outcomeWeights(avg, avg, 8).walk)
  })

  it('lets a bad defense give up more hits', () => {
    const avg = averageRatings()
    expect(outcomeWeights(avg, avg, 2).single).toBeGreaterThan(outcomeWeights(avg, avg, 14).single)
    expect(outcomeWeights(avg, avg, 2).groundout).toBeLessThan(outcomeWeights(avg, avg, 14).groundout)
  })
})

// A deterministic RNG so the simulation tests can't flake.
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function lineup(team_id: number, ratings: Ratings, startId: number): SimLineup {
  return {
    team_id,
    slots: Array.from({ length: 9 }, (_, i) => ({
      player_id: startId + i,
      order_slot: i + 1,
      position: i + 1,
      ratings
    }))
  }
}

describe('simulation', () => {
  it('plays a complete, legal game', () => {
    const avg = averageRatings()
    const ctx: SimContext = {
      away: lineup(1, avg, 100),
      home: lineup(2, avg, 200),
      rng: seeded(42)
    }
    const { state, pas } = simulateToEnd(initialState(), REGULAR_RULES, ctx)

    expect(state.isOver).toBe(true)
    expect(state.inning).toBeGreaterThanOrEqual(7)
    expect(pas.length).toBeGreaterThan(30)

    // Every run in the box score is accounted for by a plate appearance.
    const awayRuns = pas.filter((p) => p.half === 'top').reduce((s, p) => s + p.runs_scored, 0)
    const homeRuns = pas.filter((p) => p.half === 'bottom').reduce((s, p) => s + p.runs_scored, 0)
    expect(awayRuns).toBe(state.awayScore)
    expect(homeRuns).toBe(state.homeScore)

    // Each half-inning records exactly three outs (except a half cut short by the game ending).
    const halves = new Map<string, number>()
    for (const p of pas) {
      const key = `${p.inning}-${p.half}`
      halves.set(key, (halves.get(key) ?? 0) + p.outs_recorded)
    }
    for (const outs of halves.values()) expect(outs).toBeLessThanOrEqual(3)
  })

  it('never ties a playoff game', () => {
    const avg = averageRatings()
    for (let seed = 1; seed <= 25; seed++) {
      const ctx: SimContext = { away: lineup(1, avg, 100), home: lineup(2, avg, 200), rng: seeded(seed) }
      const { state } = simulateToEnd(initialState(), { innings: 7, extraInnings: true }, ctx)
      expect(state.isOver).toBe(true)
      expect(state.awayScore).not.toBe(state.homeScore)
    }
  })

  it('makes a stacked lineup beat a weak one over a season', () => {
    const avg = averageRatings()
    const stars: Ratings = { ...avg, contact: 14, power: 14, eye: 13, speed: 13 }
    const scrubs: Ratings = { ...avg, contact: 3, power: 3, eye: 3, speed: 3 }

    let starRuns = 0
    let scrubRuns = 0
    for (let seed = 1; seed <= 40; seed++) {
      const ctx: SimContext = {
        away: lineup(1, stars, 100),
        home: lineup(2, scrubs, 200),
        rng: seeded(seed * 7919)
      }
      const { state } = simulateToEnd(initialState(), REGULAR_RULES, ctx)
      starRuns += state.awayScore
      scrubRuns += state.homeScore
    }
    expect(starRuns).toBeGreaterThan(scrubRuns * 1.5)
  })

  it('produces a believable league-average stat line over many at-bats', () => {
    const avg = averageRatings()
    let k = 0
    let bb = 0
    let hits = 0
    let pa = 0
    for (let seed = 1; seed <= 60; seed++) {
      const ctx: SimContext = { away: lineup(1, avg, 100), home: lineup(2, avg, 200), rng: seeded(seed * 104729) }
      const { pas } = simulateToEnd(initialState(), REGULAR_RULES, ctx)
      for (const p of pas) {
        pa++
        if (p.outcome === 'strikeout') k++
        if (p.outcome === 'walk') bb++
        if (['single', 'double', 'triple', 'homerun'].includes(p.outcome)) hits++
      }
    }
    expect(pa).toBeGreaterThan(3000)
    // Rates should sit near the league baselines, within sampling noise.
    expect(k / pa).toBeGreaterThan(0.04)
    expect(k / pa).toBeLessThan(0.13)
    expect(bb / pa).toBeGreaterThan(0.05)
    expect(bb / pa).toBeLessThan(0.14)
    expect(hits / pa).toBeGreaterThan(0.2)
    expect(hits / pa).toBeLessThan(0.4)
  })
})
