import type { TeamElement } from '@shared/types'
import type { BallAnim, Callout, FxKind, FxTier } from '@shared/engine/timeline'
import type { TrailStyle } from './ballTrail'
import type { Point } from '@shared/engine/field'
import { ELEMENT_INFO } from '@shared/engine/pokemon'
import type { FxId } from './pixelFx'

/**
 * Which pixelfx effect each play becomes, for each of the eighteen elements. A hit or a run wears
 * the batting team's element, an out the fielding team's. Singles, doubles and triples each have
 * their own effect where the ball went, climbing in size; home runs get a showpiece in the middle of
 * the diamond plus fireworks over the whole screen, and a grand slam brings the element's weather.
 * Runs scored off one hit escalate: each lands bigger and brighter than the one before.
 */

/** One effect to start on an FxLayer. */
export interface FxSpec {
  id: FxId
  /** Where the effect's origin lands, in percent of the layer: the feet, for ground effects. */
  at: Point
  /** A dark-to-bright colour ramp; the effect's own colours when left out. */
  palette?: string[]
  /** The effect's own options (text, height, reach…). */
  opts?: Record<string, unknown>
  /** Seconds a looping effect runs before fading out. */
  hold?: number
  /** Seconds after the cue. */
  delay?: number
  /** Mirror it: effects face right, so ones on the right half turn to face the field. */
  flip?: boolean
  /** Repeat across the whole layer (weather). */
  tile?: boolean
  /** Draw it this many times bigger, on coarser pixels. */
  scale?: number
  /** Glow strength, 1 by default. */
  light?: number
  /** Draw above every other effect (text). */
  over?: boolean
  /** Seconds before a one-shot is faded out early. */
  life?: number
  /** A route through the layer, in percent like `at`, for effects that travel (the ball). */
  path?: Point[]
}

interface Pick {
  id: FxId
  /** true: recolour with the element's ramp; a ramp: recolour with that; left out: native colours. */
  pal?: true | string[]
  hold?: number
  opts?: Record<string, unknown>
}

interface Look {
  single: Pick[]
  double: Pick[]
  triple: Pick[]
  /** Outs, strikeouts and double plays, for the fielding team. */
  out: Pick[]
  /** Each runner crossing the plate; scaled up run by run. */
  run: Pick[]
  /** Home runs and grand slams, centre stage. */
  huge: Pick[]
  /** Full-screen weather for a grand slam. */
  weather?: FxId
}

// Ramps from pixelfx's PAL (src/core/color.js), dark to bright.
const RAMP = {
  ember: ['#1a0a0e', '#3d1012', '#701a14', '#a8301a', '#e0561e', '#ff8a2a', '#ffc46a'],
  arcane: ['#140a26', '#2b1252', '#481c88', '#6b2cc0', '#9a48ec', '#c684ff', '#ecc8ff', '#ffffff'],
  shadow: ['#050308', '#0f0a18', '#1c1230', '#2c1a4a', '#432468', '#5e3290', '#8048b8', '#a970e0'],
  earth: ['#140e0a', '#2a1e14', '#47321e', '#69492a', '#8e6638', '#b88a52', '#dcb47c'],
  stone: ['#0e0e12', '#1c1c24', '#2c2c38', '#42424f', '#5c5c6b', '#7d7d8c', '#a4a4b2', '#d0d0da'],
  metal: ['#0c0e14', '#1c2230', '#2e3648', '#4a5468', '#6e7a90', '#9aa6ba', '#d0d8e6', '#ffffff'],
  gold: ['#1e1206', '#4a2c08', '#86520c', '#c48412', '#f0b424', '#ffe066', '#fff6c4', '#ffffff']
}

