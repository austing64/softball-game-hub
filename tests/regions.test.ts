import { describe, expect, it } from 'vitest'
import { ELEMENTS, findPokemon } from '@shared/engine/pokemon'
import {
  REGION_MAX_TEAMS,
  REGION_NAMES,
  baseSpecies,
  starterTeams,
  suggestRegionName
} from '@shared/engine/regions'
import { seeded } from '@shared/engine/rng'
import { TRAINERS } from '@shared/engine/trainers'
import { ROSTER_MIN } from '@shared/types'

describe('starting a region', () => {
  it('makes exactly as many teams as asked', () => {
    for (const n of [0, 2, 8, 18, 19, REGION_MAX_TEAMS]) expect(starterTeams(n, seeded(n))).toHaveLength(n)
  })

  it('uses every type once before any type twice', () => {
    for (let seed = 0; seed < 20; seed++) {
      const teams = starterTeams(30, seeded(seed))
      expect(new Set(teams.slice(0, ELEMENTS.length).map((t) => t.element)).size).toBe(ELEMENTS.length)
      const small = starterTeams(8, seeded(seed))
      expect(new Set(small.map((t) => t.element)).size).toBe(8)
    }
  })

  it('gives each team its own species, of its own type, named after it', () => {
    for (let seed = 0; seed < 20; seed++) {
      const teams = starterTeams(REGION_MAX_TEAMS, seeded(seed))
      const species = teams.map((t) => baseSpecies(findPokemon(t.pokemon)!))
      expect(new Set(species).size).toBe(teams.length)
      for (const t of teams) {
        const p = findPokemon(t.pokemon)!
        expect(p.types[0]).toBe(t.element)
        expect(t.name).toBe(`Team ${p.name}`)
      }
      expect(new Set(teams.map((t) => t.name)).size).toBe(teams.length)
    }
  })

  it('spreads second types: no two teams share one while there is a choice', () => {
    for (let seed = 0; seed < 20; seed++) {
      const seconds = starterTeams(12, seeded(seed))
        .map((t) => findPokemon(t.pokemon)!.types[1])
        .filter(Boolean)
      expect(new Set(seconds).size).toBe(seconds.length)
    }
  })

  it('treats regional forms as the same species', () => {
    expect(baseSpecies(findPokemon('ninetales-alola')!)).toBe(baseSpecies(findPokemon('ninetales')!))
  })

  it('is random', () => {
    const a = starterTeams(8, seeded(1)).map((t) => t.pokemon)
    const b = starterTeams(8, seeded(2)).map((t) => t.pokemon)
    expect(a).not.toEqual(b)
  })

  it('never offers more teams than the trainers can fill', () => {
    expect(REGION_MAX_TEAMS * ROSTER_MIN).toBeLessThanOrEqual(TRAINERS.length)
  })

  it('suggests a place no region has taken, then numbered ones', () => {
    const taken = ['Kanto', 'johto']
    for (let seed = 0; seed < 20; seed++) {
      const name = suggestRegionName(taken, seeded(seed))
      expect(REGION_NAMES).toContain(name)
      expect(['kanto', 'johto']).not.toContain(name.toLowerCase())
    }
    expect(suggestRegionName([...REGION_NAMES], seeded(1))).toBe('Region 2')
    expect(suggestRegionName([...REGION_NAMES, 'Region 2'], seeded(1))).toBe('Region 3')
  })
})
