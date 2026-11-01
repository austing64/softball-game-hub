import type { AtBatFull, AttributeKey, OutcomeKind, Ratings } from '../types'
import { OUTCOMES, creditPlay, primaryFielder } from './outcomes'
import { RATING_MAX, RATING_MIN, averageRating, isStar } from './ratings'
import type { RNG } from './simulate'

/**
 * Player development: every finalized game gives each player who played a chance to get a
 * little better, or a little worse, at the things they just did well or badly.
 *
 * Each rating is judged only on the part of the game it governs — Eye on walks and chases,
 * Arm on assists and runners taking the extra base, Velocity on strikeouts. A rating with
 * something to say about this game gets one roll at DEVELOPMENT_CHANCE; if it hits, it moves a
 * single point in the direction the performance points. Nothing to judge, no roll.
 *
 * Stars develop at half the rate, and can't be pushed past the star caps, so the all-stars
 * stay at the top without running away to straight 15s. Potential stars develop at double
 * the rate until they become stars.
 */

export const DEVELOPMENT_CHANCE = 0.3
export const STAR_DEVELOPMENT_CHANCE = 0.15
export const POTENTIAL_DEVELOPMENT_CHANCE = 0.6

/** No single rating of a star's is raised past this by development. */
export const STAR_RATING_CAP = 14
/** A star's overall is not raised past this by development. */
export const STAR_OVERALL_CAP = 13.5

export interface GamePlayer {
  player_id: number
  team_id: number
  /** Fielding position, 1-9. */
  position: number
  ratings: Ratings
  /** Named a potential star. Ignored once they are a star. */
  potential?: boolean
}

export interface Signal {
  attribute: AttributeKey
  direction: 1 | -1
  reason: string
}

export interface Development {
  player_id: number
  attribute: AttributeKey
  delta: number
  reason: string
}

const HITS: OutcomeKind[] = ['single', 'double', 'triple', 'homerun']
const XBH: OutcomeKind[] = ['double', 'triple', 'homerun']

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * What one player's game says about each of their ratings. Pure bookkeeping over the at-bat
 * ledger — the thresholds are set so an average player's good and bad games roughly cancel.
 */
export function performanceSignals(player: GamePlayer, atBats: AtBatFull[]): Signal[] {
  const out: Signal[] = []
  const id = player.player_id
  const up = (attribute: AttributeKey, reason: string): void => void out.push({ attribute, direction: 1, reason })
  const down = (attribute: AttributeKey, reason: string): void => void out.push({ attribute, direction: -1, reason })

  // ---- At the plate --------------------------------------------------------------------
  const mine = atBats.filter((ab) => ab.batter_id === id)
  if (mine.length > 0) {
    const ab = mine.filter((a) => OUTCOMES[a.outcome].isAtBat).length
    const h = mine.filter((a) => HITS.includes(a.outcome)).length
    const xbh = mine.filter((a) => XBH.includes(a.outcome)).length
    const k = mine.filter((a) => a.outcome === 'strikeout').length
    const bb = mine.filter((a) => a.outcome === 'walk').length
    const triples = mine.filter((a) => a.outcome === 'triple').length
    const reached = mine.filter((a) => OUTCOMES[a.outcome].reached).length
    const runs = atBats.reduce((n, a) => n + a.runners.filter((e) => e.runner_id === id && e.scored).length, 0)
    const thrownOut = atBats.filter(
      (a) => a.outcome !== 'fielders_choice' && a.runners.some((e) => e.runner_id === id && e.from_base > 0 && e.out_on_play)
    ).length

    if (h >= 2) up('contact', `${h}-for-${ab}`)
    else if (k >= 2) down('contact', plural(k, 'strikeout'))
    else if (ab >= 3 && h === 0) down('contact', `0-for-${ab}`)

    if (xbh >= 1) up('power', plural(xbh, 'extra-base hit'))
    else if (ab >= 3 && h === 0) down('power', 'no total bases')

    if (bb >= 1 && k === 0) up('eye', plural(bb, 'walk'))
    else if (k >= 1 && bb === 0) down('eye', 'chased, no walks')

    if (runs >= 2 || triples >= 1) up('speed', triples >= 1 ? 'legged out a triple' : `scored ${runs} times`)
    else if (thrownOut >= 1) down('speed', 'thrown out on the bases')
    else if (reached >= 2 && runs === 0) down('speed', `on base ${reached} times, never scored`)
  }

  // ---- In the field --------------------------------------------------------------------
  const defending = atBats.filter((ab) => ab.batting_team_id !== player.team_id)
  let chances = 0
  let assists = 0
  let errors = 0
  let extraBases = 0
  for (const ab of defending) {
    const credit = creditPlay(ab.outcome, ab.fielders)
    if (credit.putout === player.position) chances++
    const a = credit.assists.filter((p) => p === player.position).length
    chances += a
    assists += a
    if (credit.error === player.position) errors++

    // A runner taking more than the hit gave him, on a ball this fielder had to throw in.
    if (['single', 'double', 'error'].includes(ab.outcome) && primaryFielder(ab.fielders) === player.position) {
      const given = ab.outcome === 'double' ? 2 : 1
      extraBases += ab.runners.filter(
        (e) => e.from_base > 0 && !e.out_on_play && e.to_base - e.from_base > given
      ).length
    }
  }
  if (errors >= 1) down('fielding', plural(errors, 'error'))
  else if (chances >= 4) up('fielding', `${chances} clean chances`)

  if (assists >= 2) up('arm', plural(assists, 'assist'))
  else if (extraBases >= 1) down('arm', `${plural(extraBases, 'runner')} took the extra base`)

  // ---- On the mound --------------------------------------------------------------------
  const pitched = atBats.filter((ab) => ab.pitcher_id === id)
  if (pitched.length >= 12) {
    const bb = pitched.filter((a) => a.outcome === 'walk').length
    const k = pitched.filter((a) => a.outcome === 'strikeout').length

    if (bb <= 1) up('control', `${plural(bb, 'walk')} in ${pitched.length} batters`)
    else if (bb >= 4) down('control', `${plural(bb, 'walk')} allowed`)

    if (k >= 4) up('velocity', plural(k, 'strikeout'))
    else if (k <= 1) down('velocity', `${plural(k, 'strikeout')} in ${pitched.length} batters`)
  }

  return out
}

/**
 * Roll development for everyone who played. `players` carries the ratings as they stand right
 * now; the result is the list of one-point changes to apply.
 */
export function developGame(players: GamePlayer[], atBats: AtBatFull[], rng: RNG): Development[] {
  const changes: Development[] = []

  for (const player of players) {
    const ratings: Ratings = { ...player.ratings }
    const star = isStar(ratings)
    const chance = star
      ? STAR_DEVELOPMENT_CHANCE
      : player.potential
        ? POTENTIAL_DEVELOPMENT_CHANCE
        : DEVELOPMENT_CHANCE

    for (const signal of performanceSignals(player, atBats)) {
      // Roll first, unconditionally, so the dice stay in step whatever the caps decide.
      if (rng() >= chance) continue

      const before = ratings[signal.attribute]
      const after = Math.min(RATING_MAX, Math.max(RATING_MIN, before + signal.direction))
      if (after === before) continue

      if (star && signal.direction > 0) {
        if (after > STAR_RATING_CAP) continue
        if (averageRating({ ...ratings, [signal.attribute]: after }) > STAR_OVERALL_CAP) continue
      }

      ratings[signal.attribute] = after
      changes.push({
        player_id: player.player_id,
        attribute: signal.attribute,
        delta: after - before,
        reason: signal.reason
      })
    }
  }

  return changes
}
