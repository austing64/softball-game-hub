import type { AtBatFull, Half, OutcomeKind, Pitch } from '../types'
import { OUTCOMES, notation } from './outcomes'

/**
 * Lay a team's at-bats out the way a paper scorebook does: one row per batting-order slot, one
 * column per inning, and in each box the story of that trip to the plate — the count, how the
 * ball was put in play, and every base the batter took afterwards, right up to crossing the
 * plate or being put out.
 *
 * On paper a runner's later progress is drawn in the box of the at-bat that put them on base,
 * labelled with the order number of the hitter who moved them along. That is exactly what this
 * builds, from the same runner events the game state is replayed from.
 */

/** One leg of a runner's trip: from base to base (0 = home plate, 4 = scored). */
export interface Segment {
  from: number
  to: number
  /** Batting-order slot of the hitter whose plate appearance moved them, or null for their own. */
  by: number | null
}

export interface ScoreCell {
  atBatId: number
  inning: number
  outcome: OutcomeKind
  /** Scorebook notation for how the plate appearance ended: "6-3", "F8", "K", "2B". */
  notation: string
  pitches: Pitch[]
  balls: number
  strikes: number
  rbi: number
  segments: Segment[]
  /** Farthest base reached, 0-4. */
  reached: number
  scored: boolean
  /** Which out of the inning this batter (or later, this runner) was. */
  outNo: number | null
  /** Where the out happened: 0 at the plate, 1-3 leaving that base on someone else's play. */
  outFrom: number | null
  /** Still standing on base when the side was retired. */
  stranded: boolean
  /** The plate appearance that made the third out — closes the half with a slash. */
  endsHalf: boolean
}

export interface ScoreColumn {
  inning: number
  /** 0 normally; 1+ when the lineup batted around and a slot came up again that inning. */
  sub: number
}

export interface InningTotals {
  inning: number
  /** Columns this inning spans. */
  span: number
  played: boolean
  r: number
  h: number
  e: number
  lob: number
}

export interface SlotTotals {
  ab: number
  r: number
  h: number
  rbi: number
  bb: number
  k: number
}

export interface Scorecard {
  columns: ScoreColumn[]
  /** rows[slot - 1][columnIndex] */
  rows: (ScoreCell | null)[][]
  slotTotals: SlotTotals[]
  innings: InningTotals[]
  totals: { r: number; h: number; e: number; lob: number }
  /** The box the next plate appearance will be written in, while this team is batting. */
  live: { slot: number; column: number } | null
}

export interface LiveBatter {
  inning: number
  slot: number
}

