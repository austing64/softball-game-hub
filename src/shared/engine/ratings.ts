import type { AttributeKey, OutcomeKind, Ratings } from '../types'

export const RATING_MIN = 1
export const RATING_MAX = 15
export const RATING_AVG = 8

/**
 * How much a rating swings its effect. m(15) = e^0.5 ~ 1.65x, m(1) = e^-0.5 ~ 0.61x.
 * Raise this to make ratings matter more; lower it to flatten the league out.
 */
export const LAMBDA = 0.5

/** A rating's multiplier. 8 is neutral (1.0), 15 is the max boost, 1 the max penalty. */
export function mult(rating: number, lambda = LAMBDA): number {
  const r = clampRating(rating)
  return Math.exp((lambda * (r - RATING_AVG)) / (RATING_MAX - RATING_AVG))
}

export function clampRating(r: number): number {
  if (!Number.isFinite(r)) return RATING_AVG
  return Math.min(RATING_MAX, Math.max(RATING_MIN, Math.round(r)))
}

/** A player's overall number: the plain average of their eight ratings. */
export function averageRating(r: Ratings): number {
  const keys: AttributeKey[] = [
    'contact',
    'power',
    'eye',
    'speed',
    'fielding',
    'arm',
    'control',
    'velocity'
  ]
  return keys.reduce((sum, k) => sum + r[k], 0) / keys.length
}

/**
 * The overall rating at which a player is an all-star. Like the archetype, this is read off
 * the ratings rather than stored, so a player who develops into a star becomes one — and the
 * star rules in development.ts start applying to them — without anyone flagging them.
 * Tuned so the stock trainer roster has exactly its 22 seeded stars (~4%): the best non-star
 * trainer starts at 11.0, so nobody else qualifies until they develop into it.
 */
export const STAR_OVERALL = 11.5

export function isStar(r: Ratings): boolean {
  return averageRating(r) >= STAR_OVERALL
}

/**
 * A potential star: named on promotion (services/leagues.ts), and developing at double speed
 * until they become a real star. Once they reach the star line, the star rules take over.
 */
export function isPotentialStar(p: Ratings & { potential_star?: number | boolean | null }): boolean {
  return Boolean(p.potential_star) && !isStar(p)
}

export function averageRatings(): Ratings {
  return {
    contact: RATING_AVG,
    power: RATING_AVG,
    eye: RATING_AVG,
    speed: RATING_AVG,
    fielding: RATING_AVG,
    arm: RATING_AVG,
    control: RATING_AVG,
    velocity: RATING_AVG
  }
}

/**
 * League-average outcome rates per plate appearance, for an average batter facing an
 * average pitcher and average defense. This single object is the knob for the league's
 * overall offensive level — every rating multiplier scales off these baselines.
 * Tuned to roughly rec-league softball: lots of contact, few strikeouts.
 */
export const LEAGUE_BASE: Record<OutcomeKind, number> = {
  strikeout: 0.08,
  walk: 0.09,
  homerun: 0.03,
  triple: 0.01,
  double: 0.07,
  single: 0.19,
  error: 0.03,
  fielders_choice: 0.02,
  groundout: 0.19,
  flyout: 0.16,
  lineout: 0.08,
  popout: 0.04,
  sacfly: 0.01
}

/** Odds a runner takes an extra base, before Speed and Arm are applied. */
export const BASE_EXTRA_BASE_CHANCE = 0.28

/** Odds a runner who isn't forced moves up on a ground-ball out, before Speed and Arm. A runner
 *  on second goes far more readily on a ball to the right side than one hit in front of them. */
export const BASE_GROUNDOUT_ADVANCE_CHANCE = 0.45

/** Odds a runner on third tags and scores on a fly ball to the outfield, before Speed and Arm.
 *  A runner on second tags for third far less often. */
export const BASE_TAG_UP_CHANCE = 0.55

/** Odds a ground ball with a runner on first turns into two, before Fielding and Speed. */
export const BASE_DOUBLE_PLAY_CHANCE = 0.4

/** Odds a ball hit at a fielder is misplayed, before their Fielding is applied. */
export const BASE_ERROR_CHANCE = 0.03

export type QualityTier = 'Poor' | 'Below Average' | 'Average' | 'Good' | 'Elite'

