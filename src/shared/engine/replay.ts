import type { AtBatFull, GameState, Runner } from '../types'
import { emptyBases } from './advance'
import { initialState, type GameRules } from './state'

/**
 * Rebuild the live state of a game from its persisted at-bats.
 *
 * The at-bat ledger records where every runner ended up, so we replay the stored runner
 * events verbatim rather than re-deriving advancement — a game reopened from disk lands
 * in exactly the state it was left in, including any manual diamond overrides the user made.
 */
export function replayState(
  atBats: AtBatFull[],
  rules: GameRules,
  orderSlotOf: (playerId: number) => number
): GameState {
  const s = initialState()
  const ordered = [...atBats].sort((a, b) => a.seq - b.seq)

  for (const ab of ordered) {
    if (s.isOver) break

    const side = ab.half === 'top' ? 'away' : 'home'

    s.inning = ab.inning
    s.half = ab.half
    s.outs = ab.outs_before + ab.outs_recorded
    if (side === 'away') s.awayScore += ab.runs_scored
    else s.homeScore += ab.runs_scored
    s.lineupIdx[side] = ab.order_slot % 9 // next batter after this one

    // Anyone who ended the play standing on a base is still there.
    const bases = emptyBases()
    for (const ev of ab.runners) {
      if (ev.out_on_play || ev.scored) continue
      if (ev.to_base >= 1 && ev.to_base <= 3) {
        const runner: Runner = { player_id: ev.runner_id, order_slot: orderSlotOf(ev.runner_id) }
        bases[ev.to_base - 1] = runner
      }
    }
    s.bases = bases
    s.balls = 0
    s.strikes = 0

    // Walk-off: the home team went ahead in the bottom of the final inning or later.
    if (s.half === 'bottom' && s.inning >= rules.innings && s.homeScore > s.awayScore && ab.runs_scored > 0) {
      s.isOver = true
      break
    }

    if (s.outs >= 3) {
      s.outs = 0
      s.bases = emptyBases()
      if (s.half === 'top') {
        if (s.inning >= rules.innings && s.homeScore > s.awayScore) {
          s.isOver = true
          break
        }
        s.half = 'bottom'
      } else {
        if (s.inning >= rules.innings) {
          if (s.homeScore !== s.awayScore || !rules.extraInnings) {
            s.isOver = true
            break
          }
        }
        s.inning++
        s.half = 'top'
      }
    }
  }

  return s
}
