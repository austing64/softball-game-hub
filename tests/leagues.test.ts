import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAJOR_SHARE,
  POOL_VARIANCE,
  POTENTIAL_STAR_CHANCE,
  PROMOTION_SPOTS,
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
} from '@shared/engine/leagues'
import { averageRating, isStar } from '@shared/engine/ratings'
import { seeded } from '@shared/engine/rng'
import { trainerPlayers } from '@shared/engine/trainers'

const trainers = trainerPlayers().map((p, i) => ({ ...p, id: i + 1 }))

describe('the cutoff line', () => {
  it('splits the player base at the major-league share', () => {
    const overalls = [10, 9, 8, 7, 6, 5]
    expect(cutoffLine(overalls, 0.5)).toBe(7.5)
    expect(cutoffLine(overalls, 1 / 3)).toBe(8.5)
    expect(cutoffLine([], 0.5)).toBe(0)
  })

  it('is sized by the leagues that draw from the pools', () => {
    expect(majorShareOf(8, 4)).toBeCloseTo(2 / 3)
    expect(majorShareOf(6, 0)).toBe(DEFAULT_MAJOR_SHARE)
    expect(majorShareOf(0, 0)).toBe(DEFAULT_MAJOR_SHARE)
  })

  it('without scouting noise, is an exact quality cut', () => {
    const { line, grades } = sortIntoPools(trainers, 0.5, seeded(1), 0)
    for (const g of grades) expect(g.league).toBe(g.overall >= line ? 'major' : 'minor')
  })
})

describe('sorting the trainers into pools, ±12%', () => {
  const rng = seeded(2026)
  const runs = Array.from({ length: 40 }, () => sortIntoPools(trainers, 0.5, rng))
  const { line } = runs[0]
  const [low, high] = bubble(line, POOL_VARIANCE)

  it('never sends a clear major-leaguer down or a clear minor-leaguer up', () => {
    for (const { grades } of runs) {
      for (const g of grades) {
        if (g.overall >= high) expect(g.league).toBe('major')
        if (g.overall < low) expect(g.league).toBe('minor')
      }
    }
  })

  it('scouts within ±12% of the true overall', () => {
    for (const g of runs[0].grades) {
      expect(Math.abs(g.scouted - g.overall)).toBeLessThanOrEqual(g.overall * POOL_VARIANCE + 1e-9)
    }
  })

  it('every all-star is major-league grade', () => {
    const stars = new Set(trainers.filter(isStar).map((t) => t.id))
    for (const { grades } of runs) {
      for (const g of grades) if (stars.has(g.id)) expect(g.league).toBe('major')
    }
  })

  it('players near the line land on either side, from one sort to the next', () => {
    const onTheBubble = trainers.filter((t) => {
      const o = averageRating(t)
      return o >= low && o < high
    })
    expect(onTheBubble.length).toBeGreaterThan(0)
    const flipped = onTheBubble.filter((t) => {
      const seen = new Set(runs.map((r) => r.grades.find((g) => g.id === t.id)!.league))
      return seen.size === 2
    })
    expect(flipped.length / onTheBubble.length).toBeGreaterThan(0.5)
  })

  it('lands roughly at the share it aims for', () => {
    for (const { grades } of runs) {
      const major = grades.filter((g) => g.league === 'major').length / grades.length
      expect(major).toBeGreaterThan(0.35)
      expect(major).toBeLessThan(0.65)
    }
  })

  it('is reproducible from its seed', () => {
    const a = sortIntoPools(trainers, 0.5, seeded(99)).grades.map((g) => g.league)
    const b = sortIntoPools(trainers, 0.5, seeded(99)).grades.map((g) => g.league)
    expect(a).toEqual(b)
  })
})

