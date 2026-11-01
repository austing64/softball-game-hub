import { describe, expect, it } from 'vitest'
import {
  ALLSTAR_IMPROVED,
  ALLSTAR_SQUAD,
  allStarPokemon,
  best,
  crown,
  gameScore,
  pickAllStars,
  type AllStarCandidate
} from '../src/shared/engine/awards'
import { seeded } from '../src/shared/engine/rng'

function candidate(id: number, value: number, extra: Partial<AllStarCandidate> = {}): AllStarCandidate {
  return {
    id,
    team_id: id % 4,
    value,
    improvement: 0,
    outs: 0,
    pitchValue: 0,
    contact: 8,
    power: 8,
    eye: 8,
    speed: 8,
    fielding: 8,
    arm: 8,
    control: 8,
    velocity: 8,
    ...extra
  }
}

describe('stat crowns', () => {
  it('shares a crown on a tie', () => {
    const rows = [{ id: 1, hr: 4 }, { id: 2, hr: 4 }, { id: 3, hr: 1 }]
    expect(crown(rows, (r) => r.hr).map((r) => r.id)).toEqual([1, 2])
  })

  it('gives no crown when nobody did it', () => {
    expect(crown([{ hr: 0 }, { hr: 0 }], (r) => r.hr)).toEqual([])
  })

  it('breaks ties for single-winner awards', () => {
    const rows = [{ id: 1, v: 2, g: 5 }, { id: 2, v: 2, g: 9 }]
    expect(best(rows, (r) => r.v, (r) => r.g)?.id).toBe(2)
    expect(best([], (r: { v: number }) => r.v)).toBeNull()
  })
})

describe('gameScore', () => {
  it('rewards a big day at the plate over a quiet one', () => {
    const quiet = { ab: 4, h: 0, bb: 0, tb: 0, rbi: 0, r: 0, outs: 0, runs_allowed: 0, pitch_k: 0 }
    const big = { ab: 4, h: 3, bb: 0, tb: 7, rbi: 4, r: 2, outs: 0, runs_allowed: 0, pitch_k: 0 }
    expect(gameScore(big, 0.2)).toBeGreaterThan(gameScore(quiet, 0.2))
  })

  it('credits a pitcher for runs saved', () => {
    const gem = { ab: 0, h: 0, bb: 0, tb: 0, rbi: 0, r: 0, outs: 21, runs_allowed: 0, pitch_k: 8 }
    const shelled = { ...gem, runs_allowed: 9, pitch_k: 1 }
    expect(gameScore(gem, 0.2)).toBeGreaterThan(gameScore(shelled, 0.2))
  })
})

describe('pickAllStars', () => {
  const pool = (): AllStarCandidate[] => {
    const out: AllStarCandidate[] = []
    for (let i = 1; i <= 40; i++) out.push(candidate(i, 40 - i))
    // Two real arms, and a handful of late bloomers who wouldn't make it on value alone.
    out[20] = candidate(21, 5, { outs: 120, pitchValue: 9 })
    out[30] = candidate(31, 2, { outs: 90, pitchValue: 6 })
    for (const i of [33, 34, 35, 36, 37, 38, 39]) out[i] = candidate(i + 1, 0.5, { improvement: (i - 30) / 10 })
    return out
  }

  it('picks two full squads with a captain and a pitcher each', () => {
    const picks = pickAllStars(pool())
    expect(picks).toHaveLength(ALLSTAR_SQUAD * 2)
    for (const s of ['home', 'away'] as const) {
      const mine = picks.filter((p) => p.squad === s)
      expect(mine).toHaveLength(ALLSTAR_SQUAD)
      expect(mine.filter((p) => p.captain)).toHaveLength(1)
      expect(mine.filter((p) => p.pitcher)).toHaveLength(1)
    }
  })

  it('always takes the two best arms', () => {
    const ids = pickAllStars(pool()).map((p) => p.player.id)
    expect(ids).toContain(21)
    expect(ids).toContain(31)
  })

  it('saves places for the most improved, best first', () => {
    const picks = pickAllStars(pool())
    const improved = picks.filter((p) => p.selection === 'improved')
    expect(improved).toHaveLength(ALLSTAR_IMPROVED)
    expect(improved.map((p) => p.player.id).sort((a, b) => a - b)).toEqual([35, 36, 37, 38, 39, 40])
  })

  it('gives the top two performers the captaincies, the best at home', () => {
    const picks = pickAllStars(pool())
    expect(picks.find((p) => p.captain && p.squad === 'home')?.player.id).toBe(1)
    expect(picks.find((p) => p.captain && p.squad === 'away')?.player.id).toBe(2)
  })

  it('fills with performers when too few players improved', () => {
    const picks = pickAllStars(pool().map((c) => ({ ...c, improvement: 0 })))
    expect(picks).toHaveLength(ALLSTAR_SQUAD * 2)
    expect(picks.every((p) => p.selection === 'performance')).toBe(true)
  })

  it('returns nothing without enough players', () => {
    expect(pickAllStars(pool().slice(0, 10))).toEqual([])
  })
})

describe('allStarPokemon', () => {
  const mons = ['pikachu', 'charizard', 'gengar', 'snorlax'].map((id) => ({ id }))

  it('draws two different Pokémon, avoiding ones clubs already use', () => {
    for (let seed = 1; seed < 30; seed++) {
      const [a, b] = allStarPokemon(mons, new Set(['pikachu', 'charizard']), seeded(seed))
      expect(a.id).not.toBe(b.id)
      expect(['gengar', 'snorlax']).toContain(a.id)
      expect(['gengar', 'snorlax']).toContain(b.id)
    }
  })

  it('falls back to the whole pool when every Pokémon is taken', () => {
    const [a, b] = allStarPokemon(mons, new Set(mons.map((m) => m.id)), seeded(7))
    expect(a.id).not.toBe(b.id)
  })
})