const LOOKS: Record<TeamElement, Look> = {
  normal: {
    single: [{ id: 'explosions/cartoon-pow', opts: { text: 'POW!' } }],
    double: [{ id: 'impacts/crit-hit' }, { id: 'explosions/cartoon-pow', opts: { text: 'BAM!' } }],
    triple: [{ id: 'ui/combo-counter', pal: true, opts: { count: 3, label: 'BASES' } }, { id: 'impacts/crit-hit' }],
    out: [{ id: 'impacts/blunt-hit' }],
    run: [{ id: 'ui/confetti' }],
    huge: [{ id: 'impacts/ground-slam' }, { id: 'explosions/cartoon-pow', opts: { text: 'KAPOW!' } }]
  },
  fire: {
    single: [{ id: 'fire/fire-tornado', hold: 0.9 }],
    double: [{ id: 'explosions/small-explosion' }],
    triple: [{ id: 'fire/flame-pillar' }],
    out: [{ id: 'melee/heavy-cleave', pal: RAMP.ember }],
    run: [{ id: 'fire/fire-ring' }],
    huge: [{ id: 'fire/meteor' }, { id: 'fire/fire-ring' }]
  },
  water: {
    single: [{ id: 'water/splash' }],
    double: [{ id: 'water/wave-crash' }],
    triple: [{ id: 'water/geyser' }],
    out: [{ id: 'water/whirlpool', hold: 1.2 }],
    run: [{ id: 'water/fountain', hold: 1.4 }],
    huge: [{ id: 'water/geyser' }, { id: 'water/wave-crash' }],
    weather: 'weather/rain'
  },
  grass: {
    single: [{ id: 'nature/vine-whip' }],
    double: [{ id: 'nature/thorns' }],
    triple: [{ id: 'nature/leaf-storm', hold: 1.6 }],
    out: [{ id: 'nature/root-snare' }],
    run: [{ id: 'nature/healing-bloom' }],
    huge: [{ id: 'nature/tornado', hold: 2.2 }, { id: 'nature/healing-bloom' }],
    weather: 'weather/falling-leaves'
  },
  electric: {
    single: [{ id: 'lightning/zap-hit', pal: true }],
    double: [{ id: 'lightning/thunderclap', pal: true }],
    triple: [{ id: 'lightning/lightning-strike', pal: true }],
    out: [{ id: 'lightning/chain-lightning', pal: true }],
    run: [{ id: 'lightning/electrified', pal: true, hold: 1.2 }],
    huge: [{ id: 'lightning/storm-cloud', pal: true, hold: 2.4 }, { id: 'lightning/lightning-strike', pal: true }],
    weather: 'weather/storm'
  },
  ice: {
    single: [{ id: 'ice/snowflake-burst' }],
    double: [{ id: 'ice/icicle-fall' }],
    triple: [{ id: 'ice/ice-spikes' }],
    out: [{ id: 'ice/ice-shatter' }],
    run: [{ id: 'ice/ice-crystal', hold: 1.2 }],
    huge: [{ id: 'ice/frost-nova' }, { id: 'ice/blizzard-vortex', hold: 2 }],
    weather: 'weather/snow'
  },
  fighting: {
    single: [{ id: 'melee/uppercut', pal: true }],
    double: [{ id: 'impacts/crit-hit', pal: true }, { id: 'explosions/cartoon-pow', opts: { text: 'WHAM!' } }],
    triple: [{ id: 'melee/hammer-smash', pal: true }],
    out: [{ id: 'impacts/blunt-hit', pal: true }],
    run: [{ id: 'explosions/cartoon-pow', opts: { text: 'POW!' } }],
    huge: [{ id: 'impacts/ground-slam', pal: true }, { id: 'impacts/crit-hit', pal: true }]
  },
  poison: {
    single: [{ id: 'nature/acid-splash', pal: true }],
    double: [{ id: 'nature/toxic-puddle', pal: true, hold: 1.4 }],
    triple: [{ id: 'nature/spore-burst', pal: true }],
    out: [{ id: 'nature/poison-cloud', pal: true, hold: 1.4 }],
    run: [{ id: 'explosions/plasma-explosion', pal: true }],
    huge: [{ id: 'nature/spore-burst', pal: true }, { id: 'nature/poison-cloud', pal: true, hold: 2.5 }]
  },
  ground: {
    single: [{ id: 'impacts/heavy-landing' }],
    double: [{ id: 'nature/earth-spike' }],
    triple: [{ id: 'explosions/dirt-explosion' }],
    out: [{ id: 'impacts/blunt-hit' }],
    run: [{ id: 'nature/quake' }],
    huge: [{ id: 'explosions/dirt-explosion' }, { id: 'impacts/ground-slam', pal: RAMP.earth }]
  },
  flying: {
    single: [{ id: 'holy/feather-burst' }],
    double: [{ id: 'critters/bird', hold: 1.4 }],
    triple: [{ id: 'nature/tornado', pal: true, hold: 1.6 }],
    out: [{ id: 'melee/spear-sweep', pal: true }],
    run: [{ id: 'pickups/collect-burst', pal: true }],
    huge: [{ id: 'nature/tornado', pal: true, hold: 2.2 }, { id: 'holy/feather-burst' }]
  },
  psychic: {
    single: [{ id: 'arcane/mana-burst', pal: true }],
    double: [{ id: 'arcane/arcane-missiles', pal: true }],
    triple: [{ id: 'arcane/magic-circle-cast', pal: true }],
    out: [{ id: 'arcane/time-stop', pal: true }],
    run: [{ id: 'arcane/blink-in', pal: true }],
    huge: [{ id: 'arcane/star-fall', pal: true }, { id: 'arcane/magic-circle-cast', pal: true }]
  },
  bug: {
    single: [{ id: 'melee/dagger-flurry', pal: true }],
    double: [{ id: 'critters/butterfly', hold: 1.4 }],
    triple: [{ id: 'nature/spore-burst', pal: true }],
    out: [{ id: 'melee/claw-swipe', pal: true }],
    run: [{ id: 'nature/leaf-storm', hold: 1.4 }],
    huge: [{ id: 'nature/tornado', hold: 2.2 }, { id: 'critters/butterfly', hold: 2.4 }],
    weather: 'weather/falling-leaves'
  },
  rock: {
    single: [{ id: 'impacts/blunt-hit' }],
    double: [{ id: 'impacts/heavy-landing', pal: RAMP.stone }],
    triple: [{ id: 'nature/boulder' }],
    out: [{ id: 'nature/earth-spike', pal: RAMP.stone }],
    run: [{ id: 'nature/quake', pal: RAMP.stone }],
    huge: [{ id: 'impacts/ground-slam', pal: RAMP.stone }, { id: 'nature/boulder' }]
  },
  ghost: {
    single: [{ id: 'shadow/curse' }],
    double: [{ id: 'critters/wisp', hold: 1.4 }],
    triple: [{ id: 'shadow/grasping-hands' }],
    out: [{ id: 'melee/scythe-reap' }],
    run: [{ id: 'critters/ghost', hold: 1.6 }],
    huge: [{ id: 'shadow/dark-explosion' }, { id: 'critters/wisp', hold: 2.4 }]
  },
  dragon: {
    single: [{ id: 'fire/fire-breath', pal: RAMP.arcane, hold: 0.7 }],
    double: [{ id: 'explosions/plasma-explosion' }],
    triple: [{ id: 'fire/meteor', pal: RAMP.arcane }],
    out: [{ id: 'melee/claw-swipe', pal: RAMP.arcane }],
    run: [{ id: 'fire/fire-tornado', pal: RAMP.arcane, hold: 1.2 }],
    huge: [{ id: 'fire/meteor', pal: RAMP.arcane }, { id: 'fire/flame-pillar', pal: RAMP.arcane }]
  },
  dark: {
    single: [{ id: 'melee/claw-swipe', pal: RAMP.shadow }],
    double: [{ id: 'explosions/implosion' }],
    triple: [{ id: 'shadow/shadow-tendrils' }],
    out: [{ id: 'shadow/hex-sigil' }],
    run: [{ id: 'shadow/life-steal' }],
    huge: [{ id: 'shadow/dark-explosion' }, { id: 'shadow/shadow-tendrils' }]
  },
  steel: {
    single: [{ id: 'impacts/parry', pal: RAMP.metal }],
    double: [{ id: 'impacts/ricochet', pal: RAMP.metal }],
    triple: [{ id: 'melee/hammer-smash', pal: RAMP.metal }],
    out: [{ id: 'impacts/shield-block', pal: RAMP.metal }],
    run: [{ id: 'impacts/bullet-impact', pal: RAMP.metal }],
    huge: [{ id: 'impacts/ground-slam', pal: RAMP.metal }, { id: 'impacts/parry', pal: RAMP.metal }]
  },
  fairy: {
    single: [{ id: 'pickups/collect-burst', pal: true }],
    double: [{ id: 'holy/smite', pal: true }],
    triple: [{ id: 'holy/holy-pillar', pal: true }],
    out: [{ id: 'status/charmed', hold: 1.2 }],
    run: [{ id: 'holy/heal-aoe', pal: true }],
    huge: [{ id: 'holy/resurrection', pal: true }, { id: 'holy/heal-aoe', pal: true }],
    weather: 'weather/cherry-blossoms'
  }
}

