/**
 * Field geometry shared by the scoring diamond and the autoplay broadcast. Coordinates are
 * percentages of a square field, home plate at the bottom.
 */

export type Point = [number, number]

/** Index 0 is home, then first, second, third. */
export const BASE_SPOTS: Point[] = [
  [50, 86], // home
  [72, 64], // first
  [50, 42], // second
  [28, 64] // third
]

/** Where each fielder stands, by position number. */
export const FIELDER_SPOTS: Record<number, Point> = {
  1: [50, 63],
  2: [50, 96],
  3: [82, 53],
  4: [63, 40],
  5: [18, 53],
  6: [37, 40],
  7: [17, 20],
  8: [50, 10],
  9: [83, 20]
}

/** A base by number, where 4 (and 0) mean home. */
export function baseSpot(base: number): Point {
  return BASE_SPOTS[((base % 4) + 4) % 4]
}

/** The bases a runner touches going from one base to another, both ends included. */
export function basePath(from: number, to: number): Point[] {
  const path: Point[] = [baseSpot(from)]
  for (let b = from + 1; b <= to; b++) path.push(baseSpot(b))
  return path
}

export function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
