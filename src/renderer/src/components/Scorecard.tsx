import { useState } from 'react'
import type { AtBatFull, Half, LineupSlot, Pitch } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { buildScorecard, type ScoreCell, type Segment } from '@shared/engine/scorecard'
import ScorecardHelp from './ScorecardHelp'
import Sprite from './Sprite'
import TeamLogo, { type TeamBadge } from './TeamLogo'

/**
 * The paper scorebook page, drawn from the at-bat ledger.
 *
 * Every box is laid out the way a printed softball scorebook is: ball and strike boxes in the
 * top-left corner, the printed hit ladder (HR / 3B / 2B / 1B / BB) down the right edge for the
 * scorer to circle, and a faint diamond in the middle. The scorer's marks are in pencil: a line
 * along each base path the batter ran, the order number of whoever drove them along written by
 * the base, the whole diamond shaded in when they score, and the fielding notation ("6-3", "F8",
 * "K") written across the middle when they are put out. Outs are circled in red, and the box
 * that made the third out gets the red slash that closes the inning.
 */

// ---- Geometry of one box ----------------------------------------------------------------

const BOX = 76
const CX = 34
const CY = 44
const R = 16

/** Base 0/4 is home plate, 1 first, 2 second, 3 third. */
const BASE_XY: [number, number][] = [
  [CX, CY + R],
  [CX + R, CY],
  [CX, CY - R],
  [CX - R, CY],
  [CX, CY + R]
]

const PENCIL = '#33302b'
const RED = '#b3322b'
const INK = '#22345a'
const PENCIL_FONT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive'
const PRINT_FONT = '"Arial Narrow", "Roboto Condensed", Arial, sans-serif'

function pathPoints(seg: Segment): string {
  const pts: string[] = []
  for (let b = seg.from; b <= seg.to; b++) pts.push(BASE_XY[b].join(','))
  return pts.join(' ')
}

/** Tiny count boxes in the corner: three for balls, two for strikes, ticks for extra fouls. */
function CountBoxes({ pitches }: { pitches: Pitch[] }): JSX.Element {
  let balls = 0
  let strikes = 0
  let extraFouls = 0
  for (const p of pitches) {
    if (p.kind === 'ball') balls++
    else if (p.kind === 'strike') strikes++
    else if (p.kind === 'foul') {
      if (strikes < 2) strikes++
      else extraFouls++
    }
  }

  const box = (x: number, y: number, marked: boolean, key: string): JSX.Element => (
    <g key={key}>
      <rect x={x} y={y} width={6} height={6} fill="none" stroke={INK} strokeWidth={0.6} opacity={0.6} />
      {marked && (
        <line x1={x + 1} y1={y + 5} x2={x + 5} y2={y + 1} stroke={PENCIL} strokeWidth={1.3} strokeLinecap="round" />
      )}
    </g>
  )

  return (
    <g>
      {[0, 1, 2].map((i) => box(3 + i * 7, 3, i < balls, `b${i}`))}
      {[0, 1].map((i) => box(3 + i * 7, 11, i < Math.min(2, strikes), `s${i}`))}
      {Array.from({ length: Math.min(extraFouls, 4) }, (_, i) => (
        <line
          key={`f${i}`}
          x1={18 + i * 3}
          y1={12}
          x2={18 + i * 3}
          y2={17}
          stroke={PENCIL}
          strokeWidth={1}
        />
      ))}
    </g>
  )
}

const LADDER: { label: string; y: number; match: (c: ScoreCell) => boolean }[] = [
  { label: 'HR', y: 27, match: (c) => c.outcome === 'homerun' },
  { label: '3B', y: 38, match: (c) => c.outcome === 'triple' },
  { label: '2B', y: 49, match: (c) => c.outcome === 'double' },
  { label: '1B', y: 60, match: (c) => c.outcome === 'single' },
  { label: 'BB', y: 71, match: (c) => c.outcome === 'walk' }
]

