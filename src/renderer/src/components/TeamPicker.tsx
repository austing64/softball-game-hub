import { motion } from 'motion/react'
import type { League, TeamStanding } from '@shared/types'
import { LEAGUES } from '@shared/types'
import { pokemonName } from '@shared/engine/pokemon'
import LeagueBadge from './LeagueBadge'
import TeamLogo, { rowTeam } from './TeamLogo'
import { Banner, Loading } from './ui'
import { useAction, useApi } from '../lib/useApi'
import { teamTheme, withAlpha } from '../lib/teamTheme'

/**
 * Choose the club to manage this season. Every team in the season gets a card in its league's
 * colours with its Pokémon front and centre; the current pick is marked.
 */
export default function TeamPicker({
  seasonId,
  current,
  onClose,
  onPicked
}: {
  seasonId: number
  current: number | null
  onClose: () => void
  onPicked: (teamId: number) => void
}): JSX.Element {
  const table = useApi(() => window.api.seasons.standings(seasonId), [seasonId])
  const { run, busy, error, clearError } = useAction()

  const pick = (teamId: number): void =>
    void run(async () => {
      await window.api.seasons.setMyTeam(seasonId, teamId)
      onPicked(teamId)
    })

  const rows = table.data ?? []
  const leagues = LEAGUES.filter((l) => rows.some((r) => r.league === l))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-field-700 bg-field-950 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-star">Manager mode</p>
            <h2 className="text-2xl font-semibold tracking-tight">Choose your club</h2>
            <p className="mt-1 text-sm text-chalk/50">
              Run their season from the My Team hub: set the lineup, play their games, and watch the table move.
            </p>
          </div>
          <button onClick={onClose} className="text-chalk/40 hover:text-chalk">
            ✕
          </button>
        </div>

        {error && <Banner message={error} onDismiss={clearError} />}
        {table.loading && <Loading />}

        <div className="space-y-6">
          {leagues.map((league: League) => (
            <section key={league}>
              <div className="mb-2">
                <LeagueBadge league={league} long />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {rows
                  .filter((r) => r.league === league)
                  .map((r, i) => (
                    <PickCard
                      key={r.team_id}
                      row={r}
                      index={i}
                      selected={r.team_id === current}
                      disabled={busy}
                      onPick={() => pick(r.team_id)}
                    />
                  ))}
              </div>
            </section>
          ))}
        </div>
      </motion.div>
    </div>
  )
}

function PickCard({
  row,
  index,
  selected,
  disabled,
  onPick
}: {
  row: TeamStanding
  index: number
  selected: boolean
  disabled: boolean
  onPick: () => void
}): JSX.Element {
  const theme = teamTheme(row)
  return (
    <motion.button
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04 }}
      whileHover={{ y: -4 }}
      disabled={disabled}
      onClick={onPick}
      className={`group relative flex flex-col items-center overflow-hidden rounded-xl border p-4 text-center transition-colors ${
        selected ? 'border-star ring-2 ring-star/50' : 'border-field-700 hover:border-chalk/30'
      }`}
      style={{
        background: `radial-gradient(120% 90% at 50% 0%, ${withAlpha(theme.primary, 0.35)} 0%, transparent 70%), #0f1a15`
      }}
    >
      {selected && (
        <span className="absolute right-2 top-2 rounded bg-star px-1.5 py-0.5 text-[10px] font-bold text-field-950">
          YOUR TEAM
        </span>
      )}
      <div className="transition-transform group-hover:scale-110">
        <TeamLogo team={rowTeam(row)} size={72} animated />
      </div>
      <p className="mt-3 font-semibold leading-tight">{row.team_name}</p>
      <p className="text-xs text-chalk/40">{pokemonName(row.pokemon)}</p>
      <p className="mt-2 font-score text-sm tabular-nums text-chalk/70">
        {row.w}-{row.l}
        {row.t > 0 ? `-${row.t}` : ''}
      </p>
    </motion.button>
  )
}
