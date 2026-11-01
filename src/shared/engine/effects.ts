import type { AttributeKey, EffectKind, Ratings } from '../types'
import { clampRating } from './ratings'
import type { RNG } from './simulate'

/**
 * Buffs and debuffs: conditions a player carries into games — a hot streak, a burn, a sore arm.
 * Before every game each player on both rosters may pick one up; it then bends their ratings
 * for anything from that one game to the rest of the season, depending on what it is. The
 * stored ratings never change — the simulator sees the bent ones, game by game — so this is
 * pure season variance on top of the slow, earned development in development.ts.
 *
 * A player can carry several at once, but each one makes the next less likely.
 */

export interface EffectDuration {
  /** Games it lasts, the game it starts in included. Rolled between the two. */
  min: number
  max: number
}

export interface EffectDef {
  key: string
  name: string
  emoji: string
  kind: EffectKind
  /** One line of flavour for the tooltip. */
  blurb: string
  /** Rating points added (or taken away) while it lasts. */
  mods: Partial<Ratings>
  /** How long it lasts, or 'season' for the rest of the season, playoffs included. */
  duration: EffectDuration | 'season'
  /** How often it is drawn, against the others. The season-long ones are rare. */
  weight: number
}

export const EFFECTS: EffectDef[] = [
  // ---- Buffs -------------------------------------------------------------------------------
  {
    key: 'hot_streak',
    name: 'Hot Streak',
    emoji: '🔥',
    kind: 'buff',
    blurb: 'Seeing the ball like a beach ball.',
    mods: { contact: 2, power: 1 },
    duration: { min: 2, max: 4 },
    weight: 10
  },
  {
    key: 'swords_dance',
    name: 'Swords Dance',
    emoji: '⚔️',
    kind: 'buff',
    blurb: 'Sharpened up for one big day at the plate.',
    mods: { power: 3 },
    duration: { min: 1, max: 1 },
    weight: 10
  },
  {
    key: 'focus_energy',
    name: 'Focus Energy',
    emoji: '🎯',
    kind: 'buff',
    blurb: 'Locked in on every pitch.',
    mods: { eye: 2, contact: 1 },
    duration: { min: 1, max: 2 },
    weight: 10
  },
  {
    key: 'agility',
    name: 'Agility',
    emoji: '💨',
    kind: 'buff',
    blurb: 'An extra step on everybody.',
    mods: { speed: 3 },
    duration: { min: 1, max: 3 },
    weight: 10
  },
  {
    key: 'iron_defense',
    name: 'Iron Defense',
    emoji: '🛡️',
    kind: 'buff',
    blurb: 'Nothing gets past the glove.',
    mods: { fielding: 2, arm: 1 },
    duration: { min: 2, max: 4 },
    weight: 10
  },
  {
    key: 'calm_mind',
    name: 'Calm Mind',
    emoji: '🧘',
    kind: 'buff',
    blurb: 'Slows the game right down.',
    mods: { control: 2, eye: 1 },
    duration: { min: 1, max: 3 },
    weight: 10
  },
  {
    key: 'charged_up',
    name: 'Charged Up',
    emoji: '⚡',
    kind: 'buff',
    blurb: 'Bringing the heat, and the throws to match.',
    mods: { velocity: 2, arm: 1 },
    duration: { min: 1, max: 2 },
    weight: 10
  },
  {
    key: 'breakout',
    name: 'Breakout Season',
    emoji: '🌟',
    kind: 'buff',
    blurb: 'Everything has clicked, and it is staying clicked.',
    mods: { contact: 1, power: 1, eye: 1, speed: 1, fielding: 1, arm: 1, control: 1, velocity: 1 },
    duration: 'season',
    weight: 1.5
  },

  // ---- Debuffs -----------------------------------------------------------------------------
  {
    key: 'paralyzed',
    name: 'Paralyzed',
    emoji: '🟡',
    kind: 'debuff',
    blurb: 'Stiff legs and a slow first step.',
    mods: { speed: -3, fielding: -1 },
    duration: { min: 1, max: 2 },
    weight: 10
  },
  {
    key: 'burned',
    name: 'Burned',
    emoji: '♨️',
    kind: 'debuff',
    blurb: 'A burn saps the swing of its strength.',
    mods: { power: -3 },
    duration: { min: 2, max: 3 },
    weight: 10
  },
  {
    key: 'poisoned',
    name: 'Poisoned',
    emoji: '☠️',
    kind: 'debuff',
    blurb: 'Under the weather, and it is lingering.',
    mods: { contact: -1, power: -1, eye: -1, speed: -1, fielding: -1, arm: -1, control: -1, velocity: -1 },
    duration: { min: 3, max: 5 },
    weight: 8
  },
  {
    key: 'drowsy',
    name: 'Drowsy',
    emoji: '💤',
    kind: 'debuff',
    blurb: 'Did not sleep. Swinging late.',
    mods: { contact: -2, speed: -1 },
    duration: { min: 1, max: 1 },
    weight: 10
  },
  {
    key: 'confused',
    name: 'Confused',
    emoji: '💫',
    kind: 'debuff',
    blurb: 'Can not find the strike zone from either side of it.',
    mods: { eye: -2, control: -2 },
    duration: { min: 1, max: 2 },
    weight: 10
  },
  {
    key: 'frozen',
    name: 'Frozen Bat',
    emoji: '🧊',
    kind: 'debuff',
    blurb: 'Ice cold at the plate.',
    mods: { contact: -2, power: -1 },
    duration: { min: 2, max: 4 },
    weight: 10
  },
  {
    key: 'sore_arm',
    name: 'Sore Arm',
    emoji: '🩹',
    kind: 'debuff',
    blurb: 'Every throw hurts a little.',
    mods: { arm: -2, velocity: -2 },
    duration: { min: 3, max: 6 },
    weight: 8
  },
  {
    key: 'nagging_injury',
    name: 'Nagging Injury',
    emoji: '🤕',
    kind: 'debuff',
    blurb: 'Playing through it — for the rest of the season.',
    mods: { speed: -2, fielding: -1, arm: -1 },
    duration: 'season',
    weight: 1.5
  },

  // ---- Mixed -------------------------------------------------------------------------------
  {
    key: 'outrage',
    name: 'Outrage',
    emoji: '😤',
    kind: 'mixed',
    blurb: 'Swinging out of their shoes at everything.',
    mods: { power: 3, eye: -2, control: -2 },
    duration: { min: 1, max: 3 },
    weight: 6
  },
  {
    key: 'shell_smash',
    name: 'Shell Smash',
    emoji: '🐚',
    kind: 'mixed',
    blurb: 'All offense, no defense.',
    mods: { power: 2, speed: 2, fielding: -2, arm: -2 },
    duration: { min: 1, max: 2 },
    weight: 6
  }
]

