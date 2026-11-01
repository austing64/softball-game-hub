import type { TeamElement } from '../types'
import { ROSTER_MIN } from '../types'
import { ELEMENTS, POKEMON, elementColor, type PokemonEntry } from './pokemon'
import type { RNG } from './simulate'
import { TRAINERS } from './trainers'

/**
 * A region is a whole league universe of its own: its own teams, seasons and history, all
 * starting from the same stock trainers. This file is the pure part of making one — the names
 * to suggest and the teams to start it off with.
 */

/** Places from the Pokémon world, offered as names for a new region. */
export const REGION_NAMES = [
  'Kanto',
  'Johto',
  'Hoenn',
  'Sinnoh',
  'Unova',
  'Kalos',
  'Alola',
  'Galar',
  'Paldea',
  'Hisui',
  'Orre',
  'Fiore',
  'Almia',
  'Oblivia',
  'Ransei',
  'Kitakami',
  'Sevii Islands',
  'Orange Islands',
  'Lental',
  'Pasio'
] as const

/** A region name that isn't taken yet, or a numbered one once every place is. */
export function suggestRegionName(taken: string[], rng: RNG): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()))
  const free = REGION_NAMES.filter((n) => !used.has(n.toLowerCase()))
  if (free.length > 0) return free[Math.floor(rng() * free.length)]
  for (let i = 2; ; i++) if (!used.has(`region ${i}`)) return `Region ${i}`
}

/** As many teams as the stock trainers can field at the roster minimum. */
export const REGION_MAX_TEAMS = Math.min(32, Math.floor(TRAINERS.length / ROSTER_MIN))
export const REGION_DEFAULT_TEAMS = 8

export interface StarterTeam {
  name: string
  color: string
  element: TeamElement
  pokemon: string
}

/** The species a form belongs to: Alolan Ninetales and Ninetales are the same Pokémon. */
export function baseSpecies(entry: PokemonEntry): string {
  return entry.name
    .replace(/^(Alolan|Galarian|Hisuian|Paldean)\s+/, '')
    .replace(/\s*\(.*\)$/, '')
    .toLowerCase()
}

function shuffle<T>(items: readonly T[], rng: RNG): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Teams to start a region with, as varied as they can be:
 *
 *  - types: every type is used once before any is used twice, in a random order;
 *  - Pokémon: each team's Pokémon has the team's type as its primary type, and no two teams
 *    share a species (so not Ninetales and Alolan Ninetales either);
 *  - a dual-type Pokémon whose second type another team's Pokémon already has is passed over
 *    while there are others to choose, so there aren't three Flying teams in all but name.
 *
 * Each team is named after its Pokémon, as the team form does.
 */
export function starterTeams(count: number, rng: RNG): StarterTeam[] {
  const elements: TeamElement[] = []
  while (elements.length < count) elements.push(...shuffle(ELEMENTS, rng))

  const species = new Set<string>()
  const secondTypes = new Set<TeamElement>()
  const teams: StarterTeam[] = []
  for (const element of elements.slice(0, count)) {
    const open = POKEMON.filter((p) => p.types[0] === element && !species.has(baseSpecies(p)))
    const fresh = open.filter((p) => p.types[1] === undefined || !secondTypes.has(p.types[1]))
    const choices = fresh.length > 0 ? fresh : open
    if (choices.length === 0) continue
    const pick = choices[Math.floor(rng() * choices.length)]
    species.add(baseSpecies(pick))
    if (pick.types[1]) secondTypes.add(pick.types[1])
    teams.push({ name: `Team ${pick.name}`, color: elementColor(element), element, pokemon: pick.id })
  }
  return teams
}
