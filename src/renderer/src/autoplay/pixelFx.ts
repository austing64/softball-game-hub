import type { FxModule } from 'pixelfx'

/**
 * The pixelfx effects (https://github.com/patch-gg/pixelfx, MIT) the broadcast uses, loaded on
 * demand so each one is its own small chunk. Ids are pixelfx's own: `<category>/<name>`.
 */
const LOADERS = {
  'arcane/arcane-missiles': () => import('pixelfx/fx/arcane/arcane-missiles'),
  'arcane/blink-in': () => import('pixelfx/fx/arcane/blink-in'),
  'arcane/magic-circle-cast': () => import('pixelfx/fx/arcane/magic-circle-cast'),
  'arcane/mana-burst': () => import('pixelfx/fx/arcane/mana-burst'),
  'arcane/star-fall': () => import('pixelfx/fx/arcane/star-fall'),
  'arcane/time-stop': () => import('pixelfx/fx/arcane/time-stop'),
  'critters/bird': () => import('pixelfx/fx/critters/bird'),
  'critters/butterfly': () => import('pixelfx/fx/critters/butterfly'),
  'critters/ghost': () => import('pixelfx/fx/critters/ghost'),
  'critters/wisp': () => import('pixelfx/fx/critters/wisp'),
  // Our own: the ball in flight.
  'custom/ball': () => import('./ballTrail'),
  'explosions/cartoon-pow': () => import('pixelfx/fx/explosions/cartoon-pow'),
  'explosions/dirt-explosion': () => import('pixelfx/fx/explosions/dirt-explosion'),
  'explosions/firework-burst': () => import('pixelfx/fx/explosions/firework-burst'),
  'explosions/firework-rocket': () => import('pixelfx/fx/explosions/firework-rocket'),
  'explosions/implosion': () => import('pixelfx/fx/explosions/implosion'),
  'explosions/plasma-explosion': () => import('pixelfx/fx/explosions/plasma-explosion'),
  'explosions/small-explosion': () => import('pixelfx/fx/explosions/small-explosion'),
  'fire/fire-breath': () => import('pixelfx/fx/fire/fire-breath'),
  'fire/fire-ring': () => import('pixelfx/fx/fire/fire-ring'),
  'fire/fire-tornado': () => import('pixelfx/fx/fire/fire-tornado'),
  'fire/flame-pillar': () => import('pixelfx/fx/fire/flame-pillar'),
  'fire/meteor': () => import('pixelfx/fx/fire/meteor'),
  'holy/feather-burst': () => import('pixelfx/fx/holy/feather-burst'),
  'holy/heal-aoe': () => import('pixelfx/fx/holy/heal-aoe'),
  'holy/holy-pillar': () => import('pixelfx/fx/holy/holy-pillar'),
  'holy/resurrection': () => import('pixelfx/fx/holy/resurrection'),
  'holy/smite': () => import('pixelfx/fx/holy/smite'),
  'ice/blizzard-vortex': () => import('pixelfx/fx/ice/blizzard-vortex'),
  'ice/frost-nova': () => import('pixelfx/fx/ice/frost-nova'),
  'ice/ice-crystal': () => import('pixelfx/fx/ice/ice-crystal'),
  'ice/ice-shatter': () => import('pixelfx/fx/ice/ice-shatter'),
  'ice/ice-spikes': () => import('pixelfx/fx/ice/ice-spikes'),
  'ice/icicle-fall': () => import('pixelfx/fx/ice/icicle-fall'),
  'ice/snowflake-burst': () => import('pixelfx/fx/ice/snowflake-burst'),
  'impacts/blunt-hit': () => import('pixelfx/fx/impacts/blunt-hit'),
  'impacts/bullet-impact': () => import('pixelfx/fx/impacts/bullet-impact'),
  'impacts/crit-hit': () => import('pixelfx/fx/impacts/crit-hit'),
  'impacts/ground-slam': () => import('pixelfx/fx/impacts/ground-slam'),
  'impacts/heavy-landing': () => import('pixelfx/fx/impacts/heavy-landing'),
  'impacts/hit-spark': () => import('pixelfx/fx/impacts/hit-spark'),
  'impacts/parry': () => import('pixelfx/fx/impacts/parry'),
  'impacts/ricochet': () => import('pixelfx/fx/impacts/ricochet'),
  'impacts/shield-block': () => import('pixelfx/fx/impacts/shield-block'),
  'lightning/chain-lightning': () => import('pixelfx/fx/lightning/chain-lightning'),
  'lightning/electrified': () => import('pixelfx/fx/lightning/electrified'),
  'lightning/lightning-strike': () => import('pixelfx/fx/lightning/lightning-strike'),
  'lightning/storm-cloud': () => import('pixelfx/fx/lightning/storm-cloud'),
  'lightning/thunderclap': () => import('pixelfx/fx/lightning/thunderclap'),
  'lightning/zap-hit': () => import('pixelfx/fx/lightning/zap-hit'),
  'melee/claw-swipe': () => import('pixelfx/fx/melee/claw-swipe'),
  'melee/dagger-flurry': () => import('pixelfx/fx/melee/dagger-flurry'),
  'melee/hammer-smash': () => import('pixelfx/fx/melee/hammer-smash'),
  'melee/heavy-cleave': () => import('pixelfx/fx/melee/heavy-cleave'),
  'melee/scythe-reap': () => import('pixelfx/fx/melee/scythe-reap'),
  'melee/spear-sweep': () => import('pixelfx/fx/melee/spear-sweep'),
  'melee/uppercut': () => import('pixelfx/fx/melee/uppercut'),
  'nature/acid-splash': () => import('pixelfx/fx/nature/acid-splash'),
  'nature/boulder': () => import('pixelfx/fx/nature/boulder'),
  'nature/earth-spike': () => import('pixelfx/fx/nature/earth-spike'),
  'nature/healing-bloom': () => import('pixelfx/fx/nature/healing-bloom'),
  'nature/leaf-storm': () => import('pixelfx/fx/nature/leaf-storm'),
  'nature/poison-cloud': () => import('pixelfx/fx/nature/poison-cloud'),
  'nature/quake': () => import('pixelfx/fx/nature/quake'),
  'nature/root-snare': () => import('pixelfx/fx/nature/root-snare'),
  'nature/spore-burst': () => import('pixelfx/fx/nature/spore-burst'),
  'nature/thorns': () => import('pixelfx/fx/nature/thorns'),
  'nature/tornado': () => import('pixelfx/fx/nature/tornado'),
  'nature/toxic-puddle': () => import('pixelfx/fx/nature/toxic-puddle'),
  'nature/vine-whip': () => import('pixelfx/fx/nature/vine-whip'),
  'pickups/collect-burst': () => import('pixelfx/fx/pickups/collect-burst'),
  'shadow/curse': () => import('pixelfx/fx/shadow/curse'),
  'shadow/dark-explosion': () => import('pixelfx/fx/shadow/dark-explosion'),
  'shadow/grasping-hands': () => import('pixelfx/fx/shadow/grasping-hands'),
  'shadow/hex-sigil': () => import('pixelfx/fx/shadow/hex-sigil'),
  'shadow/life-steal': () => import('pixelfx/fx/shadow/life-steal'),
  'shadow/shadow-tendrils': () => import('pixelfx/fx/shadow/shadow-tendrils'),
  'spawn/poof': () => import('pixelfx/fx/spawn/poof'),
  'status/charmed': () => import('pixelfx/fx/status/charmed'),
  'ui/combo-counter': () => import('pixelfx/fx/ui/combo-counter'),
  'ui/confetti': () => import('pixelfx/fx/ui/confetti'),
  'ui/crit-number': () => import('pixelfx/fx/ui/crit-number'),
  'ui/damage-number': () => import('pixelfx/fx/ui/damage-number'),
  'ui/level-up': () => import('pixelfx/fx/ui/level-up'),
  'ui/quest-complete': () => import('pixelfx/fx/ui/quest-complete'),
  'water/fountain': () => import('pixelfx/fx/water/fountain'),
  'water/geyser': () => import('pixelfx/fx/water/geyser'),
  'water/splash': () => import('pixelfx/fx/water/splash'),
  'water/wave-crash': () => import('pixelfx/fx/water/wave-crash'),
  'water/whirlpool': () => import('pixelfx/fx/water/whirlpool'),
  'weather/cherry-blossoms': () => import('pixelfx/fx/weather/cherry-blossoms'),
  'weather/falling-leaves': () => import('pixelfx/fx/weather/falling-leaves'),
  'weather/rain': () => import('pixelfx/fx/weather/rain'),
  'weather/snow': () => import('pixelfx/fx/weather/snow'),
  'weather/storm': () => import('pixelfx/fx/weather/storm')
} satisfies Record<string, () => Promise<FxModule>>

export type FxId = keyof typeof LOADERS

const loaded = new Map<FxId, FxModule>()
const pending = new Map<FxId, Promise<FxModule>>()

/** The module if it has already arrived, so a cue can fire on the same frame. */
export function loadedFx(id: FxId): FxModule | undefined {
  return loaded.get(id)
}

export function loadFx(id: FxId): Promise<FxModule> {
  let p = pending.get(id)
  if (!p) {
    p = LOADERS[id]().then((mod) => {
      loaded.set(id, mod)
      return mod
    })
    pending.set(id, p)
  }
  return p
}

/** Fetch every effect up front so the first home run doesn't wait on a chunk. */
export function preloadAllFx(): void {
  for (const id of Object.keys(LOADERS) as FxId[]) void loadFx(id).catch(() => undefined)
}
