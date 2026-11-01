import type { Ratings } from '../types'
import type { RNG } from './simulate'
import { pitchingFit } from './lineup'
import { isStar } from './ratings'

/**
 * Filling out rosters around the players a manager has already chosen. The rest are drawn at
 * random from the free agents, for variety, with three guard rails:
 *
 *  - every team ends up with an arm: a team whose kept players can't pitch draws one first;
 *  - stars spread out: a team that already has a star skips the stars in the pool while
 *    there is anyone else left to take;
 *  - several teams share the pool fairly: the shortest roster always draws next, so every team
 *    reaches nine before any reaches ten.
 */

export interface RosterToFill<P> {
  team_id: number
  /** The players the manager picked. They always stay. */
  kept: P[]
}

/** The share of the players, best arms first, that counts as able to pitch. */
export const ARM_SHARE = 1 / 3

/** The pitching score a player needs to be a team's arm: the top third of everyone in play. */
export function armLine(players: Ratings[]): number {
  if (players.length === 0) return 0
  const fits = players.map(pitchingFit).sort((a, b) => b - a)
  return fits[Math.max(0, Math.ceil(fits.length * ARM_SHARE) - 1)]
}

function shuffle<T>(items: T[], rng: RNG): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Deal free agents out to the teams until each has `size` players or the pool runs dry.
 * Returns each team's full roster, kept players first. Nobody is dealt twice, and a kept player
 * is never also in the pool.
 */
export function fillRosters<P extends Ratings & { id: number }>(
  teams: RosterToFill<P>[],
  pool: P[],
  size: number,
  rng: RNG
): Map<number, P[]> {
  const keptIds = new Set(teams.flatMap((t) => t.kept.map((p) => p.id)))
  let free = shuffle(
    pool.filter((p) => !keptIds.has(p.id)),
    rng
  )
  const rosters = new Map(teams.map((t) => [t.team_id, [...t.kept]]))
  const line = armLine([...teams.flatMap((t) => t.kept), ...free])
  const take = (teamId: number, index: number): void => {
    rosters.get(teamId)!.push(free[index])
    free = free.filter((_, i) => i !== index)
  }

  // An arm first for anyone without one, in random order so no team is favoured for the best.
  for (const t of shuffle(teams, rng)) {
    const roster = rosters.get(t.team_id)!
    if (roster.length >= size || roster.some((p) => pitchingFit(p) >= line)) continue
    const arm = free.findIndex((p) => pitchingFit(p) >= line)
    if (arm >= 0) take(t.team_id, arm)
  }

  // Then the shortest roster draws, again and again. Ties go in a random order each round.
  for (;;) {
    const open = shuffle(teams, rng)
      .map((t) => t.team_id)
      .filter((id) => rosters.get(id)!.length < size)
    if (open.length === 0 || free.length === 0) break
    const next = open.reduce((a, b) => (rosters.get(b)!.length < rosters.get(a)!.length ? b : a))
    const roster = rosters.get(next)!
    const hasStar = roster.some((p) => isStar(p))
    const pick = hasStar ? free.findIndex((p) => !isStar(p)) : 0
    take(next, pick >= 0 ? pick : 0)
  }

  return rosters
}
