import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { GameWithTeams, League, PromotionPlan, Team, TeamStanding } from '@shared/types'
import { LEAGUE_LABEL, LEAGUES } from '@shared/types'
import { promotionSpots } from '@shared/engine/leagues'
import { Banner, Button, Card, Empty, Loading, PageHeader, Table, Td } from '../components/ui'
import TeamLogo, { gameTeam, rowTeam } from '../components/TeamLogo'
import LeagueBadge from '../components/LeagueBadge'
import AllStarCard from '../components/AllStarCard'
import AwardsCard from '../components/AwardsCard'
import StandingsBoard from '../components/StandingsBoard'
import TeamPicker from '../components/TeamPicker'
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
  const pickedIn = (league: League): number =>
    picked.filter((id) => teams.data?.find((t) => t.id === id)?.league === league).length
  const leaguesInPlay = LEAGUES.filter((l) => pickedIn(l) > 0)
  // The bracket is the majors' if they are playing at all; a lone minor league plays its own.
  const playoffLeague: League = pickedIn('major') > 0 ? 'major' : 'minor'
  const problem =
    picked.length === 0
      ? null
      : leaguesInPlay.find((l) => pickedIn(l) < 2)
        ? `The ${LEAGUE_LABEL[leaguesInPlay.find((l) => pickedIn(l) < 2)!]} needs at least 2 teams.`
        : pickedIn(playoffLeague) < MIN_TEAMS
          ? `The playoff bracket needs ${MIN_TEAMS} teams in the ${LEAGUE_LABEL[playoffLeague]}.`
          : null

  const teamRow = (team: Team): JSX.Element => {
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
            setPicked((p) => (p.includes(team.id) ? p.filter((id) => id !== team.id) : [...p, team.id]))
          }
          className="accent-field-600"
        />
        <TeamLogo team={team} size={22} />
        <span className="flex-1">{team.name}</span>
        <span className="font-score text-xs text-chalk/40">
          {size} {canPlay ? 'players' : `— needs ${MIN_ROSTER - size} more`}
        </span>
      </label>
    )
  }

  const selectAll = (): void => setPicked(eligible.map((t) => t.id))

  return (
    <Card className="p-6">
      <h2 className="font-medium">Choose the teams</h2>
      <p className="mt-1 text-sm text-chalk/50">
        Each league plays its own schedule: every team meets every other team in its league twice.
        The Major League's top {MIN_TEAMS} play off for the title, and the minors' best are
        promoted. A team needs {MIN_ROSTER} players before it can field a lineup.
      </p>

      {error && <div className="mt-4">{<Banner message={error} onDismiss={clearError} />}</div>}

      {eligible.length === 0 ? (
        <div className="mt-4">
          <Empty>
            No team has {MIN_ROSTER} players yet. Fill out some rosters on the Teams page first.
          </Empty>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {LEAGUES.map((league) => {
            const inLeague = teams.data?.filter((t) => t.league === league) ?? []
            if (inLeague.length === 0) return null
            return (
              <div key={league}>
                <p className="mb-1 flex items-center gap-2 text-xs text-chalk/40">
                  <LeagueBadge league={league} long />
                  {pickedIn(league)} picked
                </p>
                <div className="grid gap-1 md:grid-cols-2">{inLeague.map(teamRow)}</div>
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-6 flex items-center justify-end gap-3">
        <span className={`text-sm ${problem ? 'text-clay' : 'text-chalk/40'}`}>
          {problem ?? `${picked.length} teams`}
        </span>
        <Button onClick={selectAll} disabled={busy || eligible.length === 0}>
          Pick every eligible team
        </Button>
        <Button
          variant="primary"
          onClick={start}
          disabled={busy || picked.length < MIN_TEAMS || problem !== null}
        >
          Start season — generate schedule
        </Button>
      </div>
    </Card>
  )
}

export function PromotionCard({ plan }: { plan: PromotionPlan }): JSX.Element {
  const list = (rows: TeamStanding[], arrow: string, tone: string): JSX.Element => (
    <div className="space-y-1">
      {rows.map((r) => (
        <p key={r.team_id} className="flex items-center gap-2 text-sm">
          <span className={tone}>{arrow}</span>
          <TeamLogo team={rowTeam(r)} size={20} />
          {r.team_name}
        </p>
      ))}
    </div>
  )
  return (
    <Card className="p-4">
      <p className="mb-3 text-xs uppercase tracking-wider text-chalk/40">
        Promotion &amp; relegation —{' '}
        {plan.applied ? 'done' : plan.settled ? 'happens when the offseason opens' : 'if the season ended today'}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs text-chalk/50">Up to the majors</p>
          {list(plan.promoted, '▲', 'text-field-600')}
        </div>
        <div>
          <p className="mb-1.5 text-xs text-chalk/50">Down to the minors</p>
          {list(plan.relegated, '▼', 'text-clay')}
        </div>
      </div>
    </Card>
  )
}

export function GameRow({ game, minor = false }: { game: GameWithTeams; minor?: boolean }): JSX.Element {
  const final = game.status === 'final'
  const awayWon = game.away_score > game.home_score
  const homeWon = game.home_score > game.away_score

  return (
    <Link
      to={`/games/${game.id}`}
      className="flex items-center gap-4 rounded border border-field-800 px-4 py-2.5 text-sm hover:border-field-600 hover:bg-field-800/40"
    >
      <span className="flex flex-1 items-center gap-2">
        <TeamLogo team={gameTeam(game, 'away')} size={22} />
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
        <TeamLogo team={gameTeam(game, 'home')} size={22} />
      </span>

      {minor && <LeagueBadge league="minor" />}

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
  const promotion = useApi(() => window.api.leagues.promotion(seasonId), [seasonId])
  const awards = useApi(() => window.api.awards.season(seasonId), [seasonId])
  const allStar = useApi(() => window.api.allstar.game(seasonId), [seasonId])
  const { run, busy, error, clearError } = useAction()
  const [picking, setPicking] = useState(false)
  const navigate = useNavigate()

  const refresh = (): void => {
    season.reload()
    games.reload()
    standings.reload()
    bracket.reload()
    complete.reload()
    promotion.reload()
    awards.reload()
    allStar.reload()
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

  const table = standings.data ?? []
  const tableOf = (league: League): TeamStanding[] => table.filter((r) => r.league === league)
  const twoLeagues = LEAGUES.every((l) => tableOf(l).length > 0)
  const spots = twoLeagues ? promotionSpots(tableOf('major').length, tableOf('minor').length) : 0
  const bracketLeague: League = tableOf('major').length > 0 ? 'major' : 'minor'
  const isMinorGame = (g: GameWithTeams): boolean =>
    twoLeagues && table.find((r) => r.team_id === g.home_team_id)?.league === 'minor'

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
              {season.data.my_team_id ? (
                <Link
                  to={`/seasons/${seasonId}/my-team`}
                  className="rounded border border-star bg-star px-3 py-1.5 text-sm font-semibold text-field-950 transition-colors hover:bg-star/85"
                >
                  ★ My Team
                </Link>
              ) : (
                <button
                  onClick={() => setPicking(true)}
                  className="rounded border border-star/50 px-3 py-1.5 text-sm font-medium text-star transition-colors hover:bg-star/10"
                >
                  ★ Pick your team
                </button>
              )}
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

      {picking && (
        <TeamPicker
          seasonId={seasonId}
          current={season.data.my_team_id}
          onClose={() => setPicking(false)}
          onPicked={() => navigate(`/seasons/${seasonId}/my-team`)}
        />
      )}

      {status === 'setup' ? (
        <SeasonSetup seasonId={seasonId} onStarted={refresh} />
      ) : (
        <div className="space-y-8">
          {status === 'complete' && (awards.data?.length || allStar.data) ? (
            <section className="space-y-4">
              <h2 className="text-xs uppercase tracking-widest text-chalk/40">Season honours</h2>
              {awards.data && <AwardsCard awards={awards.data} title="Season awards" />}
              {allStar.data && <AllStarCard game={allStar.data} />}
            </section>
          ) : status !== 'complete' ? (
            <p className="text-xs text-chalk/40">
              ⭐ Once the champion is crowned, the season&apos;s best performers and most improved players meet in the
              All-Star Game, and the season awards are handed out.
            </p>
          ) : null}

          <section>
            <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Standings</h2>
            <div className="space-y-4">
              {LEAGUES.filter((l) => tableOf(l).length > 0).map((league) => (
                <div key={league}>
                  <StandingsBoard
                    table={tableOf(league)}
                    league={league}
                    spots={spots}
                    playoffLeague={bracketLeague}
                    highlightTeamId={season.data?.my_team_id}
                    title={twoLeagues}
                    onTeamClick={(teamId) => navigate(`/teams/${teamId}`)}
                  />
                </div>
              ))}
              {promotion.data && promotion.data.spots > 0 && <PromotionCard plan={promotion.data} />}
            </div>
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
                        <GameRow key={g.id} game={g} minor={isMinorGame(g)} />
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
