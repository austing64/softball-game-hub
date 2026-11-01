import { Fragment, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { League, StandingZone, TeamStanding } from '@shared/types'
import { PLAYOFF_TEAMS, standingZone } from '@shared/engine/leagues'
import LeagueBadge from './LeagueBadge'
import TeamLogo, { rowTeam } from './TeamLogo'
import { teamTheme } from '../lib/teamTheme'

/**
 * One league's table, the way every season screen shows it. The zones are always marked: the
 * minors' top places (promotion) in green, the majors' bottom places (relegation) in red, the
 * playoff places in the playoff league shaded — each with a bar down the left edge and a dashed
 * cut-off line, so the stakes read at a glance.
 *
 * Rows are keyed by team and laid out with Motion, so handing the board a re-ordered table
 * slides each row to its new place. Pass `previous` to show how far each team moved.
 */

const ZONE_BAR: Record<StandingZone, string> = {
  promotion: 'bg-promo',
  relegation: 'bg-releg',
  playoff: 'bg-star/70',
  safe: 'bg-transparent'
}

const ZONE_TINT: Record<StandingZone, string> = {
  promotion: 'bg-promo/[0.07]',
  relegation: 'bg-releg/[0.07]',
  playoff: 'bg-star/[0.04]',
  safe: ''
}

const ZONE_RANK: Record<StandingZone, string> = {
  promotion: 'text-promo',
  relegation: 'text-releg',
  playoff: 'text-star',
  safe: 'text-chalk/35'
}

const pct = (n: number): string => n.toFixed(3).replace(/^0/, '')

function Divider({ label, tone }: { label: string; tone: string }): JSX.Element {
  return (
    <div className={`flex items-center gap-2 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] ${tone}`}>
      <span className="h-px flex-1 border-t border-dashed border-current opacity-50" />
      {label}
      <span className="h-px flex-1 border-t border-dashed border-current opacity-50" />
    </div>
  )
}

export function ZoneLegend({
  league,
  spots,
  playoffs
}: {
  /** Only this league's zones; both when left out. */
  league?: League
  spots: number
  playoffs: boolean
}): JSX.Element {
  const item = (bar: string, text: string): JSX.Element => (
    <span className="flex items-center gap-1.5">
      <span className={`h-3 w-1 rounded-full ${bar}`} />
      {text}
    </span>
  )
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-chalk/50">
      {spots > 0 && league !== 'major' && item('bg-promo', `Promotion — minors top ${spots}`)}
      {spots > 0 && league !== 'minor' && item('bg-releg', `Relegation — majors bottom ${spots}`)}
      {playoffs && item('bg-star/70', `Playoffs — top ${PLAYOFF_TEAMS}`)}
    </div>
  )
}

