import { describe, expect, it } from 'vitest'
import { ARCHETYPES, classify, generatePlayers } from '../src/shared/engine/generate'
import {
  ATTRIBUTE_KEYS,
  RATING_MAX,
  RATING_MIN,
  averageRating,
  averageRatings
} from '../src/shared/engine/ratings'
import { seeded } from '../src/shared/engine/rng'

const opts = {
  count: 200,
  minQuality: 6,
  maxQuality: 10,
  archetype: null as null
}

describe('generating players', () => {
  it('makes the number of players asked for', () => {
    expect(generatePlayers(seeded(1), { ...opts, count: 36 })).toHaveLength(36)
  })

  it('never produces a rating outside the legal range', () => {
    const players = generatePlayers(seeded(2), opts)
    for (const p of players) {
      for (const key of ATTRIBUTE_KEYS) {
        expect(p[key]).toBeGreaterThanOrEqual(RATING_MIN)
        expect(p[key]).toBeLessThanOrEqual(RATING_MAX)
      }
    }
  })

  it('gives everyone a distinct name', () => {
    const players = generatePlayers(seeded(3), { ...opts, count: 120 })
    expect(new Set(players.map((p) => p.name)).size).toBe(120)
  })

  it('does not reuse a name that is already taken', () => {
    const first = generatePlayers(seeded(4), { ...opts, count: 40 })
    const second = generatePlayers(seeded(5), {
      ...opts,
      count: 40,
      taken: first.map((p) => p.name)
    })
    const clash = second.filter((p) => first.some((f) => f.name === p.name))
    expect(clash).toEqual([])
  })

  it('is reproducible from a seed', () => {
    const a = generatePlayers(seeded(99), opts)
    const b = generatePlayers(seeded(99), opts)
    expect(a).toEqual(b)
  })

  it('respects the quality band when no archetype bends it', () => {
    const players = generatePlayers(seeded(6), {
      count: 300,
      minQuality: 5,
      maxQuality: 7,
      archetype: 'balanced'
    })
    for (const p of players) {
      for (const key of ATTRIBUTE_KEYS) {
        expect(p[key]).toBeGreaterThanOrEqual(5)
        expect(p[key]).toBeLessThanOrEqual(7)
      }
    }
  })

  it('a low quality band really does produce weak players', () => {
    const weak = generatePlayers(seeded(7), { ...opts, count: 100, minQuality: 2, maxQuality: 4 })
    const strong = generatePlayers(seeded(7), { ...opts, count: 100, minQuality: 12, maxQuality: 14 })
    const mean = (list: typeof weak): number =>
      list.reduce((sum, p) => sum + ATTRIBUTE_KEYS.reduce((s, k) => s + p[k], 0), 0) /
      (list.length * ATTRIBUTE_KEYS.length)
    expect(mean(weak)).toBeLessThan(mean(strong) - 5)
  })
})

/** The whole point of an archetype is that it is visible in the numbers. */
describe('archetypes actually specialise', () => {
  const mean = (key: string, kind: (typeof ARCHETYPES)[number]['key']): number => {
    const players = generatePlayers(seeded(11), {
      count: 250,
      minQuality: 5,
      maxQuality: 11,
      archetype: kind
    })
    return players.reduce((sum, p) => sum + (p as unknown as Record<string, number>)[key], 0) / players.length
  }

  it('a slugger out-powers a contact hitter, who out-hits the slugger for average', () => {
    expect(mean('power', 'slugger')).toBeGreaterThan(mean('power', 'contact') + 3)
    expect(mean('contact', 'contact')).toBeGreaterThan(mean('contact', 'slugger') + 1)
    expect(mean('eye', 'contact')).toBeGreaterThan(mean('eye', 'slugger') + 2)
  })

  it('a speedster is the fastest thing on the field', () => {
    for (const other of ['slugger', 'defender', 'ace', 'balanced'] as const) {
      expect(mean('speed', 'speedster')).toBeGreaterThan(mean('speed', other))
    }
  })

  it('a defensive specialist has the best glove and arm', () => {
    for (const other of ['slugger', 'contact', 'speedster', 'balanced'] as const) {
      expect(mean('fielding', 'defender')).toBeGreaterThan(mean('fielding', other))
      expect(mean('arm', 'defender')).toBeGreaterThan(mean('arm', other))
    }
  })

  it('an ace has the pitching ratings and pays for it at the plate', () => {
    for (const other of ['slugger', 'contact', 'defender', 'balanced'] as const) {
      expect(mean('control', 'ace')).toBeGreaterThan(mean('control', other))
      expect(mean('velocity', 'ace')).toBeGreaterThan(mean('velocity', other))
    }
    expect(mean('contact', 'ace')).toBeLessThan(mean('contact', 'contact'))
  })

  it('leaving the archetype open produces a mix, not one type', () => {
    const players = generatePlayers(seeded(12), { ...opts, count: 200, archetype: null })
    // If everyone came out the same, power would barely vary. A real mix spreads it.
    const powers = players.map((p) => p.power)
    const spread = Math.max(...powers) - Math.min(...powers)
    expect(spread).toBeGreaterThan(5)
  })
})

/**
 * The Players page reads a specialty back out of the ratings rather than storing it, so the
 * label can never contradict the numbers next to it. These pin down that it actually works —
 * and, just as importantly, that it doesn't invent specialties out of noise.
 */
describe('reading a specialty back out of the ratings', () => {
  const recoveryRate = (kind: (typeof ARCHETYPES)[number]['key']): number => {
    const players = generatePlayers(seeded(42), {
      count: 200,
      minQuality: 5,
      maxQuality: 11,
      archetype: kind
    })
    const right = players.filter((p) => classify(p).key === kind).length
    return right / players.length
  }

  it('recognises each specialist most of the time', () => {
    for (const kind of ['slugger', 'contact', 'speedster', 'defender', 'ace'] as const) {
      expect(recoveryRate(kind)).toBeGreaterThan(0.7)
    }
  })

  it('calls an ordinary player ordinary, rather than inventing a specialty', () => {
    expect(recoveryRate('balanced')).toBeGreaterThan(0.7)
  })

  it('a dead-average player is balanced', () => {
    expect(classify(averageRatings()).key).toBe('balanced')
  })

  it('an obvious slugger is a Slugger', () => {
    expect(
      classify({
        ...averageRatings(),
        power: 15,
        contact: 11,
        speed: 3,
        eye: 5
      }).key
    ).toBe('slugger')
  })

  it('an obvious pitcher is an Ace', () => {
    expect(
      classify({ ...averageRatings(), control: 15, velocity: 15, contact: 4, power: 3 }).key
    ).toBe('ace')
  })

  it('follows the ratings when they change — the label is never stale', () => {
    const slugger = { ...averageRatings(), power: 15, contact: 11, speed: 3, eye: 5 }
    expect(classify(slugger).key).toBe('slugger')

    // Drop the power that made them a slugger and they stop being one. A stored archetype
    // would still be claiming they hit for power.
    const declined = { ...slugger, power: 4 }
    expect(classify(declined).key).not.toBe('slugger')
  })
})

describe('the overall rating', () => {
  it('is the plain average of the eight ratings', () => {
    expect(averageRating(averageRatings())).toBe(8)
    expect(
      averageRating({
        contact: 10,
        power: 10,
        eye: 10,
        speed: 10,
        fielding: 6,
        arm: 6,
        control: 6,
        velocity: 6
      })
    ).toBe(8)
  })
})
