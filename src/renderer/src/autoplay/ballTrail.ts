import type { FxMeta } from 'pixelfx'

/**
 * The ball in flight, as a pixelfx effect of our own: a glowing ball in the team's element running
 * along a path, a streak of light behind it that cools from white through the element's colour,
 * and bits shed off it that behave like the element (embers rise, droplets fall, sparks crackle).
 * The path is in frame pixels from the effect's origin; the ball covers it in `travel` seconds,
 * each leg taking the same time, the same timing the field's runners and fielders use.
 */

export type TrailStyle = 'ember' | 'drip' | 'zap' | 'frost' | 'leaf' | 'smoke' | 'mote' | 'dust'

interface Opts {
  path: Array<[number, number]>
  /** Ball size per path point (a fly ball swells as it climbs toward the camera). */
  sizes?: number[]
  travel: number
  palette: string[]
  style: TrailStyle
  /** Radius in frame pixels at size 1. */
  radius: number
  /** Seconds of streak behind the ball. */
  streak: number
  seed: number
  /** Reduced effects: the ball and its streak, nothing shed. */
  calm?: boolean
}

/** The painter pixelfx hands an effect; only the calls used here. */
interface Painter {
  dot(x: number, y: number, c: number, a?: number): void
  light(x: number, y: number, c: number, k?: number): void
  glow(x: number, y: number, r: number, c: number, k?: number): void
  glowLine(x0: number, y0: number, x1: number, y1: number, r: number, c: number, k?: number): void
  disc(cx: number, cy: number, r: number, c: number, a: number): void
  line(x0: number, y0: number, x1: number, y1: number, c: number, a?: number): void
}

const TAIL = 0.6

export const meta: FxMeta = {
  name: 'Ball trail',
  size: [64, 64],
  origin: [0, 0],
  // Long enough for the slowest hit; the instance ends itself once the ball is down and the streak gone.
  duration: 6,
  loop: false,
  // pixelfx resamples a caller's ramp to the default's length, so the default has the full 8 steps.
  options: {
    path: [[0, 0]],
    travel: 0.3,
    palette: ['#0c0c10', '#1c1c24', '#34343f', '#5a5a66', '#8c8c99', '#b8b8c4', '#e0e0e8', '#ffffff'],
    style: 'mote',
    radius: 2.5,
    streak: 0.16,
    seed: 1
  }
}

/** '#rrggbb' as pixelfx's 0xAABBGGRR. */
const col = (h: string): number => {
  const n = parseInt(h.slice(1, 7), 16)
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  c: number
}