export default function StandingsBoard({
  table,
  league,
  spots,
  playoffLeague,
  highlightTeamId,
  previous,
  compact = false,
  title = true,
  onTeamClick
}: {
  table: TeamStanding[]
  league: League
  /** Teams that swap leagues each way; 0 with only one league. */
  spots: number
  /** The league whose top places make the playoffs, if any. */
  playoffLeague: League | null
  /** The user's team: its row glows. */
  highlightTeamId?: number | null
  /** The table before the latest round, for the ▲/▼ movement markers. */
  previous?: TeamStanding[]
  /** Fewer columns, for the hub's side panels. */
  compact?: boolean
  /** Show the league badge and legend above the table. */
  title?: boolean
  onTeamClick?: (teamId: number) => void
}): JSX.Element {
  const reduced = useReducedMotion()
  const size = table.length
  const zoneAt = (i: number): StandingZone => standingZone(i, size, league, spots, playoffLeague)
  const prevIndex = new Map(previous?.map((r, i) => [r.team_id, i]))
  const playoffs = league === playoffLeague && size >= PLAYOFF_TEAMS
  // Numbers only pop when there is a "before" to have changed from.
  const pop = !!previous && !reduced

  const cols = compact
    ? 'grid-cols-[2rem_minmax(0,1fr)_2.25rem_2.25rem_3.25rem]'
    : 'grid-cols-[2rem_minmax(0,1fr)_2.5rem_2.5rem_2.5rem_3.5rem_3rem_3.5rem_3.5rem]'

  return (
    <div className="overflow-hidden rounded-xl border border-field-700 bg-field-900/80">
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-field-800 px-3 py-2">
          <LeagueBadge league={league} long />
          <ZoneLegend league={league} spots={spots} playoffs={playoffs} />
        </div>
      )}

      <div className={`grid ${cols} items-center gap-x-2 px-3 py-1.5 text-[10px] uppercase tracking-wider text-chalk/35`}>
        <span>#</span>
        <span>Team</span>
        <span className="text-right">W</span>
        <span className="text-right">L</span>
        {!compact && <span className="text-right">T</span>}
        <span className="text-right">PCT</span>
        {!compact && <span className="text-right">GB</span>}
        {!compact && <span className="text-right">Diff</span>}
        {!compact && <span className="text-right">Strk</span>}
      </div>

      <div className="relative pb-1">
        {table.map((row, i) => {
          const zone = zoneAt(i)
          const mine = row.team_id === highlightTeamId
          const before = prevIndex.get(row.team_id)
          const moved = before === undefined ? 0 : before - i
          const theme = mine ? teamTheme(row) : null
          // Cut-off lines: under the last promotion place, above the first relegation place,
          // under the last playoff place.
          const promoLine = league === 'minor' && spots > 0 && i === spots && i < size
          const relegLine = league === 'major' && spots > 0 && i === size - spots
          const playoffLine = playoffs && i === PLAYOFF_TEAMS && zone !== 'relegation'

          return (
            <Fragment key={row.team_id}>
              {promoLine && <Divider label="Promotion zone ▲" tone="text-promo" />}
              {relegLine && <Divider label="Relegation zone ▼" tone="text-releg" />}
              {playoffLine && !relegLine && <Divider label="Playoff line" tone="text-star/70" />}
              <motion.div
                layout={reduced ? false : 'position'}
                transition={{ type: 'spring', stiffness: 260, damping: 30 }}
                onClick={onTeamClick ? () => onTeamClick(row.team_id) : undefined}
                style={theme ? ({ '--glow': theme.glowRgb } as CSSProperties) : undefined}
                className={`relative mx-1 grid ${cols} items-center gap-x-2 rounded-lg px-2 py-1.5 text-sm ${ZONE_TINT[zone]} ${
                  mine ? 'z-10 animate-glow-pulse bg-field-700/70 ring-1 ring-star/60' : ''
                } ${onTeamClick ? 'cursor-pointer hover:bg-field-800/60' : ''}`}
              >
                <span className={`absolute inset-y-1 left-0 w-1 rounded-full ${ZONE_BAR[zone]}`} />
                <span className={`pl-1.5 font-score text-xs font-bold ${ZONE_RANK[zone]}`}>{i + 1}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <TeamLogo team={rowTeam(row)} size={compact ? 22 : 26} />
                  <span className={`truncate ${mine ? 'font-semibold text-chalk' : 'text-chalk/85'}`}>
                    {row.team_name}
                  </span>
                  {previous && (
                    <motion.span
                      key={`${row.team_id}:${moved}`}
                      initial={reduced ? false : { scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: reduced ? 0 : 0.5, type: 'spring', stiffness: 400, damping: 18 }}
                      className={`shrink-0 rounded px-1 font-score text-[11px] font-bold ${
                        moved > 0
                          ? 'bg-promo/15 text-promo'
                          : moved < 0
                            ? 'bg-releg/15 text-releg'
                            : 'text-chalk/25'
                      }`}
                    >
                      {moved > 0 ? `▲${moved}` : moved < 0 ? `▼${-moved}` : '–'}
                    </motion.span>
                  )}
                </span>
                <Num value={row.w} pop={pop} />
                <Num value={row.l} pop={pop} />
                {!compact && <Num value={row.t} pop={pop} />}
                <span className="text-right font-score tabular-nums text-chalk/80">{pct(row.pct)}</span>
                {!compact && (
                  <span className="text-right font-score tabular-nums text-chalk/50">
                    {row.gb === 0 ? '—' : row.gb.toFixed(1)}
                  </span>
                )}
                {!compact && (
                  <span
                    className={`text-right font-score tabular-nums ${
                      row.diff > 0 ? 'text-promo/80' : row.diff < 0 ? 'text-releg/80' : 'text-chalk/40'
                    }`}
                  >
                    {row.diff > 0 ? `+${row.diff}` : row.diff}
                  </span>
                )}
                {!compact && (
                  <span
                    className={`text-right font-score text-xs ${
                      row.streak.startsWith('W') ? 'text-promo/80' : row.streak.startsWith('L') ? 'text-releg/70' : 'text-chalk/40'
                    }`}
                  >
                    {row.streak}
                  </span>
                )}
              </motion.div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

/** A table number that pops when it changes — a win landing on the board. */
function Num({ value, pop }: { value: number; pop: boolean }): JSX.Element {
  return (
    <span className="text-right font-score tabular-nums">
      <motion.span
        key={value}
        className="inline-block"
        initial={pop ? { scale: 1.7, color: '#e8b931' } : false}
        animate={{ scale: 1, color: '#f4f1e8' }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
      >
        {value}
      </motion.span>
    </span>
  )
}