export function ratingTier(r: number): QualityTier {
  const v = clampRating(r)
  if (v <= 3) return 'Poor'
  if (v <= 6) return 'Below Average'
  if (v <= 9) return 'Average'
  if (v <= 12) return 'Good'
  return 'Elite'
}

export interface AttributeInfo {
  key: AttributeKey
  label: string
  /** One-line gist, for tight spaces like a slider caption. */
  short: string
  /** Plain-English description of exactly what this changes in a simulated game. */
  detail: string
  /** Which side of the ball this attribute lives on, for grouping in the UI. */
  group: 'Batting' | 'Baserunning' | 'Fielding' | 'Pitching'
}

/**
 * The in-app help text. This lives in the same module as the math above on purpose:
 * every claim below is implemented by simulate.ts using the multipliers from this file,
 * so the descriptions can't silently drift away from what the simulator actually does.
 */
export const ATTRIBUTES: AttributeInfo[] = [
  {
    key: 'contact',
    label: 'Contact',
    short: 'Puts the bat on the ball',
    detail:
      'How reliably they make contact. High Contact sharply cuts how often they strike out, so more of their plate appearances end with the ball in play — where good things can happen. A low-Contact hitter walks back to the dugout on strikes far more often.',
    group: 'Batting'
  },
  {
    key: 'power',
    label: 'Power',
    short: 'Turns hits into extra bases',
    detail:
      "How hard they hit it. Power doesn't make them a better hitter overall — it changes what their hits become. A high-Power bat turns singles into doubles and doubles into home runs; a low-Power bat sprays singles and lifts easy fly balls.",
    group: 'Batting'
  },
  {
    key: 'eye',
    label: 'Eye',
    short: 'Draws walks, lays off bad pitches',
    detail:
      'Plate discipline. High Eye means they work the count and take a walk far more often, which lifts their on-base percentage even in games where they are not hitting. Low Eye means they chase and rarely reach on a free pass.',
    group: 'Batting'
  },
  {
    key: 'speed',
    label: 'Speed',
    short: 'Legs out hits and takes extra bases',
    detail:
      'How fast they move once the ball is in play. Speed makes them more likely to beat out an infield single, stretch a hit into a triple, and — as a baserunner — take the extra base on a hit ahead of them, move up on a groundout, or tag up and score on a fly ball. It is checked against the throwing Arm of whichever fielder handles the ball.',
    group: 'Baserunning'
  },
  {
    key: 'fielding',
    label: 'Fielding',
    short: 'Converts batted balls into outs',
    detail:
      'Glove work. When a ball is hit to them, high Fielding makes an error much less likely. Across the whole defense, the nine Fielding ratings are averaged: a strong defense turns balls in play into outs, while a weak one lets balls squirt through for hits and gifts extra baserunners.',
    group: 'Fielding'
  },
  {
    key: 'arm',
    label: 'Arm',
    short: 'Suppresses baserunners',
    detail:
      'Throwing strength. When the ball is hit to this fielder, a high Arm makes runners much less likely to take an extra base or tag up — they hold at second instead of scoring, or stay at third on a fly ball. A low Arm lets the other team run freely on them.',
    group: 'Fielding'
  },
  {
    key: 'control',
    label: 'Control',
    short: 'Avoids walking batters',
    detail:
      'Command of the strike zone, used only when this player is pitching. High Control means they rarely issue walks and keep the bases clean; low Control means free baserunners pile up regardless of how well they are otherwise pitching.',
    group: 'Pitching'
  },
  {
    key: 'velocity',
    label: 'Velocity',
    short: 'Misses bats for strikeouts',
    detail:
      'Raw stuff, used only when this player is pitching. High Velocity drives up their strikeout rate, retiring hitters without any risk of a ball in play. A low-Velocity pitcher lets nearly everything get put in play and leans entirely on the defense behind them.',
    group: 'Pitching'
  }
]

export const ATTRIBUTE_KEYS = ATTRIBUTES.map((a) => a.key)

export function attributeInfo(key: AttributeKey): AttributeInfo {
  const found = ATTRIBUTES.find((a) => a.key === key)
  if (!found) throw new Error(`Unknown attribute: ${key}`)
  return found
}
