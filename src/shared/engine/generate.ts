import type { AttributeKey, Gender, NewPlayer, Ratings } from '../types'
import { ATTRIBUTE_KEYS, RATING_MAX, RATING_MIN, averageRating, clampRating } from './ratings'
import type { RNG } from './simulate'

/**
 * Making up players. This is pure — hand it an RNG and it hands back player records — so the
 * archetype biases below can be tested directly, without a database.
 */

export type ArchetypeKey =
  | 'balanced'
  | 'slugger'
  | 'contact'
  | 'speedster'
  | 'defender'
  | 'ace'

export interface Archetype {
  key: ArchetypeKey
  label: string
  blurb: string
  /**
   * How this archetype bends a player away from the middle. Applied on top of the quality
   * roll, so a "poor" slugger is still a slugger — just a bad one.
   */
  bias: Partial<Record<AttributeKey, number>>
}

export const ARCHETYPES: Archetype[] = [
  {
    key: 'balanced',
    label: 'Balanced',
    blurb: 'No strong suit and no glaring hole.',
    bias: {}
  },
  {
    key: 'slugger',
    label: 'Slugger',
    blurb: 'Hits it a mile. Slow, and will chase.',
    // Deliberately as pronounced as the other archetypes. A milder version of this was the
    // least distinctive of the six, and sluggers kept reading as merely "balanced".
    bias: { power: 5, contact: 1, speed: -3, eye: -2 }
  },
  {
    key: 'contact',
    label: 'Contact hitter',
    blurb: 'Bat control and a good eye. Not much pop.',
    bias: { contact: 4, eye: 3, power: -3 }
  },
  {
    key: 'speedster',
    label: 'Speedster',
    blurb: 'Legs out infield hits and takes the extra base.',
    bias: { speed: 5, contact: 1, arm: 1, power: -3 }
  },
  {
    key: 'defender',
    label: 'Defensive specialist',
    blurb: 'Glove and arm. Carried by the bats around them.',
    bias: { fielding: 5, arm: 4, contact: -2, power: -2 }
  },
  {
    key: 'ace',
    label: 'Ace pitcher',
    blurb: 'Lives on the mound. Not asked to hit.',
    bias: { control: 5, velocity: 5, contact: -2, power: -2, speed: -1 }
  }
]

export function archetype(key: ArchetypeKey): Archetype {
  const found = ARCHETYPES.find((a) => a.key === key)
  if (!found) throw new Error(`Unknown archetype: ${key}`)
  return found
}

/** How far above or below their own average each of a player's ratings sits. */
function deviations(r: Ratings): Record<AttributeKey, number> {
  const mean = averageRating(r)
  const out = {} as Record<AttributeKey, number>
  for (const key of ATTRIBUTE_KEYS) out[key] = r[key] - mean
  return out
}

/** How strongly this player leans toward one archetype, in rating points. */
function lean(r: Ratings, kind: Archetype): number {
  const bias = kind.bias
  const keys = Object.keys(bias) as AttributeKey[]
  if (keys.length === 0) return 0

  const dev = deviations(r)
  // Project the player's shape onto the archetype's shape. A slugger's bias is "power up,
  // speed down", so a player whose power is high and speed low scores highly against it.
  const dot = keys.reduce((sum, k) => sum + (bias[k] ?? 0) * dev[k], 0)
  const size = Math.sqrt(keys.reduce((sum, k) => sum + (bias[k] ?? 0) ** 2, 0))
  return dot / size
}

/**
 * How pronounced a lean has to be before we call it a specialty.
 *
 * Tuned by generating players of a known archetype and seeing how often we recover it. At this
 * value, 88% of balanced players read as balanced and 84% of specialists are correctly named.
 * Lowering it finds more specialists but starts inventing them out of noise — at 1.2, nine in
 * ten balanced players get called a Slugger or a Defender. Calling an ordinary player a Slugger
 * is a worse lie than calling a mild Slugger ordinary, so the threshold leans conservative.
 */
export const SPECIALIST_THRESHOLD = 3.6

/**
 * Work out what a player *is*, from what they can do.
 *
 * The archetype is deliberately not stored on the player. If it were, editing someone's power
 * down to 2 would leave them labelled a Slugger forever. Deriving it from the ratings means the
 * label is always true, and players you built by hand get one for free.
 */