export function buildScorecard(
  allAtBats: AtBatFull[],
  half: Half,
  regulationInnings: number,
  liveBatter: LiveBatter | null = null
): Scorecard {
  const atBats = allAtBats.filter((ab) => ab.half === half).sort((a, b) => a.seq - b.seq)

  const lastInning = Math.max(
    regulationInnings,
    liveBatter?.inning ?? 0,
    ...atBats.map((ab) => ab.inning)
  )

  // How many columns each inning needs: as many as the most times any one slot came up.
  const turnsByInning = new Map<number, Map<number, number>>()
  for (const ab of atBats) {
    const turns = turnsByInning.get(ab.inning) ?? new Map<number, number>()
    turns.set(ab.order_slot, (turns.get(ab.order_slot) ?? 0) + 1)
    turnsByInning.set(ab.inning, turns)
  }
  const spanOf = (inning: number): number => {
    const turns = turnsByInning.get(inning)
    let span = Math.max(1, ...(turns ? [...turns.values()] : [1]))
    if (liveBatter && liveBatter.inning === inning) {
      span = Math.max(span, (turns?.get(liveBatter.slot) ?? 0) + 1)
    }
    return span
  }

  const columns: ScoreColumn[] = []
  const firstColumn = new Map<number, number>()
  for (let inning = 1; inning <= lastInning; inning++) {
    firstColumn.set(inning, columns.length)
    for (let sub = 0; sub < spanOf(inning); sub++) columns.push({ inning, sub })
  }

  const rows: (ScoreCell | null)[][] = Array.from({ length: 9 }, () => Array(columns.length).fill(null))
  const innings: InningTotals[] = []

  for (let inning = 1; inning <= lastInning; inning++) {
    const plays = atBats.filter((ab) => ab.inning === inning)
    const turns = new Map<number, number>()
    // The box each runner currently on base is being drawn in.
    const onBase = new Map<number, ScoreCell>()
    const totals: InningTotals = {
      inning,
      span: spanOf(inning),
      played: plays.length > 0,
      r: 0,
      h: 0,
      e: 0,
      lob: 0
    }

    let sideRetired = false
    for (const ab of plays) {
      const sub = turns.get(ab.order_slot) ?? 0
      turns.set(ab.order_slot, sub + 1)

      const cell: ScoreCell = {
        atBatId: ab.id,
        inning,
        outcome: ab.outcome,
        notation: notation(ab.outcome, ab.fielders),
        pitches: ab.pitches,
        balls: ab.balls,
        strikes: ab.strikes,
        rbi: ab.rbi,
        segments: [],
        reached: 0,
        scored: false,
        outNo: null,
        outFrom: null,
        stranded: false,
        endsHalf: false
      }
      rows[ab.order_slot - 1][firstColumn.get(inning)! + sub] = cell

      let outs = ab.outs_before
      for (const ev of ab.runners) {
        const target = ev.from_base === 0 ? cell : onBase.get(ev.runner_id)
        if (!target) continue
        const by = ev.from_base === 0 ? null : ab.order_slot

        if (ev.out_on_play) {
          outs++
          target.outNo = outs
          target.outFrom = ev.from_base
          onBase.delete(ev.runner_id)
        } else if (ev.scored) {
          target.segments.push({ from: ev.from_base, to: 4, by })
          target.reached = 4
          target.scored = true
          onBase.delete(ev.runner_id)
        } else {
          if (ev.to_base !== ev.from_base) {
            target.segments.push({ from: ev.from_base, to: ev.to_base, by })
            target.reached = Math.max(target.reached, ev.to_base)
          }
          if (ev.from_base === 0) onBase.set(ev.runner_id, cell)
        }
      }

      totals.r += ab.runs_scored
      if (OUTCOMES[ab.outcome].isHit) totals.h++
      if (ab.outcome === 'error') totals.e++

      if (ab.outs_before + ab.outs_recorded >= 3) {
        cell.endsHalf = true
        sideRetired = true
      }
    }

    if (sideRetired) {
      for (const stranded of onBase.values()) stranded.stranded = true
      totals.lob = onBase.size
    }
    innings.push(totals)
  }

  const slotTotals: SlotTotals[] = rows.map((cells) => {
    const t: SlotTotals = { ab: 0, r: 0, h: 0, rbi: 0, bb: 0, k: 0 }
    for (const c of cells) {
      if (!c) continue
      const info = OUTCOMES[c.outcome]
      if (info.isAtBat) t.ab++
      if (info.isHit) t.h++
      if (c.scored) t.r++
      if (c.outcome === 'walk') t.bb++
      if (c.outcome === 'strikeout') t.k++
      t.rbi += c.rbi
    }
    return t
  })

  let live: Scorecard['live'] = null
  if (liveBatter) {
    const sub = turnsByInning.get(liveBatter.inning)?.get(liveBatter.slot) ?? 0
    live = { slot: liveBatter.slot, column: firstColumn.get(liveBatter.inning)! + sub }
  }

  return {
    columns,
    rows,
    slotTotals,
    innings,
    totals: {
      r: innings.reduce((n, i) => n + i.r, 0),
      h: innings.reduce((n, i) => n + i.h, 0),
      e: innings.reduce((n, i) => n + i.e, 0),
      lob: innings.reduce((n, i) => n + i.lob, 0)
    },
    live
  }
}
