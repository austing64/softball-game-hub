import type { Ratings } from '../types'
import { ATTRIBUTE_KEYS, RATING_MAX } from './ratings'

/**
 * Building a batting order from a group of players: the best arm pitches, everyone else is
 * placed by glove, and the order runs from the best bat down. Used for a team's auto-lineup and
 * for the All-Star squads.
 */

export interface Placed<P> {
  player: P
  position: number
  batting_order: number
}

export function offense(p: Ratings): number {
  return p.contact * 2 + p.power * 1.5 + p.eye * 1.5 + p.speed
}

export function pitchingFit(p: Ratings): number {
  return p.control * 2 + p.velocity * 2 + p.fielding
}

/** How well a player suits a position: the middle infield and center field need range,
 *  the corners need an arm, the catcher needs both. */
export function positionFit(p: Ratings, position: number): number {
  switch (position) {
    case 2:
      return p.fielding * 2 + p.arm * 1.5
    case 4:
    case 6:
      return p.fielding * 2 + p.speed
    case 5:
      return p.fielding + p.arm * 1.5
    case 8:
      return p.fielding + p.speed * 1.5
    case 7:
    case 9:
      return p.fielding + p.arm
    default:
      return p.fielding
  }
}

function bestIndex<T>(items: T[], score: (item: T) => number): number {
  let best = 0
  for (let i = 1; i < items.length; i++) {
    if (score(items[i]) > score(items[best])) best = i
  }
  return best
}

/**
 * Nine players into a lineup. `pitcher` picks who takes the mound; by default it is the best
 * arm. Needs at least nine players; extras sit.
 */
export function buildLineup<P extends Ratings>(players: P[], pitcher?: P): Placed<P>[] {
  if (players.length < 9) throw new Error(`Need at least 9 players to field a lineup, have ${players.length}`)
  const remaining = [...players]
  const assigned: { player: P; position: number }[] = []

  const pitcherIdx = pitcher && remaining.includes(pitcher) ? remaining.indexOf(pitcher) : bestIndex(remaining, pitchingFit)
  assigned.push({ player: remaining.splice(pitcherIdx, 1)[0], position: 1 })

  for (const position of [6, 4, 5, 3, 2, 8, 7, 9]) {
    const idx = bestIndex(remaining, (p) => positionFit(p, position))
    assigned.push({ player: remaining.splice(idx, 1)[0], position })
  }

  return [...assigned]
    .sort((a, b) => offense(b.player) - offense(a.player))
    .map((a, i) => ({ ...a, batting_order: i + 1 }))
}

/**
 * How well a player suits a position, from 0 to 1: their fit against a player rated the
 * maximum in everything. The pitcher's mound is judged on pitching, everywhere else on fielding.
 */
export function fitRatio(p: Ratings, position: number): number {
  const full = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, RATING_MAX])) as Ratings
  const score = (r: Ratings): number => (position === 1 ? pitchingFit(r) : positionFit(r, position))
  return score(p) / score(full)
}