describe('promotion and relegation', () => {
  it('swaps three each way when both leagues are big enough', () => {
    expect(PROMOTION_SPOTS).toBe(3)
    expect(promotionSpots(8, 6)).toBe(3)
    expect(promotionSpots(12, 12)).toBe(3)
  })

  it('never swaps more than half of either league', () => {
    expect(promotionSpots(4, 4)).toBe(2)
    expect(promotionSpots(8, 3)).toBe(1)
    expect(promotionSpots(8, 1)).toBe(0)
    expect(promotionSpots(0, 6)).toBe(0)
  })

  it('takes the top of the minors and the bottom of the majors', () => {
    const major = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7']
    const minor = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6']
    const { promoted, relegated } = promotion(major, minor)
    expect(promoted).toEqual(['m1', 'm2', 'm3'])
    expect(relegated).toEqual(['M5', 'M6', 'M7'])
  })

  it('moves nobody when there is no second league', () => {
    expect(promotion(['A', 'B', 'C', 'D'], [])).toEqual({ promoted: [], relegated: [] })
  })
})

describe('potential stars', () => {
  const line = (id: number, o: Partial<SeasonLine> = {}): SeasonLine => ({
    id,
    overall: 8,
    ab: 0,
    h: 0,
    bb: 0,
    tb: 0,
    outs: 0,
    runsAllowed: 0,
    ...o
  })

  it('is a 70% shot', () => {
    expect(POTENTIAL_STAR_CHANCE).toBe(0.7)
  })

  it('values a season in runs: runs created at the plate, runs saved on the mound', () => {
    // (H + BB) × TB / (AB + BB) = (30 + 10) × 50 / (90 + 10) = 20
    expect(seasonValue(line(1, { ab: 90, h: 30, bb: 10, tb: 50 }), 0.2)).toBe(20)
    // 150 outs at 0.2 runs an out is 30 runs from an average arm; this one allowed 20.
    expect(seasonValue(line(2, { outs: 150, runsAllowed: 20 }), 0.2)).toBe(10)
    expect(seasonValue(line(3, { outs: 150, runsAllowed: 40 }), 0.2)).toBe(-10)
  })

  it('picks the most valuable player, two-way players counting both sides', () => {
    const slugger = line(1, { ab: 40, h: 16, bb: 4, tb: 30 })
    const ace = line(2, { outs: 120, runsAllowed: 8 })
    const twoWay = line(3, { ab: 40, h: 12, bb: 4, tb: 20, outs: 60, runsAllowed: 6 })
    const values = [slugger, ace, twoWay].map((l) => seasonValue(l, 0.2))
    const best = [slugger, ace, twoWay][values.indexOf(Math.max(...values))]
    expect(topPerformer([slugger, ace, twoWay], 0.2)?.id).toBe(best.id)
  })

  it('skips players who never played, and breaks ties on overall', () => {
    expect(topPerformer([line(1), line(2)], 0.2)).toBeNull()
    expect(topPerformer([line(1, { overall: 13 }), line(2, { ab: 3 })], 0.2)?.id).toBe(2)
    const twin = { ab: 10, h: 3, bb: 1, tb: 4 }
    expect(topPerformer([line(1, { ...twin, overall: 9 }), line(2, { ...twin, overall: 10 })], 0.2)?.id).toBe(2)
  })
})

describe('auto-cuts', () => {
  const line = (id: number, o: Partial<SeasonLine> = {}): SeasonLine => ({
    id,
    overall: 8,
    ab: 0,
    h: 0,
    bb: 0,
    tb: 0,
    outs: 0,
    runsAllowed: 0,
    ...o
  })

  it('cuts the two weakest performers, worst first', () => {
    const roster = [
      line(1, { ab: 40, h: 16, bb: 4, tb: 30 }),
      line(2, { ab: 40, h: 6, bb: 2, tb: 7 }),
      line(3, { outs: 60, runsAllowed: 20 }), // a bad arm costs runs: below zero
      line(4, { ab: 40, h: 12, bb: 4, tb: 18 })
    ]
    expect(worstPerformers(roster, 0.2, 2).map((l) => l.id)).toEqual([3, 2])
  })

  it('counts a player who never played as worth nothing, and breaks ties on overall', () => {
    const roster = [line(1, { ab: 10, h: 3, bb: 1, tb: 4 }), line(2, { overall: 12 }), line(3, { overall: 5 })]
    expect(worstPerformers(roster, 0.2, 2).map((l) => l.id)).toEqual([3, 2])
  })
})
