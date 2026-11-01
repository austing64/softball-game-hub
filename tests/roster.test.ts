import { describe, expect, it } from 'vitest'
import { armLine, fillRosters } from '@shared/engine/roster'
import { pitchingFit } from '@shared/engine/lineup'
import { isStar } from '@shared/engine/ratings'
import { seeded } from '@shared/engine/rng'
import { trainerPlayers } from '@shared/engine/trainers'

const trainers = trainerPlayers().map((p, i) => ({ ...p, id: i + 1 }))
const ids = (ps: { id: number }[]): number[] => ps.map((p) => p.id)

describe('filling rosters', () => {
  it('keeps the hand-picked players and fills to the size from the pool', () => {
    const kept = trainers.slice(0, 3)
    const out = fillRosters([{ team_id: 1, kept }], trainers.slice(3, 60), 10, seeded(1)).get(1)!
    expect(out).toHaveLength(10)
    expect(ids(out.slice(0, 3))).toEqual(ids(kept))
    expect(new Set(ids(out)).size).toBe(10)
  })

  it('never deals a kept player twice, even if it is also in the pool', () => {
    const kept = trainers.slice(0, 5)
    const out = fillRosters([{ team_id: 1, kept }], trainers.slice(0, 40), 10, seeded(2)).get(1)!
    expect(new Set(ids(out)).size).toBe(10)
  })

  it('gives a team that cannot pitch an arm', () => {
    const line = armLine(trainers.slice(0, 120))
    const weak = [...trainers].sort((a, b) => pitchingFit(a) - pitchingFit(b)).slice(0, 4)
    const pool = trainers.slice(0, 120).filter((p) => !weak.includes(p))
    for (let seed = 0; seed < 20; seed++) {
      const out = fillRosters([{ team_id: 1, kept: weak }], pool, 10, seeded(seed)).get(1)!
      expect(out.some((p) => pitchingFit(p) >= line)).toBe(true)
    }
  })

  it('is random: different seeds give different rosters', () => {
    const pool = trainers.slice(0, 100)
    const a = ids(fillRosters([{ team_id: 1, kept: [] }], pool, 10, seeded(1)).get(1)!)
    const b = ids(fillRosters([{ team_id: 1, kept: [] }], pool, 10, seeded(2)).get(1)!)
    expect(a).not.toEqual(b)
  })

  it('shares a scarce pool so every team reaches nine before any reaches ten', () => {
    const teams = [
      { team_id: 1, kept: trainers.slice(0, 8) },
      { team_id: 2, kept: trainers.slice(8, 10) },
      { team_id: 3, kept: [] }
    ]
    // 1 + 7 + 9 = 17 brings everyone to nine; one spare goes to a tenth.
    const out = fillRosters(teams, trainers.slice(10, 28), 10, seeded(3))
    const sizes = [1, 2, 3].map((id) => out.get(id)!.length)
    expect(sizes.reduce((a, b) => a + b)).toBe(28)
    expect(Math.min(...sizes)).toBe(9)
    const all = [1, 2, 3].flatMap((id) => ids(out.get(id)!))
    expect(new Set(all).size).toBe(all.length)
  })

  it('spreads stars: a team with a star takes none while others are left', () => {
    const stars = trainers.filter((p) => isStar(p))
    const rest = trainers.filter((p) => !isStar(p))
    const pool = [...stars.slice(1, 3), ...rest.slice(0, 30)]
    for (let seed = 0; seed < 10; seed++) {
      const out = fillRosters([{ team_id: 1, kept: [stars[0]] }], pool, 10, seeded(seed)).get(1)!
      expect(out.filter((p) => isStar(p))).toHaveLength(1)
    }
  })

  it('stops when the pool runs dry', () => {
    const out = fillRosters([{ team_id: 1, kept: [] }], trainers.slice(0, 4), 10, seeded(1)).get(1)!
    expect(out).toHaveLength(4)
  })
})
