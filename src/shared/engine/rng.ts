import type { RNG } from './simulate'

/**
 * A small deterministic PRNG (a linear congruential generator). Simulation is seeded
 * rather than drawn from Math.random so that a game can be re-simulated from its seed
 * and produce exactly the same box score.
 */
export function seeded(seed: number): RNG {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0
}
