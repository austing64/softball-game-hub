import { AnimatePresence, motion } from 'motion/react'
import type { BoxScore, GameState, GameWithTeams } from '@shared/types'
import { ELEMENT_INFO } from '@shared/engine/pokemon'
import TeamLogo, { gameTeam } from '@/components/TeamLogo'

export interface LiveTally {
  h: number
  e: number
}

function Dots({ label, n, of, color }: { label: string; n: number; of: number; color: string }): JSX.Element {
  return (
    <div className="flex items-center gap-1">
      <span className="w-3 text-[10px] font-bold text-chalk/50">{label}</span>
      {Array.from({ length: of }, (_, i) => (
        <motion.span
          key={i}
          className="h-2.5 w-2.5 rounded-full border border-chalk/30"
          animate={{ backgroundColor: i < n ? color : 'rgba(0,0,0,0)', scale: i < n ? [1.6, 1] : 1 }}
          transition={{ duration: 0.25 }}
        />
      ))}
    </div>
  )
}

function Score({ value }: { value: number }): JSX.Element {
  return (
    <span className="relative inline-flex h-10 w-12 items-center justify-center overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="font-score text-4xl font-bold tabular-nums"
          initial={{ y: 30, scale: 1.8, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          exit={{ y: -30, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 18 }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

/**
 * The bar across the top of the broadcast: both teams with their Pokémon, the score, the
 * inning, the count and outs, and a line score kept live as runs come in.
 *
 * On a phone the same pieces are rearranged rather than shrunk: the two clubs face each other
 * across the inning and the count, the line score runs underneath, and the bar stays pinned to
 * the top of the screen, right on top of the field, as the game plays out.
 */
export default function BroadcastScoreboard({
  game,
  state,
  box,
  tally,
  onTeam
}: {
  game: GameWithTeams
  state: GameState
  box: BoxScore | undefined
  /** Hits and errors since the box score was last fetched. */
  tally: { away: LiveTally; home: LiveTally }
  onTeam: (side: 'away' | 'home') => void
}): JSX.Element {
  const sides = ['away', 'home'] as const
  const offense = state.half === 'top' ? 'away' : 'home'
  const innings = Math.max(7, box?.line.away.length ?? 0, state.inning)
  const score = { away: state.awayScore, home: state.homeScore }

  const lineFor = (side: 'away' | 'home'): (number | null)[] => {
    const line = Array.from({ length: innings }, (_, i) => box?.line[side][i] ?? null)
    if (box && !state.isOver && side === offense) {
      const extra = score[side] - box.totals[side].r
      const i = state.inning - 1
      line[i] = (line[i] ?? 0) + Math.max(0, extra)
    }
    return line
  }

  const inning = state.isOver ? (
    <span className="text-star">FINAL</span>
  ) : (
    <>
      <span className="text-star">{state.half === 'top' ? '▲' : '▼'}</span>
      <span>{state.inning}</span>
    </>
  )

  const count = (
    <>
      <Dots label="B" n={state.balls} of={3} color="#4ade80" />
      <Dots label="S" n={state.strikes} of={2} color="#facc15" />
      <Dots label="O" n={state.outs} of={2} color="#ef4444" />
    </>
  )

  const lineScore = (
    <table className="font-score text-[11px] tabular-nums">
      <thead>
        <tr className="text-chalk/40">
          <th className="pr-2 text-left font-normal" />
          {Array.from({ length: innings }, (_, i) => (
            <th key={i} className={`w-5 text-center font-normal ${i === state.inning - 1 ? 'text-star' : ''}`}>
              {i + 1}
            </th>
          ))}
          <th className="w-6 text-center">R</th>
          <th className="w-6 text-center">H</th>
          <th className="w-6 text-center">E</th>
        </tr>
      </thead>
      <tbody>
        {sides.map((side) => (
          <tr key={side}>
            <td className="pr-2">
              <TeamLogo team={gameTeam(game, side)} size={14} ring={false} />
            </td>
            {lineFor(side).map((v, i) => (
              <td key={i} className="text-center text-chalk/80">
                {v ?? ''}
              </td>
            ))}
            <td className="text-center font-bold">{score[side]}</td>
            <td className="text-center">{(box?.totals[side].h ?? 0) + tally[side].h}</td>
            <td className="text-center">{(box?.totals[side].e ?? 0) + tally[side].e}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  /** A club in the phone layout: crest and score side by side, the name underneath. */
  const phoneTeam = (side: 'away' | 'home'): JSX.Element => {
    const team = gameTeam(game, side)
    const info = ELEMENT_INFO[team.element ?? 'normal']
    const batting = side === offense && !state.isOver
    const mirrored = side === 'home'
    const atBat = batting ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-star" title="At bat" /> : null
    return (
      <button
        type="button"
        onClick={() => onTeam(side)}
        title="View roster"
        className={`flex min-w-0 flex-col gap-0.5 rounded-lg px-1 py-1 transition active:bg-field-700/50 ${
          mirrored ? 'items-end text-right' : 'items-start text-left'
        }`}
      >
        <span className={`flex items-center gap-1 ${mirrored ? 'flex-row-reverse' : ''}`}>
          <TeamLogo team={team} size={56} animated />
          <Score value={score[side]} />
        </span>
        <span className="w-full truncate text-base font-bold leading-tight">{team.name}</span>
        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest" style={{ color: info.color }}>
          {!mirrored && atBat}
          {info.label}
          {mirrored && atBat}
        </span>
      </button>
    )
  }

  return (
    <div className="sticky top-0 z-30 overflow-hidden rounded-xl border border-field-600 bg-gradient-to-b from-field-800 to-field-950 shadow-lg shadow-black/60 md:static md:shadow-black/25">
      {/* ---- Phone: the clubs face off across the inning and the count ---- */}
      <div className="md:hidden">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 px-1.5 pt-1.5">
          {phoneTeam('away')}
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-1 font-score text-base font-bold">{inning}</div>
            <div className="flex flex-col gap-0.5">{count}</div>
          </div>
          {phoneTeam('home')}
        </div>
        <div className="mt-1 overflow-x-auto border-t border-field-700 bg-field-950/60 px-3 py-1">
          <div className="mx-auto w-fit">{lineScore}</div>
        </div>
      </div>

      {/* ---- Desktop: a club at each end, the count and line score beneath ---- */}
      <div className="hidden md:block">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
          {sides.map((side, idx) => {
            const team = gameTeam(game, side)
            const info = ELEMENT_INFO[team.element ?? 'normal']
            const batting = side === offense && !state.isOver
            return (
              <button
                key={side}
                type="button"
                onClick={() => onTeam(side)}
                className={`flex min-w-0 items-center gap-3 rounded-lg px-2 py-1 transition hover:bg-field-700/50 ${
                  idx === 1 ? 'flex-row-reverse text-right' : ''
                }`}
                title="View roster"
              >
                <TeamLogo team={team} size={56} animated />
                <div className="min-w-0">
                  <div className="truncate text-base font-bold md:text-lg">{team.name}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: info.color }}>
                    {info.label} {batting && <span className="text-chalk/60">· at bat</span>}
                  </div>
                </div>
                <Score value={score[side]} />
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-field-700 bg-field-950/60 px-4 py-1.5">
          <div className="flex items-center gap-2 font-score text-sm font-bold">{inning}</div>
          <div className="flex items-center gap-3">{count}</div>
          {lineScore}
        </div>
      </div>
    </div>
  )
}
