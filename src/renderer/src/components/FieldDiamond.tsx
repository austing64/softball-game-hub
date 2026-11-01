import type { GameState, LineupSlot } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { BASE_SPOTS, FIELDER_SPOTS } from '@shared/engine/field'
import Sprite from './Sprite'

/**
 * What the scorer has called for the runner starting on a base, before the play is recorded.
 * 'auto' lets the engine's default advancement stand; '+1' / '+2' send them extra bases;
 * 'out' has them put out on the bases.
 */
export type RunnerCall = 'auto' | '+1' | '+2' | 'out'

export const NO_CALLS: [RunnerCall, RunnerCall, RunnerCall] = ['auto', 'auto', 'auto']

const NEXT_CALL: Record<RunnerCall, RunnerCall> = { auto: '+1', '+1': '+2', '+2': 'out', out: 'auto' }

/** The calls as the engine wants them: extra bases and thrown-out flags, by starting base. */
export function callsToAdvance(calls: [RunnerCall, RunnerCall, RunnerCall]): {
  extra: [number, number, number]
  thrownOut: [boolean, boolean, boolean]
} {
  return {
    extra: calls.map((c) => (c === '+1' ? 1 : c === '+2' ? 2 : 0)) as [number, number, number],
    thrownOut: calls.map((c) => c === 'out') as [boolean, boolean, boolean]
  }
}

// Field coordinates as percentages of the square, home plate at the bottom.
const BASES = BASE_SPOTS
const FIELDERS = FIELDER_SPOTS

const CALL_STYLE: Record<RunnerCall, string> = {
  auto: 'bg-field-900/80 text-chalk/60',
  '+1': 'bg-sky-600 text-white',
  '+2': 'bg-sky-500 text-white',
  out: 'bg-clay text-white'
}

const CALL_LABEL: Record<RunnerCall, string> = { auto: 'auto', '+1': '+1 base', '+2': '+2 bases', out: 'OUT' }

/**
 * The live field, for scoring with taps. The fielding team stands at their positions — tap one
 * to say who handled the ball. Runners stand on their bases — tap one to send them an extra base,
 * or two, or to mark them thrown out. Every call clears itself once the play is recorded.
 */
