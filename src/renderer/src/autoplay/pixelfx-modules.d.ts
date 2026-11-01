// Types for the parts of pixelfx (https://github.com/patch-gg/pixelfx, MIT) the autoplay view uses.
// The library ships plain ES modules without declarations.

declare module 'pixelfx' {
  /** w x h pixels; `color` holds opaque pixels and `light` additive glow, both 0xAABBGGRR. */
  export interface Frame {
    w: number
    h: number
    ox: number
    oy: number
    color: Uint32Array
    light: Uint32Array
  }
  export interface FxMeta {
    name: string
    size: [number, number]
    /** Where (x, y) lands inside the effect's box: the feet for ground effects. */
    origin: [number, number]
    duration: number
    loop: boolean
    options?: Record<string, unknown>
  }
  export interface FxModule {
    meta: FxMeta
  }
  export interface FxInstance {
    meta: FxMeta
    readonly t: number
    update(dt: number): void
    draw(frame: Frame, layer?: 'back' | 'front'): void
    /** Loops fade out, one-shots cut short. */
    stop(): void
    done(): boolean
  }
  export function createFrame(w: number, h: number, ox?: number, oy?: number): Frame
  export function clearFrame(f: Frame): Frame
  export function createFx(mod: FxModule, o?: Record<string, unknown>): FxInstance
  export function composite(
    f: Frame,
    out: Uint8ClampedArray,
    bg?: number | Uint32Array | null,
    lightK?: number
  ): Uint8ClampedArray
  export const PAL: Record<string, string[]>
}

declare module 'pixelfx/fx/*' {
  export const meta: import('pixelfx').FxMeta
}