export function create(o: Opts): {
  update: (dt: number) => void
  draw: (p: Painter, t: number) => void
} {
  const C = o.palette.map(col)
  const R = rng(o.seed)
  const legs = Math.max(1, o.path.length - 1)
  const sizes = o.sizes ?? o.path.map(() => 1)
  const trail: Array<{ x: number; y: number; t: number; s: number }> = []
  const bits: Bit[] = []
  let t = 0

  /** Where the ball is, and how big, at time t. */
  const at = (time: number): [number, number, number] => {
    const u = Math.min(1, Math.max(0, time / o.travel)) * legs
    const i = Math.min(legs - 1, Math.floor(u))
    const f = u - i
    const a = o.path[i]
    const b = o.path[Math.min(o.path.length - 1, i + 1)]
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, sizes[i] + (sizes[Math.min(sizes.length - 1, i + 1)] - sizes[i]) * f]
  }

  const shed = (x: number, y: number, s: number, dx: number, dy: number): void => {
    const pick = (lo: number, hi: number): number => lo + R() * (hi - lo)
    const jitter = o.radius * s * 0.8
    const bx = x + pick(-jitter, jitter)
    const by = y + pick(-jitter, jitter)
    // Shed bits keep a little of the ball's way, against its direction.
    const vx = -dx * 0.08
    const vy = -dy * 0.08
    const c = C[Math.floor(pick(4, 8))]
    switch (o.style) {
      case 'ember':
        bits.push({ x: bx, y: by, vx: vx + pick(-8, 8), vy: vy - pick(14, 34), life: pick(0.25, 0.5), max: 0.5, c })
        break
      case 'drip':
        bits.push({ x: bx, y: by, vx: vx + pick(-10, 10), vy: vy + pick(-6, 4), life: pick(0.25, 0.45), max: 0.45, c })
        break
      case 'frost':
        bits.push({ x: bx, y: by, vx: pick(-4, 4), vy: pick(-4, 4), life: pick(0.35, 0.6), max: 0.6, c: C[7] })
        break
      case 'leaf':
        bits.push({ x: bx, y: by, vx: vx + pick(-12, 12), vy: vy + pick(-4, 10), life: pick(0.35, 0.6), max: 0.6, c: C[Math.floor(pick(3, 6))] })
        break
      case 'smoke':
        bits.push({ x: bx, y: by, vx: pick(-5, 5), vy: pick(-10, -2), life: pick(0.3, 0.55), max: 0.55, c: C[Math.floor(pick(1, 4))] })
        break
      case 'dust':
        bits.push({ x: bx, y: by, vx: vx + pick(-10, 10), vy: pick(0, 12), life: pick(0.2, 0.4), max: 0.4, c: C[Math.floor(pick(2, 5))] })
        break
      default:
        bits.push({ x: bx, y: by, vx: pick(-8, 8), vy: pick(-8, 8), life: pick(0.25, 0.5), max: 0.5, c })
    }
  }

  return {
    update(dt) {
      t += dt
      const [x, y, s] = at(t)
      const flying = t <= o.travel
      if (flying) {
        const prev = trail[trail.length - 1]
        trail.push({ x, y, t, s })
        if (prev && !o.calm && R() < dt * 90) shed(x, y, s, (x - prev.x) / Math.max(dt, 1e-3), (y - prev.y) / Math.max(dt, 1e-3))
      }
      while (trail.length && t - trail[0].t > o.streak) trail.shift()
      const gravity = o.style === 'drip' ? 120 : o.style === 'dust' ? 90 : o.style === 'leaf' ? 25 : 0
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.life -= dt
        if (b.life <= 0) {
          bits.splice(i, 1)
          continue
        }
        b.vy += gravity * dt
        if (o.style === 'leaf') b.vx += Math.sin((t + i) * 9) * 40 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
      }
    },
    draw(p, time) {
      // The ball is done and everything it left has faded: stop drawing.
      const end = o.travel + Math.max(o.streak, TAIL)
      if (time > end) return
      const r = o.radius

      // The streak: oldest and thinnest first, cooling from the element's colour to white at the ball.
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1]
        const b = trail[i]
        const age = Math.min(1, (t - b.t) / o.streak)
        const w = r * b.s * (1 - age * 0.75)
        const c = C[Math.max(2, Math.round(7 - age * 4))]
        p.glowLine(a.x, a.y, b.x, b.y, Math.max(1, w * 2.6), C[5], 0.32 * (1 - age))
        p.line(a.x, a.y, b.x, b.y, c, 1 - age * 0.7)
        if (w > 1.2) {
          // Thicken the hot end of the streak.
          p.line(a.x, a.y - w * 0.4, b.x, b.y - w * 0.4, c, 1 - age)
          p.line(a.x, a.y + w * 0.4, b.x, b.y + w * 0.4, c, 1 - age)
        }
      }

      // Zaps: short crackling forks off the streak.
      if (o.style === 'zap' && trail.length > 2 && time <= o.travel + 0.1) {
        const pick = (lo: number, hi: number): number => lo + R() * (hi - lo)
        for (let k = 0; k < 2; k++) {
          const a = trail[Math.floor(R() * trail.length)]
          let x = a.x
          let y = a.y
          for (let j = 0; j < 3; j++) {
            const nx = x + pick(-5, 5)
            const ny = y + pick(-5, 5)
            p.line(x, y, nx, ny, C[j === 0 ? 7 : 6], 0.9)
            p.light(nx, ny, C[5], 0.6)
            x = nx
            y = ny
          }
        }
      }

      for (const b of bits) {
        const k = b.life / b.max
        p.dot(b.x, b.y, b.c, Math.min(1, k * 1.6))
        p.light(b.x, b.y, b.c, 0.35 * k)
      }

      // The ball itself, until it lands, then a quick fade.
      const fade = time <= o.travel ? 1 : Math.max(0, 1 - (time - o.travel) / 0.15)
      if (fade > 0) {
        const [x, y, s] = at(time)
        const rr = r * s
        p.glow(x, y, rr * 3.6, C[5], 0.8 * fade)
        p.disc(x, y, rr + 1, C[2], fade)
        p.disc(x, y, rr, C[5], fade)
        p.disc(x - rr * 0.25, y - rr * 0.25, rr * 0.6, C[7], fade)
      }
    }
  }
}
