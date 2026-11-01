import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { clearFrame, composite, createFrame, createFx, type Frame, type FxInstance, type FxModule } from 'pixelfx'
import type { FxSpec } from './elementFx'
import { loadFx, loadedFx, preloadAllFx } from './pixelFx'

/**
 * Transparent pixel-art canvases running pixelfx effects. A canvas holds one pixel per
 * `pixel × scale` screen pixels and is scaled up with nearest-neighbour, so effects keep their hard
 * pixel edges; an effect drawn bigger goes on a coarser canvas of its own, stacked over the rest.
 * The autoplay view keeps two layers: one over the field, one over the whole window.
 */

interface Live {
  fx: FxInstance
  /** Effect seconds per real second. */
  rate: number
  /** Effect time at which a loop is told to fade out. */
  stopAt: number
}

interface Surface {
  scale: number
  canvas: HTMLCanvasElement
  frame: Frame | null
  image: ImageData | null
  live: Live[]
  /** Something was drawn last frame, so the canvas needs clearing once it empties. */
  dirty: boolean
}

export interface FxHandle {
  /** Start effects; `rate` speeds them up with the broadcast. */
  play: (specs: FxSpec[], rate?: number) => void
  clear: () => void
}

const LOOP_DEFAULT_HOLD = 2

const FxLayer = forwardRef<FxHandle, { className?: string; pixel?: number }>(function FxLayer(
  { className = '', pixel = 2 },
  ref
) {
  const host = useRef<HTMLDivElement>(null)
  const surfaces = useRef<Map<string, Surface>>(new Map())
  const timers = useRef<Set<number>>(new Set())
  const raf = useRef(0)
  const last = useRef(0)

  const fit = (s: Surface): void => {
    const el = host.current
    if (!el) return
    const w = Math.max(1, Math.ceil(el.clientWidth / (pixel * s.scale)))
    const h = Math.max(1, Math.ceil(el.clientHeight / (pixel * s.scale)))
    if (s.frame?.w === w && s.frame.h === h) return
    s.canvas.width = w
    s.canvas.height = h
    s.frame = createFrame(w, h)
    s.image = s.canvas.getContext('2d')?.createImageData(w, h) ?? null
  }

  const surface = (scale: number, over = false): Surface => {
    const key = over ? `${scale}:over` : String(scale)
    let s = surfaces.current.get(key)
    if (!s) {
      const canvas = document.createElement('canvas')
      canvas.className = 'absolute inset-0 h-full w-full'
      canvas.style.imageRendering = 'pixelated'
      // Bigger effects stack over smaller ones, and text over everything.
      canvas.style.zIndex = String(over ? 1000 : Math.round(scale * 10))
      host.current?.appendChild(canvas)
      s = { scale, canvas, frame: null, image: null, live: [], dirty: false }
      surfaces.current.set(key, s)
      fit(s)
    }
    return s
  }

  useEffect(() => {
    preloadAllFx()
    const el = host.current
    if (!el) return
    surface(1)
    const ro = new ResizeObserver(() => surfaces.current.forEach(fit))
    ro.observe(el)
    return () => ro.disconnect()
  }, [pixel])

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      raf.current = 0
      timers.current.forEach((t) => window.clearTimeout(t))
      timers.current.clear()
      surfaces.current.forEach((s) => s.canvas.remove())
      surfaces.current.clear()
    },
    []
  )

  const tick = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - last.current) / 1000))
    last.current = now
    let busy = false
    surfaces.current.forEach((s) => {
      const f = s.frame
      const img = s.image
      const ctx = s.canvas.getContext('2d')
      if (!f || !img || !ctx || (!s.live.length && !s.dirty)) return
      const had = s.live.length > 0
      clearFrame(f)
      for (const l of s.live) {
        l.fx.update(dt * l.rate)
        if (l.fx.t >= l.stopAt) l.fx.stop()
        l.fx.draw(f)
      }
      s.live = s.live.filter((l) => !l.fx.done())
      composite(f, img.data, null)
      ctx.putImageData(img, 0, 0)
      // One more pass after the last effect ends, to wipe its final frame.
      s.dirty = had
      busy ||= had
    })
    raf.current = busy ? requestAnimationFrame(tick) : 0
  }

  const start = (mod: FxModule, spec: FxSpec, rate: number): void => {
    const s = surface(spec.scale ?? 1, spec.over)
    const f = s.frame
    if (!f) return
    const seed = Math.floor(Math.random() * 1e6)
    const base: Record<string, unknown> = { ...spec.opts, seed, flip: !!spec.flip }
    if (spec.palette) base.palette = spec.palette
    if (spec.light) base.light = spec.light
    const hold = mod.meta.loop ? (spec.hold ?? LOOP_DEFAULT_HOLD) : (spec.life ?? Infinity)
    const spots: Array<[number, number]> = []
    if (spec.tile) {
      // Weather boxes are a fixed size: lay copies edge to edge until the layer is covered.
      const [bw, bh] = mod.meta.size
      const [ox, oy] = mod.meta.origin
      for (let y = 0; y < f.h; y += bh) for (let x = 0; x < f.w; x += bw) spots.push([x + ox, y + oy])
    } else {
      spots.push([(spec.at[0] / 100) * f.w, (spec.at[1] / 100) * f.h])
    }
    for (const [sx, sy] of spots) {
      const x = Math.round(sx)
      const y = Math.round(sy)
      const opts = spec.path
        ? { ...base, path: spec.path.map(([px, py]) => [(px / 100) * f.w - x, (py / 100) * f.h - y]) }
        : base
      s.live.push({ fx: createFx(mod, { ...opts, x, y }), rate, stopAt: hold })
    }
    s.dirty = true
    if (!raf.current) {
      last.current = performance.now()
      raf.current = requestAnimationFrame(tick)
    }
  }

  useImperativeHandle(
    ref,
    () => ({
      play(specs, rate = 1) {
        for (const spec of specs) {
          const go = (): void => {
            const mod = loadedFx(spec.id)
            if (mod) start(mod, spec, rate)
            else void loadFx(spec.id).then((m) => start(m, spec, rate)).catch(() => undefined)
          }
          if (spec.delay) {
            const t = window.setTimeout(() => {
              timers.current.delete(t)
              go()
            }, (spec.delay * 1000) / rate)
            timers.current.add(t)
          } else go()
        }
      },
      clear() {
        timers.current.forEach((t) => window.clearTimeout(t))
        timers.current.clear()
        surfaces.current.forEach((s) => s.live.forEach((l) => l.fx.stop()))
      }
    }),
    []
  )

  return <div ref={host} aria-hidden className={`pointer-events-none overflow-hidden ${className}`} />
})

export default FxLayer