const BY_KEY = new Map(EFFECTS.map((e) => [e.key, e]))

export function findEffect(key: string): EffectDef | undefined {
  return BY_KEY.get(key)
}

/**
 * The chance a player with nothing on them picks something up before a game. Conditions last
 * a little over two games on average, so this keeps about two players on a ten-player roster
 * carrying something at any one time — one to three, most days.
 */
export const EFFECT_CHANCE = 0.08
/** Each condition already carried multiplies the chance of another by this. */
export const EFFECT_STACK_DECAY = 0.35
/** Nobody carries more than this many at once. */
export const EFFECT_MAX_STACK = 4

/** The chance of picking up one more, carrying `carried` already. */
export function stackChance(carried: number): number {
  return carried >= EFFECT_MAX_STACK ? 0 : EFFECT_CHANCE * EFFECT_STACK_DECAY ** carried
}

export interface RolledEffect {
  key: string
  /** Games it lasts, or null for the rest of the season. */
  duration: number | null
}

function draw(options: EffectDef[], rng: RNG): EffectDef {
  const total = options.reduce((s, e) => s + e.weight, 0)
  let x = rng() * total
  for (const e of options) {
    x -= e.weight
    if (x < 0) return e
  }
  return options[options.length - 1]
}

export function rollDuration(def: EffectDef, rng: RNG): number | null {
  if (def.duration === 'season') return null
  const { min, max } = def.duration
  return min + Math.floor(rng() * (max - min + 1))
}

/**
 * Roll what a player picks up before a game, given what they carry already. Usually nothing.
 * Every pickup makes the next one less likely, and nobody gets the same condition twice over.
 */
export function rollEffects(carried: string[], rng: RNG): RolledEffect[] {
  const have = new Set(carried)
  const out: RolledEffect[] = []
  while (rng() < stackChance(have.size)) {
    const options = EFFECTS.filter((e) => !have.has(e.key))
    if (options.length === 0) break
    const def = draw(options, rng)
    have.add(def.key)
    out.push({ key: def.key, duration: rollDuration(def, rng) })
  }
  return out
}

/** The net change to each rating from a set of conditions. Unknown keys are ignored. */
export function netMods(keys: string[]): Partial<Ratings> {
  const net: Partial<Ratings> = {}
  for (const key of keys) {
    const def = findEffect(key)
    if (!def) continue
    for (const [attr, delta] of Object.entries(def.mods) as [AttributeKey, number][]) {
      net[attr] = (net[attr] ?? 0) + delta
    }
  }
  return net
}

/** Ratings as the simulator should see them today: base ratings plus every condition, clamped. */
export function applyEffects(ratings: Ratings, keys: string[]): Ratings {
  if (keys.length === 0) return ratings
  const out = { ...ratings }
  for (const [attr, delta] of Object.entries(netMods(keys)) as [AttributeKey, number][]) {
    out[attr] = clampRating(out[attr] + delta)
  }
  return out
}

/** "1 game", "2–4 games", "Rest of season" — for the help text and tooltips. */
export function durationLabel(def: EffectDef): string {
  if (def.duration === 'season') return 'Rest of the season'
  const { min, max } = def.duration
  if (min === max) return `${min} game${min === 1 ? '' : 's'}`
  return `${min}–${max} games`
}
