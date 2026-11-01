import { AnimatePresence, motion } from 'motion/react'
import type { GameState, LineupSlot } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { BASE_SPOTS, FIELDER_SPOTS, type Point } from '@shared/engine/field'
import { STEP_MS, type PlaybackStep } from '@shared/engine/timeline'
import Sprite from '@/components/Sprite'

const pt = ([x, y]: Point): string => `${x},${y}`
const pct = (n: number): string => `${n}%`

/** Where the batter stands: in the box, just off the plate. */
const BATTER_SPOT: Point = [42, 87]
const FIELDER_SIZE = 58
const BATTER_SIZE = 90
const RUNNER_SIZE = 52

function codeOf(position: number): string {
  return POSITIONS.find((p) => p.num === position)?.code ?? ''
}

/** Even spacing in time across a path's waypoints, for keyframe `times`. */
function evenTimes(n: number): number[] {
  return n <= 1 ? [0] : Array.from({ length: n }, (_, i) => i / (n - 1))
}

function PlayerToken({
  slot,
  size,
  highlight,
  label,
  onClick
}: {
  slot: LineupSlot | undefined
  size: number
  highlight?: string | null
  label?: string
  onClick?: () => void
}): JSX.Element | null {
  if (!slot) return null
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex -translate-x-1/2 -translate-y-1/2 flex-col items-center focus:outline-none"
      title={slot.player_name}
    >
      <span
        className="rounded-full transition-shadow"
        style={{
          boxShadow: highlight ? `0 0 0 3px ${highlight}, 0 0 18px 4px ${highlight}` : '0 2px 6px rgba(0,0,0,.45)'
        }}
      >
        <Sprite
          sprite={slot.player_sprite}
          name={slot.player_name ?? '?'}
          size={size}
          className="rounded-full bg-field-950/50 group-hover:brightness-125"
        />
      </span>
      {label && (
        <span className="mt-0.5 whitespace-nowrap rounded bg-field-950/75 px-1 text-[9px] font-semibold leading-tight text-chalk/90">
          {label}
        </span>
      )}
    </button>
  )
}

/**
 * The broadcast field. The fielding team stands at their positions, the batter waits at the
 * plate a size larger, and runners hold their bases. When a step comes in with a ball or
 * runners to move, they run their paths; anyone on the field can be clicked for their stats.
 */
