import { describe, expect, it } from 'vitest'
import {
  EFFECTS,
  EFFECT_MAX_STACK,
  applyEffects,
  findEffect,
  netMods,
  rollDuration,
  rollEffects,
  stackChance
} from '@shared/engine/effects'
import { averageRatings } from '@shared/engine/ratings'
import { seeded } from '@shared/engine/rng'

describe('buffs and debuffs', () => {
  it('has eight buffs, eight debuffs and two mixed', () => {
    const count = (kind: string): number => EFFECTS.filter((e) => e.kind === kind).length
    expect([count('buff'), count('debuff'), count('mixed')]).toEqual([8, 8, 2])
    expect(new Set(EFFECTS.map((e) => e.key)).size).toBe(EFFECTS.length)
  })

  it('points each the right way: buffs only up, debuffs only down, mixed both', () => {
    for (const e of EFFECTS) {
      const deltas = Object.values(e.mods)
      if (e.kind === 'buff') expect(deltas.every((d) => d > 0)).toBe(true)
      if (e.kind === 'debuff') expect(deltas.every((d) => d < 0)).toBe(true)
      if (e.kind === 'mixed') expect(deltas.some((d) => d > 0) && deltas.some((d) => d < 0)).toBe(true)
    }
  })

  it('lasts from one game to the whole season', () => {
    const rng = seeded(4)
    expect(EFFECTS.some((e) => e.duration === 'season')).toBe(true)
    expect(EFFECTS.some((e) => e.duration !== 'season' && e.duration.max === 1)).toBe(true)
    for (const e of EFFECTS) {
      for (let i = 0; i < 50; i++) {
        const d = rollDuration(e, rng)
        if (e.duration === 'season') expect(d).toBeNull()
        else {
          expect(d).toBeGreaterThanOrEqual(e.duration.min)
          expect(d).toBeLessThanOrEqual(e.duration.max)
        }
      }
    }
  })

  it('makes each extra condition less likely than the last, up to a cap', () => {
    for (let n = 1; n < EFFECT_MAX_STACK; n++) expect(stackChance(n)).toBeLessThan(stackChance(n - 1))
    expect(stackChance(EFFECT_MAX_STACK)).toBe(0)
  })

  it('stacks: piles become rarer the higher they go, and never repeat a condition', () => {
    const rng = seeded(9)
    const sizes = [0, 0, 0, 0, 0]
    for (let i = 0; i < 200_000; i++) {
      const got = rollEffects([], rng)
      sizes[got.length]++
      expect(new Set(got.map((g) => g.key)).size).toBe(got.length)
    }
    expect(sizes[1]).toBeGreaterThan(sizes[2])
    expect(sizes[2]).toBeGreaterThan(sizes[3])
    expect(sizes[2]).toBeGreaterThan(0)
    expect(rollEffects(['hot_streak'], seeded(1)).every((g) => g.key !== 'hot_streak')).toBe(true)
  })

  it('keeps about one to three of a ten-player roster carrying something at a time', () => {
    const rng = seeded(21)
    let total = 0
    const games = 40
    const seasons = 200
    for (let s = 0; s < seasons; s++) {
      const carried: { key: string; left: number }[][] = Array.from({ length: 10 }, () => [])
      for (let g = 0; g < games; g++) {
        for (const player of carried) {
          for (const fresh of rollEffects(
            player.map((c) => c.key),
            rng
          )) {
            player.push({ key: fresh.key, left: fresh.duration ?? Infinity })
          }
          if (player.length > 0) total++
          for (const c of player) c.left--
          for (let i = player.length - 1; i >= 0; i--) if (player[i].left <= 0) player.splice(i, 1)
        }
      }
    }
    const perGame = total / (games * seasons)
    expect(perGame).toBeGreaterThan(1)
    expect(perGame).toBeLessThan(3)
  })

  it('adds up stacked conditions and keeps ratings on the scale', () => {
    expect(netMods(['hot_streak', 'frozen'])).toEqual({ contact: 0, power: 0 })
    const base = averageRatings()
    const hot = applyEffects(base, ['hot_streak'])
    expect(hot.contact).toBe(base.contact + 2)
    expect(hot.power).toBe(base.power + 1)
    expect(hot.speed).toBe(base.speed)
    const maxed = applyEffects({ ...base, power: 15 }, ['swords_dance', 'outrage'])
    expect(maxed.power).toBe(15)
    const floored = applyEffects({ ...base, power: 1 }, ['burned'])
    expect(floored.power).toBe(1)
    expect(applyEffects(base, ['no_such_thing'])).toEqual(base)
    expect(findEffect('burned')?.kind).toBe('debuff')
  })
})