/** Centre stage for the showpieces: the mound, so tall effects stay on the field. */
const CENTRE: Point = [50, 62]

/** How much bigger each run off the same hit lands: the 1st, 2nd, 3rd, 4th. */
const RUN_SCALE = [1, 1.4, 1.85, 2.4]
/** How far (percent of field height, at scale 1) a run effect rises off the plate. */
const RUN_CLEARANCE = 26

const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const rgbToHex = (rgb: number[]): string => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const mixHex = (a: string, b: string, t: number): string => {
  const x = hexToRgb(a)
  const y = hexToRgb(b)
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t))
}

const ramps = new Map<TeamElement, string[]>()
/** The element's colour as an 8-step pixelfx ramp: near-black, through the type colour, to white. */
export function elementRamp(element: TeamElement): string[] {
  let r = ramps.get(element)
  if (!r) {
    const info = ELEMENT_INFO[element] ?? ELEMENT_INFO.normal
    const c = info.color
    const light = mixHex(info.accent, '#ffffff', 0.15)
    r = [
      mixHex(c, '#06040a', 0.86),
      mixHex(c, '#06040a', 0.68),
      mixHex(c, '#06040a', 0.45),
      mixHex(c, '#06040a', 0.2),
      c,
      mixHex(c, light, 0.5),
      light,
      '#ffffff'
    ]
    ramps.set(element, r)
  }
  return r
}