export default function LiveField({
  state,
  step,
  stepKey,
  speed,
  batting,
  fielding,
  battingColor,
  fieldingColor,
  onPlayer
}: {
  state: GameState
  step: PlaybackStep | null
  stepKey: number
  speed: number
  batting: LineupSlot[]
  fielding: LineupSlot[]
  battingColor: string
  fieldingColor: string
  onPlayer: (playerId: number) => void
}): JSX.Element {
  const order = [...batting].sort((a, b) => a.batting_order - b.batting_order)
  const offense = state.half === 'top' ? 'away' : 'home'
  const batter = order[state.lineupIdx[offense] % Math.max(1, order.length)]
  const slotOf = (id: number): LineupSlot | undefined => batting.find((s) => s.player_id === id)
  const fieldingTeam = fielding[0]?.team_id ?? 0
  const atPlate = step ? step.batterAtPlate : true
  const moving = step?.runners && step.runners.length > 0
  const swinging = step?.kind === 'contact'

  return (
    <div className="relative aspect-square w-full select-none">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="ap-grass" cx="50%" cy="86%" r="95%">
            <stop offset="0%" stopColor="#36794a" />
            <stop offset="100%" stopColor="#1b4226" />
          </radialGradient>
          <pattern id="ap-mow" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="8" fill="#ffffff" opacity="0.035" />
          </pattern>
        </defs>
        {/* Fair territory out to a fence deep enough that the outfielders play inside it. */}
        <path d="M50,86 L-8,28 A82,82 0 0 1 108,28 Z" fill="url(#ap-grass)" />
        <path d="M50,86 L-8,28 A82,82 0 0 1 108,28 Z" fill="url(#ap-mow)" stroke="#e8e2cf" strokeOpacity={0.45} strokeWidth={0.5} />
        <path d="M50,92 L80,64 A40,40 0 0 0 20,64 Z" fill="#a8774d" opacity={0.9} />
        <polygon points={BASE_SPOTS.map(pt).join(' ')} fill="#2f6b3c" opacity={0.95} />
        <polygon points={BASE_SPOTS.map(pt).join(' ')} fill="none" stroke="#efe9d6" strokeWidth={0.5} opacity={0.85} />
        <circle cx={50} cy={63} r={4} fill="#a8774d" />
        {[1, 2, 3].map((b) => {
          const [x, y] = BASE_SPOTS[b]
          const occupied = !moving && state.bases[b - 1] !== null
          return (
            <rect
              key={b}
              x={x - 2}
              y={y - 2}
              width={4}
              height={4}
              transform={`rotate(45 ${x} ${y})`}
              fill={occupied ? battingColor : '#f5f1e3'}
              stroke="#33302b"
              strokeWidth={0.3}
            />
          )
        })}
        <polygon points="48,85 52,85 52,87 50,89 48,87" fill="#f5f1e3" />
      </svg>

      {/* ---- The defense ---- */}
      <AnimatePresence mode="popLayout">
        <motion.div
          key={fieldingTeam}
          className="absolute inset-0"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.45 }}
        >
          {fielding.map((slot) => {
            const [x, y] = FIELDER_SPOTS[slot.position] ?? [50, 50]
            const active = step?.fielder === slot.position && (step.kind === 'contact' || step.kind === 'play')
            return (
              <div key={slot.player_id} className="absolute" style={{ left: pct(x), top: pct(y) }}>
                <PlayerToken
                  slot={slot}
                  size={FIELDER_SIZE}
                  highlight={active ? fieldingColor : null}
                  label={codeOf(slot.position)}
                  onClick={() => onPlayer(slot.player_id)}
                />
              </div>
            )
          })}
        </motion.div>
      </AnimatePresence>

      {/* ---- Runners holding their bases ---- */}
      {!moving &&
        state.bases.map((r, i) => {
          if (!r) return null
          const [x, y] = BASE_SPOTS[i + 1]
          return (
            <motion.div
              key={`base-${r.player_id}`}
              className="absolute z-10"
              style={{ left: pct(x), top: pct(y - 4) }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <PlayerToken
                slot={slotOf(r.player_id)}
                size={RUNNER_SIZE}
                highlight={battingColor}
                onClick={() => onPlayer(r.player_id)}
              />
            </motion.div>
          )
        })}

      {/* ---- Runners on the move ---- */}
      {moving &&
        step!.runners!.map((r) => {
          const path = r.path.map(([x, y]): Point => [x, y - 4])
          const legs = Math.max(1, path.length - 1)
          const duration = (legs * STEP_MS.perBase) / 1000 / speed
          const gone = r.toBase === -1 || r.toBase === 4
          return (
            <motion.div
              key={`run-${stepKey}-${r.runnerId}`}
              className="absolute z-10"
              initial={{ left: pct(path[0][0]), top: pct(path[0][1]), opacity: 1 }}
              animate={{
                left: path.map((p) => pct(p[0])),
                top: path.map((p) => pct(p[1])),
                opacity: gone ? [1, 1, r.toBase === -1 ? 0.15 : 0] : 1
              }}
              transition={{
                left: { duration, times: evenTimes(path.length), ease: 'easeInOut' },
                top: { duration, times: evenTimes(path.length), ease: 'easeInOut' },
                opacity: { duration: duration + 0.35 / speed, times: [0, 0.8, 1] }
              }}
            >
              <PlayerToken
                slot={slotOf(r.runnerId)}
                size={r.fromBase === 0 ? Math.round((RUNNER_SIZE + BATTER_SIZE) / 2) : RUNNER_SIZE}
                highlight={r.toBase === -1 ? '#b3322b' : battingColor}
                onClick={() => onPlayer(r.runnerId)}
              />
            </motion.div>
          )
        })}

      {/* ---- The batter ---- */}
      <AnimatePresence>
        {atPlate && batter && (
          <motion.div
            key={`bat-${batter.player_id}`}
            className="absolute z-20"
            style={{ left: pct(BATTER_SPOT[0]), top: pct(BATTER_SPOT[1]) }}
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0, rotate: swinging ? [0, -18, 24, 0] : 0 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: swinging ? 0.35 / speed : 0.3 }}
          >
            <PlayerToken
              slot={batter}
              size={BATTER_SIZE}
              highlight={battingColor}
              label={batter.player_name}
              onClick={() => onPlayer(batter.player_id)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* The ball flies on the effects layer above the field (ballFx). */}
    </div>
  )
}
