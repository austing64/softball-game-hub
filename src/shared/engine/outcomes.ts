import type { OutcomeKind } from '../types'

export interface OutcomeInfo {
  kind: OutcomeKind
  label: string
  /** Short notation drawn in the scorecard cell. */
  code: string
  /** Did the batter reach base safely? */
  reached: boolean
  /** Does this count as an official at-bat? (Walks and sac flies do not.) */
  isAtBat: boolean
  /** Does it count as a hit? */
  isHit: boolean
  /** Bases the batter takes on the hit itself: 1B=1 ... HR=4. 0 for outs. */
  bases: number
  /** Outs this records on the batter. */
  outsOnBatter: number
  /** True when the ball was put in play (so a fielder handles it). */
  inPlay: boolean
  /** Grouping for the at-bat panel buttons. */
  group: 'hit' | 'reach' | 'out'
}

export const OUTCOMES: Record<OutcomeKind, OutcomeInfo> = {
  single: {
    kind: 'single',
    label: 'Single',
    code: '1B',
    reached: true,
    isAtBat: true,
    isHit: true,
    bases: 1,
    outsOnBatter: 0,
    inPlay: true,
    group: 'hit'
  },
  double: {
    kind: 'double',
    label: 'Double',
    code: '2B',
    reached: true,
    isAtBat: true,
    isHit: true,
    bases: 2,
    outsOnBatter: 0,
    inPlay: true,
    group: 'hit'
  },
  triple: {
    kind: 'triple',
    label: 'Triple',
    code: '3B',
    reached: true,
    isAtBat: true,
    isHit: true,
    bases: 3,
    outsOnBatter: 0,
    inPlay: true,
    group: 'hit'
  },
  homerun: {
    kind: 'homerun',
    label: 'Home Run',
    code: 'HR',
    reached: true,
    isAtBat: true,
    isHit: true,
    bases: 4,
    outsOnBatter: 0,
    inPlay: true,
    group: 'hit'
  },
  walk: {
    kind: 'walk',
    label: 'Walk',
    code: 'BB',
    reached: true,
    isAtBat: false,
    isHit: false,
    bases: 1,
    outsOnBatter: 0,
    inPlay: false,
    group: 'reach'
  },
  error: {
    kind: 'error',
    label: 'Reached on Error',
    code: 'E',
    reached: true,
    isAtBat: true,
    isHit: false,
    bases: 1,
    outsOnBatter: 0,
    inPlay: true,
    group: 'reach'
  },
  fielders_choice: {
    kind: 'fielders_choice',
    label: "Fielder's Choice",
    code: 'FC',
    reached: true,
    isAtBat: true,
    isHit: false,
    bases: 1,
    outsOnBatter: 0,
    inPlay: true,
    group: 'reach'
  },
  strikeout: {
    kind: 'strikeout',
    label: 'Strikeout',
    code: 'K',
    reached: false,
    isAtBat: true,
    isHit: false,
    bases: 0,
    outsOnBatter: 1,
    inPlay: false,
    group: 'out'
  },
  groundout: {
    kind: 'groundout',
    label: 'Groundout',
    code: 'GO',
    reached: false,
    isAtBat: true,
    isHit: false,
    bases: 0,
    outsOnBatter: 1,
    inPlay: true,
    group: 'out'
  },
  flyout: {
    kind: 'flyout',
    label: 'Flyout',
    code: 'F',
    reached: false,
    isAtBat: true,
    isHit: false,
    bases: 0,
    outsOnBatter: 1,
    inPlay: true,
    group: 'out'
  },
  lineout: {
    kind: 'lineout',
    label: 'Lineout',
    code: 'L',
    reached: false,
    isAtBat: true,
    isHit: false,
    bases: 0,
    outsOnBatter: 1,
    inPlay: true,
    group: 'out'
  },
  popout: {
    kind: 'popout',
    label: 'Popout',
    code: 'P',
    reached: false,
    isAtBat: true,
    isHit: false,
    bases: 0,
    outsOnBatter: 1,
    inPlay: true,
    group: 'out'
  },
  sacfly: {
    kind: 'sacfly',
    label: 'Sacrifice Fly',
    code: 'SF',
    reached: false,
    isAtBat: false,
    isHit: false,
    bases: 0,
    outsOnBatter: 1,
    inPlay: true,
    group: 'out'
  }
}

export const OUTCOME_LIST = Object.values(OUTCOMES)

/**
 * Scorecard notation for a play, combining the outcome code with the fielders who
 * handled it: a groundout to short is "6-3", a fly to center is "F8", a single is "1B".
 */
export function notation(kind: OutcomeKind, fielders: string | null): string {
  const info = OUTCOMES[kind]
  if (!fielders) return info.code
  switch (kind) {
    case 'groundout':
    case 'fielders_choice':
      return fielders
    case 'flyout':
    case 'lineout':
    case 'popout':
      return `${info.code}${fielders}`
    case 'sacfly':
      return `SF${fielders}`
    case 'error':
      return `E${fielders}`
    default:
      return info.code
  }
}

/**
 * The primary fielder credited with the play, parsed back out of the notation.
 * "6-3" -> 6 (the shortstop started it); "F8" -> 8.
 */
export function primaryFielder(fielders: string | null): number | null {
  if (!fielders) return null
  const m = fielders.match(/\d/)
  return m ? Number(m[0]) : null
}

/**
 * The `fielders` string to store for a play handled by the fielder at `pos`.
 * An infielder throws to first ("6-3"); the first baseman takes it unassisted ("3U");
 * anyone who catches it themselves is just their own number ("8").
 *
 * Both the simulator and manual scoring go through here, so a hand-scored groundout to
 * short is stored exactly the same way a simulated one is.
 */
export function fieldersFor(kind: OutcomeKind, pos: number | null): string | null {
  if (pos === null) return null
  if (kind === 'groundout' || kind === 'fielders_choice') {
    return pos === 3 ? '3U' : `${pos}-3`
  }
  return String(pos)
}

/** Outcomes where a fielder actually retired someone. A single is fielded too, but nobody
 *  is credited with a putout for it. */
const FIELDED_OUTS: OutcomeKind[] = [
  'groundout',
  'flyout',
  'lineout',
  'popout',
  'sacfly',
  'fielders_choice'
]

export interface PlayCredit {
  /** The fielder who recorded the out. */
  putout: number | null
  /** Fielders who touched the ball on the way there. */
  assists: number[]
  error: number | null
}

/**
 * Read a scorecard notation back into who did what — the inverse of `notation` above.
 *   "6-3"   -> the shortstop threw to first: assist 6, putout 3
 *   "5-4-3" -> around the horn: assists 5 and 4, putout 3
 *   "3U"    -> the first baseman took it unassisted: putout 3
 *   "8"     -> caught by the center fielder: putout 8
 * On an error the fielder who booted it is charged and nobody is retired. On a hit a fielder
 * handled the ball, but there is no putout to give out.
 */
export function creditPlay(kind: OutcomeKind, fielders: string | null): PlayCredit {
  const none: PlayCredit = { putout: null, assists: [], error: null }
  if (!fielders) return none

  const digits = fielders.match(/\d/g)?.map(Number) ?? []
  if (digits.length === 0) return none

  if (kind === 'error') return { putout: null, assists: [], error: digits[0] }
  if (!FIELDED_OUTS.includes(kind)) return none

  // The last fielder in the chain records the out; everyone before them gets an assist.
  return { putout: digits[digits.length - 1], assists: digits.slice(0, -1), error: null }
}