function specs(
  element: TeamElement,
  picks: Pick[],
  at: Point,
  reduced: boolean,
  extra: { delay?: number; scale?: number; light?: number } = {}
): FxSpec[] {
  const { delay = 0, ...rest } = extra
  return (reduced ? picks.slice(0, 1) : picks).map((p, i) => ({
    id: p.id,
    at,
    palette: p.pal === true ? elementRamp(element) : p.pal,
    opts: p.opts,
    hold: p.hold,
    delay: delay + i * 0.25,
    flip: at[0] > 55,
    ...rest
  }))
}

/** The nth run of one play, scaled and brightened, with the run count stamped over the plate. */
function runFx(element: TeamElement, look: Look, at: Point, seq: number, reduced: boolean): FxSpec[] {
  const n = Math.max(1, Math.min(4, seq))
  const ramp = elementRamp(element)
  const scale = RUN_SCALE[n - 1]
  const light = 1 + 0.4 * (n - 1)
  const out = specs(element, look.run, at, reduced, { scale, light })
  if (reduced) return out
  // The count rides above the run effect, which grows taller with every run, so it climbs too.
  const above: Point = [at[0], Math.max(14, at[1] - RUN_CLEARANCE * scale)]
  if (n >= 2)
    out.push({ id: 'ui/combo-counter', at: above, palette: ramp, opts: { count: n, label: 'RUNS' }, delay: 0.15, scale: 1 + 0.1 * n, over: true })
  if (n >= 3) out.push({ id: 'impacts/crit-hit', at, palette: ramp, scale: scale * 0.8, light, delay: 0.05 })
  if (n >= 4) out.push({ id: 'impacts/ground-slam', at, palette: ramp, scale: 1.4, light, delay: 0.1 })
  return out
}