export function ScoreBox({
  cell,
  livePitches,
  isLive
}: {
  cell: ScoreCell | null
  livePitches: Pitch[] | null
  isLive: boolean
}): JSX.Element {
  const isOutAtPlate = cell?.outFrom === 0
  // Reached base without a hit or walk: the notation goes by the first-base line.
  const reachedOther = cell && !isOutAtPlate && (cell.outcome === 'error' || cell.outcome === 'fielders_choice')

  return (
    <svg viewBox={`0 0 ${BOX} ${BOX}`} className="block h-[76px] w-[76px]">
      {isLive && <rect x={0} y={0} width={BOX} height={BOX} fill="#fff3a8" opacity={0.6} />}

      {/* ---- The printed form ---- */}
      <polygon
        points={BASE_XY.slice(0, 4).map((p) => p.join(',')).join(' ')}
        fill="none"
        stroke={INK}
        strokeWidth={0.6}
        strokeDasharray="1.5 2"
        opacity={0.45}
      />
      {LADDER.map((l) => (
        <text
          key={l.label}
          x={70}
          y={l.y}
          fontSize={7}
          fontFamily={PRINT_FONT}
          textAnchor="middle"
          fill={INK}
          opacity={0.45}
        >
          {l.label}
        </text>
      ))}

      {/* ---- The count ---- */}
      <CountBoxes pitches={cell ? cell.pitches : (livePitches ?? [])} />

      {cell && (
        <g>
          {/* Circle the printed result. */}
          {LADDER.filter((l) => l.match(cell)).map((l) => (
            <ellipse
              key={l.label}
              cx={70}
              cy={l.y - 2.2}
              rx={5.5}
              ry={4.4}
              fill="none"
              stroke={PENCIL}
              strokeWidth={1.1}
            />
          ))}

          {/* Shade the diamond for a run. */}
          {cell.scored && (
            <polygon
              points={BASE_XY.slice(0, 4).map((p) => p.join(',')).join(' ')}
              fill={PENCIL}
              opacity={0.55}
            />
          )}

          {/* Every base path run, in pencil. */}
          {cell.segments.map((seg, i) => (
            <polyline
              key={i}
              points={pathPoints(seg)}
              fill="none"
              stroke={PENCIL}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Who moved them: the advancing hitter's order number, by the base they reached. */}
          {cell.segments
            .filter((seg) => seg.by !== null)
            .map((seg, i) => {
              const [x, y] = BASE_XY[seg.to]
              const dx = seg.to === 1 ? 5 : seg.to === 3 ? -9 : seg.to === 2 ? 4 : 5
              const dy = seg.to === 2 ? -1 : seg.to === 4 ? 2 : -3
              return (
                <text
                  key={`by${i}`}
                  x={x + dx}
                  y={y + dy}
                  fontSize={8.5}
                  fontFamily={PENCIL_FONT}
                  fill={PENCIL}
                >
                  {seg.by}
                </text>
              )
            })}

          {/* Put out running: a dash toward the next base, and an X where it ended. */}
          {cell.outFrom !== null && cell.outFrom > 0 && (() => {
            const [x1, y1] = BASE_XY[cell.outFrom]
            const [x2, y2] = BASE_XY[cell.outFrom + 1]
            const mx = (x1 + x2) / 2
            const my = (y1 + y2) / 2
            return (
              <g stroke={PENCIL} strokeWidth={1.6} strokeLinecap="round">
                <line x1={x1} y1={y1} x2={mx} y2={my} />
                <line x1={mx - 3} y1={my - 3} x2={mx + 3} y2={my + 3} />
                <line x1={mx - 3} y1={my + 3} x2={mx + 3} y2={my - 3} />
              </g>
            )
          })()}

          {/* Out at the plate: the fielding notation, big, across the diamond. */}
          {isOutAtPlate && (
            <text
              x={CX}
              y={CY + 5}
              fontSize={cell.notation.length > 3 ? 11 : 14}
              fontFamily={PENCIL_FONT}
              textAnchor="middle"
              fill={PENCIL}
            >
              {cell.notation}
            </text>
          )}

          {reachedOther && (
            <text x={CX + 6} y={CY + R + 9} fontSize={8} fontFamily={PENCIL_FONT} fill={PENCIL}>
              {cell.notation}
            </text>
          )}

          {/* The out number, circled in red. */}
          {cell.outNo !== null && (
            <g>
              <circle cx={51} cy={9} r={6} fill="none" stroke={RED} strokeWidth={1.1} />
              <text x={51} y={12} fontSize={8.5} fontFamily={PENCIL_FONT} textAnchor="middle" fill={RED}>
                {cell.outNo}
              </text>
            </g>
          )}

          {/* RBI dots. */}
          {Array.from({ length: cell.rbi }, (_, i) => (
            <circle key={`rbi${i}`} cx={5 + i * 5} cy={71} r={1.7} fill={PENCIL} />
          ))}

          {/* End of the half-inning. */}
          {cell.endsHalf && (
            <line x1={BOX - 18} y1={BOX} x2={BOX} y2={BOX - 18} stroke={RED} strokeWidth={2.4} strokeLinecap="round" />
          )}
        </g>
      )}

      {isLive && (
        <rect
          x={1}
          y={1}
          width={BOX - 2}
          height={BOX - 2}
          fill="none"
          stroke={RED}
          strokeWidth={1.5}
          strokeDasharray="4 3"
          className="animate-pulse"
        />
      )}
    </svg>
  )
}

function positionCode(num: number): string {
  return POSITIONS.find((p) => p.num === num)?.code ?? String(num)
}

export default function Scorecard({
  atBats,
  half,
  lineup,
  teamName,
  teamColor,
  team,
  innings,
  live
}: {
  atBats: AtBatFull[]
  half: Half
  lineup: LineupSlot[]
  teamName: string
  teamColor: string
  /** The team's badge; falls back to a colour dot without it. */
  team?: TeamBadge
  innings: number
  /** Set while this team is batting: who is up, and the pitches thrown to them so far. */
  live: { inning: number; slot: number; pitches: Pitch[] } | null
}): JSX.Element {
  const card = buildScorecard(atBats, half, innings, live ? { inning: live.inning, slot: live.slot } : null)
  const bySlot = new Map(lineup.map((s) => [s.batting_order, s]))
  const [helpOpen, setHelpOpen] = useState(false)

  const th = 'border border-ink/40 px-1 py-0.5 font-print text-[11px] font-semibold uppercase tracking-wide text-ink'
  const statCols = ['AB', 'R', 'H', 'RBI', 'BB', 'K'] as const

  return (
    <div className="overflow-x-auto rounded-lg border border-ink/30 bg-paper shadow-inner">
      <div className="flex items-baseline justify-between border-b-2 border-ink/60 px-3 py-2">
        <p className="font-print text-[11px] uppercase tracking-[0.2em] text-ink/70">
          {half === 'top' ? 'Visitors' : 'Home'}
        </p>
        <p className="flex items-center gap-2 font-pencil text-lg text-graphite">
          {team ? (
            <TeamLogo team={team} size={26} />
          ) : (
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: teamColor }} />
          )}
          {teamName}
        </p>
        <p className="flex items-center gap-2 font-print text-[11px] uppercase tracking-[0.2em] text-ink/70">
          Softball scorebook
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            title="How to keep score (and read this sheet)"
            className="flex h-5 w-5 items-center justify-center rounded-full border border-ink/50 font-print text-[11px] font-bold normal-case tracking-normal text-ink hover:bg-ink hover:text-paper"
          >
            i
          </button>
        </p>
      </div>
      {helpOpen && <ScorecardHelp onClose={() => setHelpOpen(false)} />}

      <table className="border-collapse text-graphite">
        <thead>
          <tr className="bg-paper-dark">
            <th className={`${th} sticky left-0 z-10 w-6 bg-paper-dark`}>#</th>
            <th className={`${th} sticky left-6 z-10 min-w-[150px] bg-paper-dark text-left`}>Batter</th>
            <th className={th}>Pos</th>
            {card.columns.map((c, i) => (
              <th key={i} className={`${th} w-[76px]`}>
                {c.inning}
                {c.sub > 0 && <span className="text-ink/50">·{c.sub + 1}</span>}
              </th>
            ))}
            {statCols.map((s) => (
              <th key={s} className={`${th} w-8`}>
                {s}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {card.rows.map((cells, i) => {
            const slot = bySlot.get(i + 1)
            const totals = card.slotTotals[i]
            const isUp = card.live?.slot === i + 1
            return (
              <tr key={i}>
                <td className="sticky left-0 z-10 border border-ink/40 bg-paper px-1 text-center font-print text-sm text-ink">
                  {i + 1}
                </td>
                <td className={`sticky left-6 z-10 border border-ink/40 px-1.5 ${isUp ? 'bg-[#fff3a8]' : 'bg-paper'}`}>
                  <div className="flex items-center gap-1.5">
                    <Sprite sprite={slot?.player_sprite} name={slot?.player_name ?? '—'} size={52} />
                    <span className="max-w-[120px] truncate font-pencil text-[13px] leading-tight">
                      {slot?.player_name ?? '—'}
                    </span>
                  </div>
                </td>
                <td className="border border-ink/40 px-1 text-center font-pencil text-xs">
                  {slot ? positionCode(slot.position) : ''}
                </td>
                {cells.map((cell, col) => {
                  const isLive = card.live?.slot === i + 1 && card.live.column === col
                  return (
                    <td key={col} className="border border-ink/40 p-0">
                      <ScoreBox cell={cell} isLive={isLive} livePitches={isLive ? (live?.pitches ?? []) : null} />
                    </td>
                  )
                })}
                {statCols.map((s) => (
                  <td key={s} className="border border-ink/40 text-center font-pencil text-sm">
                    {totals[s.toLowerCase() as keyof typeof totals] || ''}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>

        <tfoot>
          {(
            [
              ['R', 'Runs', 'r'],
              ['H', 'Hits', 'h'],
              ['E', 'Errors (by the defense)', 'e'],
              ['LOB', 'Left on base', 'lob']
            ] as const
          ).map(([label, title, key]) => (
            <tr key={key} className="bg-paper-dark">
              <td
                colSpan={3}
                className="sticky left-0 z-10 border border-ink/40 bg-paper-dark px-2 py-1 text-right font-print text-[11px] font-semibold uppercase tracking-wide text-ink"
                title={title}
              >
                {label}
              </td>
              {card.innings.map((inn) => (
                <td
                  key={inn.inning}
                  colSpan={inn.span}
                  className="border border-ink/40 text-center font-pencil text-sm"
                >
                  {inn.played ? inn[key] : ''}
                </td>
              ))}
              <td
                colSpan={statCols.length}
                className="border border-ink/40 px-2 text-center font-pencil text-base font-semibold"
              >
                {card.totals[key]}
              </td>
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  )
}
