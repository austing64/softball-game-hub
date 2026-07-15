import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { GameWithTeams, TeamStanding } from '@shared/types'
import { Banner, Button, Card, Empty, Loading, PageHeader, Table, Td, TeamDot } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

const MIN_ROSTER = 9
const MIN_TEAMS = 4

/** Choose which teams play, then generate the schedule. Only possible before the first pitch. */
function SeasonSetup({ seasonId, onStarted }: { seasonId: number; onStarted: () => void }): JSX.Element {
  const teams = useApi(() => window.api.teams.list())
  const playerTeam = useApi(() => window.api.teams.playerTeamMap())
  const { run, busy, error, clearError } = useAction()
  const [picked, setPicked] = useState<number[]>([])

  const rosterSize = (teamId: number): number =>
    Object.values(playerTeam.data ?? {}).filter((id) => id === teamId).length

  const start = (): void => {
    void run(async () => {
      await window.api.seasons.start(seasonId, picked)
      onStarted()
    })
  }

  if (teams.loading || playerTeam.loading) return <Loading />

  const eligible = teams.data?.filter((t) => rosterSize(t.id) >= MIN_ROSTER) ?? []

  return (
    <Card className="p-6">
      <h2 className="font-medium">Choose the teams</h2>
      <p className="mt-1 text-sm text-chalk/50">
        Every team plays every other team twice. A team needs {MIN_ROSTER} players before it can
        field a lineup, and the playoff bracket needs at least {MIN_TEAMS} teams.
      </p>

      {error && <div className="mt-4">{<Banner message={error} onDismiss={clearError} />}</div>}

      {eligible.length === 0 ? (
        <div className="mt-4">
          <Empty>
            No team has {MIN_ROSTER} players yet. Fill out some rosters on the Teams page first.
          </Empty>
        </div>
      ) : (
        <div className="mt-4 grid gap-1 md:grid-cols-2">
          {teams.data?.map((team) => {
            const size = rosterSize(team.id)
            const canPlay = size >= MIN_ROSTER
            const chosen = picked.includes(team.id)
            return (
              <label
                key={team.id}
                className={`flex items-center gap-2 rounded px-3 py-2 text-sm ${
                  !canPlay
                    ? 'cursor-not-allowed opacity-40'
                    : chosen
                      ? 'cursor-pointer bg-field-700'
                      : 'cursor-pointer hover:bg-field-800'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!canPlay}
                  checked={chosen}
                  onChange={() =>
                    setPicked((p) =>
                      p.includes(team.id) ? p.filter((id) => id !== team.id) : [...p, team.id]
                    )
                  }
                  className="accent-field-600"
                />
                <TeamDot color={team.color} />
                <span className="flex-1">{team.name}</span>
                <span className="font-score text-xs text-chalk/40">
                  {size} {canPlay ? 'players' : `— needs ${MIN_ROSTER - size} more`}
                </span>
              </label>
            )
          })}
        </div>
      )}

      <div className="mt-6 flex items-center justify-end gap-3">
        <span className="text-sm text-chalk/40">
          {picked.length} of {MIN_TEAMS} needed
        </span>
        <Button variant="primary" onClick={start} disabled={busy || picked.length < MIN_TEAMS}>
          Start season — generate schedule
        </Button>
      </div>
    </Card>
  )
}

function Standings({ table }: { table: TeamStanding[] }): JSX.Element {
  return (
    <Card>
      <Table head={['Team', 'W', 'L', 'T', 'PCT', 'GB', 'RS', 'RA', 'Diff', 'Streak']}>
        {table.map((row, i) => (
          <tr key={row.team_id} className={i < 4 ? 'bg-field-800/30' : ''}>
            <Td align="left">
              <span className="flex items-center gap-2">
                {/* The top four make the playoffs — worth seeing at a glance. */}
                <span className="w-4 font-score text-xs text-chalk/30">{i + 1}</span>
                <TeamDot color={row.color} />
                {row.team_name}
              </span>
            </Td>
            <Td>{row.w}</Td>
            <Td>{row.l}</Td>
            <Td>{row.t}</Td>
            <Td>{row.pct.toFixed(3).replace(/^0/, '')}</Td>
            <Td>{row.gb === 0 ? '—' : row.gb.toFixed(1)}</Td>
            <Td>{row.rs}</Td>
            <Td>{row.ra}</Td>
            <Td className={row.diff > 0 ? 'text-field-600' : row.diff < 0 ? 'text-clay' : ''}>
              {row.diff > 0 ? `+${row.diff}` : row.diff}
            </Td>
            <Td>{row.streak || '—'}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function GameRow({ game }: { game: GameWithTeams }): JSX.Element {
  const final = game.status === 'final'
  const awayWon = game.away_score > game.home_score
  const homeWon = game.home_score > game.away_score

  return (
    <Link
      to={`/games/${game.id}`}
      className="flex items-center gap-4 rounded border border-field-800 px-4 py-2.5 text-sm hover:border-field-600 hover:bg-field-800/40"
    >
      <span className="flex flex-1 items-center gap-2">
        <TeamDot color={game.away_team_color} />
        <span className={final && !awayWon ? 'text-chalk/40' : ''}>{game.away_team_name}</span>
      </span>

      <span className="font-score tabular-nums">
        {final || game.status === 'in_progress' ? (
          <>
            <span className={final && !awayWon ? 'text-chalk/40' : ''}>{game.away_score}</span>
            <span className="mx-1.5 text-chalk/30">–</span>
            <span className={final && !homeWon ? 'text-chalk/40' : ''}>{game.home_score}</span>
          </>
        ) : (
          <span className="text-xs text-chalk/30">vs</span>
        )}
      </span>

      <span className="flex flex-1 items-center justify-end gap-2">
        <span className={final && !homeWon ? 'text-chalk/40' : ''}>{game.home_team_name}</span>
        <TeamDot color={game.home_team_color} />
      </span>

      <span className="w-24 shrink-0 text-right text-xs">
        {game.status === 'in_progress' ? (
          <span className="text-clay">In progress</span>
        ) : final ? (
          <span className="text-chalk/30">Final{game.innings_played > 7 ? ` / ${game.innings_played}` : ''}</span>
        ) : (
          <span className="text-chalk/25">Scheduled</span>
        )}
      </span>
    </Link>
  )
}

export default function SeasonDetail(): JSX.Element {
  const { seasonId: param } = useParams()
  const seasonId = Number(param)

  const season = useApi(() => window.api.seasons.get(seasonId), [seasonId])
  const games = useApi(() => window.api.seasons.games(seasonId), [seasonId])
  const standings = useApi(() => window.api.seasons.standings(seasonId), [seasonId])
  const bracket = useApi(() => window.api.seasons.bracket(seasonId), [seasonId])
  const complete = useApi(() => window.api.seasons.regularSeasonComplete(seasonId), [seasonId])
  const { run, busy, error, clearError } = useAction()

  const refresh = (): void => {
    season.reload()
    games.reload()
    standings.reload()
    bracket.reload()
    complete.reload()
  }

  const simRemaining = (): void => {
    void run(async () => {
      await window.api.games.simRemaining(seasonId)
      refresh()
    })
  }

  const startPlayoffs = (): void => {
    void run(async () => {
      await window.api.seasons.startPlayoffs(seasonId)
      refresh()
    })
  }

  if (season.loading) return <Loading />
  if (!season.data) return <Empty>That season no longer exists.</Empty>

  const status = season.data.status
  const all = games.data ?? []
  const regular = all.filter((g) => g.round_type === 'regular')
  const playoff = all.filter((g) => g.round_type !== 'regular')
  const unplayed = all.filter((g) => g.status !== 'final').length

  const rounds = [...new Set(regular.map((g) => g.round_no))].sort((a, b) => a - b)

  return (
    <>
      <PageHeader
        title={season.data.name}
        subtitle={
          status === 'setup'
            ? 'Not started'
            : status === 'complete'
              ? 'Season complete'
              : `${all.length - unplayed} of ${all.length} games played`
        }
        actions={
          status !== 'setup' && (
            <>
              {unplayed > 0 && (
                <Button variant="primary" onClick={simRemaining} disabled={busy}>
                  {busy ? 'Simulating…' : `Sim remaining (${unplayed})`}
                </Button>
              )}
              {status === 'regular' && complete.data && (
                <Button variant="primary" onClick={startPlayoffs} disabled={busy}>
                  Start playoffs
                </Button>
              )}
              {status === 'complete' && (
                <Link to={`/seasons/${seasonId}/offseason`}>
                  <Button variant="primary">Offseason →</Button>
                </Link>
              )}
            </>
          )
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}

      {status === 'setup' ? (
        <SeasonSetup seasonId={seasonId} onStarted={refresh} />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Standings</h2>
            {standings.data && <Standings table={standings.data} />}
          </section>

          {playoff.length > 0 && (
            <section>
              <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Playoffs</h2>
              <div className="mb-3 grid gap-3 md:grid-cols-3">
                {bracket.data?.map((series) => (
                  <Card key={series.series_id} className="p-4">
                    <p className="text-xs uppercase tracking-wider text-chalk/40">{series.label}</p>
                    {series.state ? (
                      <p className="mt-2 font-score text-sm">
                        {Object.entries(series.state.wins)
                          .map(([teamId, wins]) => {
                            const team = standings.data?.find((t) => t.team_id === Number(teamId))
                            return `${team?.team_name ?? teamId} ${wins}`
                          })
                          .join(' — ')}
                        {series.state.decided && (
                          <span className="ml-2 text-clay">
                            {standings.data?.find((t) => t.team_id === series.state?.winner)?.team_name}{' '}
                            wins
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm text-chalk/25">Not started</p>
                    )}
                  </Card>
                ))}
              </div>
              <div className="space-y-1.5">
                {playoff.map((g) => (
                  <GameRow key={g.id} game={g} />
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Schedule</h2>
            <div className="space-y-5">
              {rounds.map((round) => (
                <div key={round}>
                  <p className="mb-1.5 text-xs text-chalk/30">Round {round}</p>
                  <div className="space-y-1.5">
                    {regular
                      .filter((g) => g.round_no === round)
                      .map((g) => (
                        <GameRow key={g.id} game={g} />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  )
}