/** Effects on the field for one cue. */
export function fieldFx(
  element: TeamElement,
  kind: FxKind,
  tier: FxTier,
  at: Point,
  reduced: boolean,
  seq = 1
): FxSpec[] {
  const look = LOOKS[element] ?? LOOKS.normal
  const ramp = elementRamp(element)
  switch (kind) {
    case 'ball':
      return reduced ? [] : [{ id: 'pickups/collect-burst', at, palette: ramp }]
    case 'strike':
      return reduced ? [] : [{ id: 'impacts/hit-spark', at, palette: ramp }]
    case 'walk':
      return [{ id: 'pickups/collect-burst', at, palette: ramp, scale: 1.2 }]
    case 'error':
      return [{ id: 'spawn/poof', at, palette: ramp, scale: 1.2 }]
    case 'fielders_choice':
    case 'sacfly':
      return specs(element, look.single, at, true)
    case 'single':
      return specs(element, look.single, at, reduced)
    case 'double':
      return specs(element, look.double, at, reduced, { scale: 1.1, light: 1.2 })
    case 'triple':
      return specs(element, look.triple, at, reduced, { scale: 1.25, light: 1.4 })
    case 'homerun':
    case 'grand_slam':
      return specs(element, look.huge, CENTRE, reduced, { light: 1.3 })
    case 'out':
    case 'double_play':
      return specs(element, look.out, at, reduced)
    case 'strikeout':
      return [
        ...specs(element, look.out, at, reduced),
        ...(reduced || tier < 3 ? [] : [{ id: 'impacts/crit-hit' as const, at, palette: ramp, delay: 0.1 }])
      ]
    case 'run':
      return runFx(element, look, at, seq, reduced)
    default:
      return []
  }
}

function fireworks(element: TeamElement, count: number, start = 0): FxSpec[] {
  const palette = elementRamp(element)
  const out: FxSpec[] = []
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 50 : 12 + (76 * i) / (count - 1)
    out.push(
      i % 2 === 0
        ? { id: 'explosions/firework-rocket', at: [x, 100], palette, opts: { tips: RAMP.gold.slice(2, 8) }, delay: start + i * 0.32 }
        : { id: 'explosions/firework-burst', at: [x, 34 + (i % 3) * 6], palette, opts: { core: RAMP.gold.slice(1) }, delay: start + i * 0.32 }
    )
  }
  return out
}

/** Effects over the whole window: fireworks for home runs, big run counts and the final, weather for a grand slam. */
export function screenFx(element: TeamElement, kind: FxKind, tier: FxTier, reduced: boolean): FxSpec[] {
  if (kind === 'game_end') return fireworks(element, reduced ? 1 : 7, 0.2)
  if (tier < 5) return []
  if (reduced) return fireworks(element, 1, 0.4)
  if (kind === 'run') return fireworks(element, tier >= 6 ? 5 : 2, 0.1)
  if (kind !== 'grand_slam') return fireworks(element, 3, 0.4)
  const look = LOOKS[element] ?? LOOKS.normal
  return [
    ...fireworks(element, 6, 0.3),
    { id: 'ui/confetti', at: [18, 100], delay: 0.2 },
    { id: 'ui/confetti', at: [82, 100], delay: 0.5, flip: true },
    ...(look.weather ? [{ id: look.weather, at: [50, 50] as Point, tile: true, hold: 4.5 }] : [])
  ]
}

