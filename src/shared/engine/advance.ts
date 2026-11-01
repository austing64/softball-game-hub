import type { OutcomeKind, Runner, RunnerEvent } from '../types'
import { OUTCOMES } from './outcomes'

export type Bases = [Runner | null, Runner | null, Runner | null]

export interface AdvanceInput {
  bases: Bases
  batter: Runner
  outcome: OutcomeKind
  outs: number
  /**
   * Extra bases taken beyond the default, for the runner starting on each base
   * (index 0 = first, 1 = second, 2 = third). This is what the user is choosing when
   * they tap the diamond to send a runner home, and what the simulator rolls for
   * using the runner's Speed against the fielder's Arm.
   */
  extra?: [number, number, number]
  /**
   * Runners put out on the bases during the play — thrown out stretching, doubled off — for
   * the runner starting on each base. Set by tapping a runner on the scoring diamond.
   */
  thrownOut?: [boolean, boolean, boolean]
}

export interface AdvanceResult {
  bases: Bases
  events: RunnerEvent[]
  runs: number
  rbi: number
  outsRecorded: number
}

const HOME = 4

export function emptyBases(): Bases {
  return [null, null, null]
}

/**
 * Apply a plate-appearance outcome to the bases, returning the new base state plus the
 * runner movements to persist. This is the single source of truth for advancement:
 * the scorecard calls it when you pick an outcome, and the simulator calls it with
 * `extra` filled in by a Speed-vs-Arm roll. Nothing else moves runners.
 */
export function advance(input: AdvanceInput): AdvanceResult {
  const { bases, batter, outcome, outs } = input
  const extra = input.extra ?? [0, 0, 0]
  const thrownOut = input.thrownOut ?? [false, false, false]
  const info = OUTCOMES[outcome]
  const forced = forcedChain(bases)

  const next: Bases = emptyBases()
  const events: RunnerEvent[] = []
  let runs = 0
  let outsRecorded = 0

  const place = (runner: Runner, from: number, dest: number): void => {
    const to = from > 0 && thrownOut[from - 1] ? 0 : dest
    if (to >= HOME) {
      runs++
      events.push({ runner_id: runner.player_id, from_base: from, to_base: HOME, scored: true, out_on_play: false })
      return
    }
    if (to <= 0) {
      outsRecorded++
      events.push({ runner_id: runner.player_id, from_base: from, to_base: -1, scored: false, out_on_play: true })
      return
    }
    // Bases can't stack: if the target is taken, the trailing runner holds short of it.
    let target = to
    while (target >= 1 && next[target - 1] !== null) target--
    if (target < 1) {
      // Nowhere to go — should not happen with legal advancement, but never lose a runner.
      target = from
    }
    next[target - 1] = runner
    events.push({ runner_id: runner.player_id, from_base: from, to_base: target, scored: false, out_on_play: false })
  }

  const runnerAt = (i: number): Runner | null => bases[i]

  switch (outcome) {
    case 'walk': {
      // Only forced runners move, and only one base.
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (!r) continue
        if (forced[i]) place(r, i + 1, i + 2)
        else place(r, i + 1, i + 1)
      }
      place(batter, 0, 1)
      break
    }

    case 'homerun': {
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (r) place(r, i + 1, HOME)
      }
      place(batter, 0, HOME)
      break
    }

    case 'triple': {
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (r) place(r, i + 1, HOME)
      }
      place(batter, 0, 3)
      break
    }

    case 'single':
    case 'double': {
      const n = info.bases
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (r) place(r, i + 1, i + 1 + n + extra[i])
      }
      place(batter, 0, n)
      break
    }

    case 'error': {
      // Batter reaches on the misplay; runners advance a base (plus anything extra).
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (r) place(r, i + 1, i + 2 + extra[i])
      }
      place(batter, 0, 1)
      break
    }

    case 'fielders_choice': {
      // The defense takes the lead forced runner instead of the batter.
      const leadForced = [2, 1, 0].find((i) => forced[i] && bases[i])
      if (leadForced === undefined) {
        // No one to force out — score it as a groundout on the batter.
        for (let i = 2; i >= 0; i--) {
          const r = runnerAt(i)
          if (r) place(r, i + 1, i + 1 + extra[i])
        }
        place(batter, 0, 0)
        break
      }
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (!r) continue
        if (i === leadForced) place(r, i + 1, 0)
        else if (forced[i]) place(r, i + 1, i + 2)
        else place(r, i + 1, i + 1 + extra[i])
      }
      place(batter, 0, 1)
      break
    }

    case 'sacfly': {
      // The runner on third tags and scores; everyone else holds unless sent.
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (!r) continue
        if (i === 2) place(r, 3, HOME)
        else place(r, i + 1, i + 1 + extra[i])
      }
      place(batter, 0, 0)
      break
    }

    case 'groundout': {
      // Forced runners break on contact, so with the throw going to first they take the next
      // base — unless they were cut down for a double play. Anyone not forced holds unless sent.
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (!r) continue
        if (forced[i]) place(r, i + 1, i + 2 + extra[i])
        else place(r, i + 1, i + 1 + extra[i])
      }
      place(batter, 0, 0)
      break
    }

    default: {
      // Strikeout and the balls caught in the air: the batter is retired, runners hold unless
      // sent (tagging up on a fly ball).
      for (let i = 2; i >= 0; i--) {
        const r = runnerAt(i)
        if (r) place(r, i + 1, i + 1 + extra[i])
      }
      place(batter, 0, 0)
      break
    }
  }

  // A run can't score when the third out is the batter-runner or a force out. (A runner
  // tagged out later in the play — a timing play — doesn't erase a run that already crossed.)
  if (outs + outsRecorded >= 3 && outcome !== 'homerun') {
    const forceOrBatterOut = events.some(
      (e) => e.out_on_play && (e.from_base === 0 || (outcome !== 'walk' && info.reached && forced[e.from_base - 1]))
    )
    if (forceOrBatterOut) {
      runs = 0
      for (const e of events) {
        if (e.scored) {
          e.scored = false
          e.to_base = e.from_base
        }
      }
    }
  }

  // No RBI on an error, or when the batter grounds into a double play.
  const groundedIntoDoublePlay = outcome === 'groundout' && outsRecorded >= 2
  const rbi = outcome === 'error' || groundedIntoDoublePlay ? 0 : runs

  return { bases: next, events, runs, rbi, outsRecorded }
}

/**
 * Which runners are forced to advance when the batter takes first: a runner is forced
 * only if every base behind them is occupied.
 */
function forcedChain(bases: Bases): [boolean, boolean, boolean] {
  const first = bases[0] !== null
  const second = bases[1] !== null
  const third = bases[2] !== null
  return [first, first && second, first && second && third]
}