export function classify(r: Ratings, threshold = SPECIALIST_THRESHOLD): Archetype {
  let best = archetype('balanced')
  let bestScore = threshold

  for (const kind of ARCHETYPES) {
    if (Object.keys(kind.bias).length === 0) continue
    const score = lean(r, kind)
    if (score > bestScore) {
      best = kind
      bestScore = score
    }
  }

  return best
}

export interface GenerateOptions {
  count: number
  /** Ratings are rolled inside this band before the archetype bends them. */
  minQuality: number
  maxQuality: number
  /** Leave null to give every player a randomly chosen archetype. */
  archetype: ArchetypeKey | null
  /** Names already taken, so we don't hand out duplicates. */
  taken?: string[]
}

const FIRST = [
  'Ada', 'Baz', 'Cleo', 'Dov', 'Etta', 'Fitz', 'Gus', 'Hana', 'Ivo', 'Jo',
  'Kit', 'Lou', 'Mo', 'Nia', 'Ozzy', 'Pia', 'Quin', 'Rex', 'Sol', 'Tam',
  'Uma', 'Vic', 'Wes', 'Xan', 'Yuri', 'Zed', 'Bex', 'Cass', 'Dot', 'Emil',
  'Flo', 'Gil', 'Hugo', 'Iris', 'Jax', 'Kai', 'Lena', 'Milo', 'Nell', 'Otis',
  'Pearl', 'Ruby', 'Shep', 'Tess', 'Vera', 'Wren'
]

const LAST = [
  'Vance', 'Ortiz', 'Kim', 'Brenner', 'Diaz', 'Whitlock', 'Nakama', 'Osei', 'Farrow', 'Bright',
  'Calloway', 'Deveaux', 'Ellery', 'Fontaine', 'Grady', 'Hollis', 'Ibarra', 'Jessup', 'Krantz',
  'Lindqvist', 'Marsh', 'Novak', 'Pike', 'Quill', 'Radcliffe', 'Sato', 'Tiller', 'Ulrich',
  'Voss', 'Wilder'
]

const GENDERS: Gender[] = ['M', 'F', 'X']

function pick<T>(rng: RNG, list: T[]): T {
  return list[Math.floor(rng() * list.length)]
}

function intBetween(rng: RNG, lo: number, hi: number): number {
  return Math.floor(rng() * (hi - lo + 1)) + lo
}

/** A name nobody in the league is using yet. */
function uniqueName(rng: RNG, taken: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    const name = `${pick(rng, FIRST)} ${pick(rng, LAST)}`
    if (!taken.has(name)) return name
  }
  // Every combination is spoken for — fall back to a numbered name rather than fail.
  let n = 2
  const base = `${pick(rng, FIRST)} ${pick(rng, LAST)}`
  while (taken.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

export function generatePlayer(
  rng: RNG,
  opts: Omit<GenerateOptions, 'count'>,
  taken: Set<string>
): NewPlayer {
  const lo = clampRating(Math.min(opts.minQuality, opts.maxQuality))
  const hi = clampRating(Math.max(opts.minQuality, opts.maxQuality))

  const kind = opts.archetype ?? pick(rng, ARCHETYPES).key
  const { bias } = archetype(kind)

  const roll = (key: AttributeKey): number =>
    clampRating(intBetween(rng, lo, hi) + (bias[key] ?? 0))

  const ratings: Ratings = {
    contact: roll('contact'),
    power: roll('power'),
    eye: roll('eye'),
    speed: roll('speed'),
    fielding: roll('fielding'),
    arm: roll('arm'),
    control: roll('control'),
    velocity: roll('velocity')
  }

  const name = uniqueName(rng, taken)
  taken.add(name)

  // Roughly even, with a few players who'd rather not say.
  const g = rng()
  const gender: Gender = g < 0.45 ? 'M' : g < 0.9 ? 'F' : GENDERS[2]

  return { name, gender, ...ratings }
}

export function generatePlayers(rng: RNG, opts: GenerateOptions): NewPlayer[] {
  const taken = new Set(opts.taken ?? [])
  const count = Math.max(1, Math.min(200, Math.floor(opts.count)))
  return Array.from({ length: count }, () => generatePlayer(rng, opts, taken))
}

export { RATING_MAX, RATING_MIN }