/** The beam's halo goes round nobody: the batter is a sprite of ours, not pixelfx's stand-in hero. */
const NO_ACTOR = { mask: { w: 1, h: 1, data: new Uint8Array(1) }, pixels: null, x: 0, y: 0, w: 1, h: 1, k: 1, head: [0, 0], chest: [0, 0] }

/** One call in pixel letters, in the team's colours, over every other effect. */
export function calloutFx(element: TeamElement, c: Callout): FxSpec[] {
  const ramp = elementRamp(element)
  const base = { at: c.at, over: true, scale: c.scale }
  switch (c.style) {
    case 'pop':
      return [{ ...base, id: 'ui/damage-number', palette: ramp, opts: { text: c.text } }]
    case 'stamp':
      return [{ ...base, id: 'ui/crit-number', palette: ramp, opts: { text: c.text, label: c.label ?? '' } }]
    case 'beam':
      return [{ ...base, id: 'ui/level-up', palette: ramp, opts: { text: c.text, actor: NO_ACTOR } }]
    case 'ribbon':
      // Gold letters on a ribbon in the team's colour.
      return [{ ...base, id: 'ui/quest-complete', opts: { text: c.text, ribbon: ramp.slice(0, 7) } }]
  }
}

/** How each element's ball sheds as it flies. */
const TRAIL: Record<TeamElement, TrailStyle> = {
  normal: 'mote',
  fire: 'ember',
  water: 'drip',
  grass: 'leaf',
  electric: 'zap',
  ice: 'frost',
  fighting: 'dust',
  poison: 'smoke',
  ground: 'dust',
  flying: 'mote',
  psychic: 'mote',
  bug: 'leaf',
  rock: 'dust',
  ghost: 'smoke',
  dragon: 'ember',
  dark: 'smoke',
  steel: 'zap',
  fairy: 'mote'
}

/** How long the ball takes over its whole path, in seconds at 1x. */
export function ballSeconds(kind: 'pitch' | 'hit', stepMs: number): number {
  return kind === 'pitch' ? 0.26 : (stepMs * 0.8) / 1000
}

function ballSpec(element: TeamElement, path: Point[], travel: number, reduced: boolean, extra: { sizes?: number[]; streak?: number; delay?: number } = {}): FxSpec {
  return {
    id: 'custom/ball',
    at: path[0],
    path,
    palette: elementRamp(element),
    opts: { travel, style: TRAIL[element] ?? 'mote', radius: 3.2, streak: extra.streak ?? 0.2, sizes: extra.sizes, calm: reduced },
    delay: extra.delay,
    life: travel + 0.6
  }
}

/**
 * The ball's flight as pixel effects. Every leg of the path takes the same time. The pitch wears the
 * pitcher's element; once it's hit it wears the batter's, and any throws after that are the
 * fielders' again.
 */
export function ballFx(pitcher: TeamElement, batter: TeamElement, ball: BallAnim, pitch: boolean, stepMs: number, reduced: boolean): FxSpec[] {
  const pts = ball.path
  const legs = Math.max(1, pts.length - 1)
  const seconds = ballSeconds(pitch ? 'pitch' : 'hit', stepMs)
  const leg = seconds / legs
  if (pitch || pts.length < 3) return [ballSpec(pitcher, pts, seconds, reduced, { streak: 0.12 })]
  const out = [ballSpec(pitcher, pts.slice(0, 2), leg, reduced, { streak: 0.12 })]
  // The hit. A fly ball climbs toward the camera on its way out, so it swells at the top.
  const [from, to] = [pts[1], pts[2]]
  const fly = ball.arc === 'fly'
  const hit: Point[] = fly ? [from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 6], to] : [from, to]
  out.push(ballSpec(batter, hit, leg, reduced, { sizes: fly ? [1, 2.6, 1] : undefined, streak: 0.24, delay: leg }))
  // Throws around the infield.
  if (pts.length > 3) out.push(ballSpec(pitcher, pts.slice(2), leg * (pts.length - 3), reduced, { streak: 0.16, delay: leg * 2 }))
  return out
}