export default function FieldDiamond({
  state,
  batter,
  battingLineup,
  fieldingLineup,
  fielder,
  onFielder,
  calls,
  onCalls,
  disabled
}: {
  state: GameState
  batter: LineupSlot | undefined
  battingLineup: LineupSlot[]
  fieldingLineup: LineupSlot[]
  fielder: number | null
  onFielder: (pos: number | null) => void
  calls: [RunnerCall, RunnerCall, RunnerCall]
  onCalls: (calls: [RunnerCall, RunnerCall, RunnerCall]) => void
  disabled?: boolean
}): JSX.Element {
  const runnerSlot = (playerId: number): LineupSlot | undefined =>
    battingLineup.find((s) => s.player_id === playerId)
  const atPosition = (pos: number): LineupSlot | undefined => fieldingLineup.find((s) => s.position === pos)

  const cycle = (i: number): void => {
    const next = [...calls] as [RunnerCall, RunnerCall, RunnerCall]
    next[i] = NEXT_CALL[next[i]]
    onCalls(next)
  }

  const pt = ([x, y]: [number, number]): string => `${x},${y}`

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[540px] select-none">
      {/* ---- The field ---- */}
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="grass" cx="50%" cy="86%" r="95%">
            <stop offset="0%" stopColor="#2f6b3c" />
            <stop offset="100%" stopColor="#1d4628" />
          </radialGradient>
        </defs>
        {/* Outfield fence arc and foul lines. */}
        <path d="M50,86 L2,38 A68,68 0 0 1 98,38 Z" fill="url(#grass)" stroke="#e8e2cf" strokeOpacity={0.35} strokeWidth={0.4} />
        {/* Infield dirt. */}
        <path d="M50,92 L80,64 A40,40 0 0 0 20,64 Z" fill="#a8774d" opacity={0.85} />
        <polygon points={[BASES[0], BASES[1], BASES[2], BASES[3]].map(pt).join(' ')} fill="#2f6b3c" opacity={0.9} />
        {/* Base paths. */}
        <polygon
          points={[BASES[0], BASES[1], BASES[2], BASES[3]].map(pt).join(' ')}
          fill="none"
          stroke="#efe9d6"
          strokeWidth={0.5}
          opacity={0.8}
        />
        {/* Pitching circle. */}
        <circle cx={50} cy={63} r={4} fill="#a8774d" />
        {/* Bases. */}
        {[1, 2, 3].map((b) => {
          const [x, y] = BASES[b]
          const occupied = state.bases[b - 1] !== null
          return (
            <rect
              key={b}
              x={x - 2}
              y={y - 2}
              width={4}
              height={4}
              transform={`rotate(45 ${x} ${y})`}
              fill={occupied ? '#f4d35e' : '#f5f1e3'}
              stroke="#33302b"
              strokeWidth={0.3}
            />
          )
        })}
        <polygon points="48,85 52,85 52,87 50,89 48,87" fill="#f5f1e3" />
      </svg>

      {/* ---- The defense: tap who fielded it ---- */}
      {POSITIONS.map((p) => {
        const [x, y] = FIELDERS[p.num]
        const player = atPosition(p.num)
        const selected = fielder === p.num
        // The pitcher and catcher sit under the runners/batter; keep them small.
        return (
          <button
            key={p.num}
            type="button"
            disabled={disabled}
            onClick={() => onFielder(selected ? null : p.num)}
            title={`${p.num} · ${p.label}${player?.player_name ? ` — ${player.player_name}` : ''}  (key ${p.num})`}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-lg px-0.5 transition ${
              selected ? 'z-20 scale-110 bg-chalk/90 ring-2 ring-star' : 'z-10 hover:bg-chalk/15'
            }`}
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <Sprite sprite={player?.player_sprite} name={player?.player_name ?? p.label} size={56} />
            <span
              className={`-mt-1 rounded px-1 font-score text-[9px] leading-tight ${
                selected ? 'bg-star text-field-950' : 'bg-field-950/70 text-chalk/80'
              }`}
            >
              {p.num} {p.code}
            </span>
          </button>
        )
      })}

      {/* ---- The offense: runners on base, tap to call their advance ---- */}
      {[0, 1, 2].map((i) => {
        const runner = state.bases[i]
        if (!runner) return null
        const slot = runnerSlot(runner.player_id)
        const [x, y] = BASES[i + 1]
        const call = calls[i]
        return (
          <button
            key={`r${i}`}
            type="button"
            disabled={disabled}
            onClick={() => cycle(i)}
            title={`${slot?.player_name ?? 'Runner'} on ${['first', 'second', 'third'][i]} — tap: auto → +1 → +2 → out`}
            className="absolute z-30 flex -translate-x-1/2 -translate-y-[85%] flex-col items-center"
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <span className={`rounded-full p-0.5 ${call === 'out' ? 'ring-2 ring-clay' : call !== 'auto' ? 'ring-2 ring-sky-400' : ''}`}>
              <Sprite sprite={slot?.player_sprite} name={slot?.player_name ?? 'Runner'} size={62} />
            </span>
            <span className={`-mt-1 rounded px-1 text-[9px] font-semibold uppercase leading-tight ${CALL_STYLE[call]}`}>
              {CALL_LABEL[call]}
            </span>
          </button>
        )
      })}

      {/* ---- The batter ---- */}
      {batter && (
        <div
          className="pointer-events-none absolute z-20 flex -translate-x-[120%] -translate-y-[80%] flex-col items-center"
          style={{ left: `${BASES[0][0]}%`, top: `${BASES[0][1]}%` }}
        >
          <Sprite sprite={batter.player_sprite} name={batter.player_name ?? 'Batter'} size={78} />
        </div>
      )}

      {/* ---- Outs ---- */}
      <div className="absolute bottom-1 right-1 flex items-center gap-1 rounded bg-field-950/70 px-1.5 py-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`h-2.5 w-2.5 rounded-full border ${i < state.outs ? 'border-clay bg-clay' : 'border-chalk/40'}`}
          />
        ))}
        <span className="ml-1 text-[10px] uppercase tracking-wider text-chalk/60">{state.outs} out</span>
      </div>
    </div>
  )
}
