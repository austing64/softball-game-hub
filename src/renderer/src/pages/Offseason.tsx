import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type {
  DraftTeam,
  League,
  LeagueMove,
  OffseasonState,
  Player,
  PotentialAward,
  RosterMove
} from '@shared/types'
import { POTENTIAL_STAR_CHANCE } from '@shared/engine/leagues'
import { POTENTIAL_DEVELOPMENT_CHANCE } from '@shared/engine/development'
import { LEAGUE_LABEL, LEAGUES, MAX_RELEASES, ROSTER_MAX, ROSTER_MIN } from '@shared/types'
import { averageRating } from '@shared/engine/ratings'
import { classify } from '@shared/engine/generate'
import { Banner, Button, Card, Empty, Loading, PageHeader } from '../components/ui'
import TeamLogo, { rowTeam } from '../components/TeamLogo'
import LeagueBadge from '../components/LeagueBadge'
import PlayerLink from '../components/PlayerLink'
import Sprite, { PlayerMark } from '../components/Sprite'
import { useAction, useApi } from '../lib/useApi'

/** The same overall the Players page shows, so the two can't disagree. */
const overall = (p: Player): number => averageRating(p)

function PlayerLine({ p }: { p: Player }): JSX.Element {
  const kind = classify(p)
  return (
    <>
      <span className="flex-1 truncate">
        {p.name} <PlayerMark player={p} />
      </span>
      {/* What they are matters more than their rating when you're deciding who to take. */}
      <span
        className={`w-32 truncate text-xs ${
          kind.key === 'balanced' ? 'text-chalk/30' : 'text-chalk/60'
        }`}
        title={kind.blurb}
      >
        {kind.label}
      </span>
      <span className="font-score text-xs text-chalk/50">{overall(p).toFixed(1)}</span>
    </>
  )
}

/** Each promoted team's top performer, and whether they were named a potential star. */
function PotentialAwards({ awards }: { awards: PotentialAward[] }): JSX.Element | null {
  if (awards.length === 0) return null
  const verdict = (a: PotentialAward): JSX.Element => {
    switch (a.outcome) {
      case 'awarded':
        return <span className="font-semibold text-potential">✧ Potential star</span>
      case 'missed':
        return <span className="text-chalk/40">missed the cut</span>
      case 'blocked':
        return (
          <span className="text-chalk/40" title="A team can only carry one star or potential star">
            blocked — already has {a.blocked_by_name ?? 'one'}
          </span>
        )
      default:
        return <span className="text-chalk/40">nobody played</span>
    }
  }
  return (
    <Card className="mb-6 p-4">
      <h3 className="text-xs uppercase tracking-widest text-chalk/40">Potential stars</h3>
      <p className="mb-3 mt-1 text-xs text-chalk/50">
        Each promoted team&apos;s top performer had a {Math.round(POTENTIAL_STAR_CHANCE * 100)}% chance to be named
        a potential star, developing at {Math.round(POTENTIAL_DEVELOPMENT_CHANCE * 100)}% a game instead of
        30%. Teams that already have a star or potential star are passed over.
      </p>
      <div className="space-y-1.5">
        {awards.map((a) => (
          <p key={a.team_id} className="flex items-center gap-2 text-sm">
            <TeamLogo team={rowTeam(a)} size={20} />
            <span className="w-40 truncate text-chalk/60">{a.team_name}</span>
            {a.player_id !== null && (
              <>
                <Sprite sprite={a.player_sprite} name={a.player_name ?? ''} size={28} />
                <PlayerLink id={a.player_id} className="font-medium">
                  {a.player_name}
                </PlayerLink>
                {a.value !== null && (
                  <span className="font-score text-xs text-chalk/40" title="Runs created plus runs saved">
                    {a.value.toFixed(1)} runs
                  </span>
                )}
              </>
            )}
            <span className="ml-auto text-xs">{verdict(a)}</span>
          </p>
        ))}
      </div>
    </Card>
  )
}

/** The teams that changed leagues when this offseason opened. */
function LeagueMoves({ moves }: { moves: LeagueMove[] }): JSX.Element | null {
  if (moves.length === 0) return null
  const side = (to: League, arrow: string, tone: string, title: string): JSX.Element => (
    <div>
      <p className="mb-1.5 text-xs text-chalk/50">{title}</p>
      {moves
        .filter((m) => m.to_league === to)
        .map((m) => (
          <p key={m.team_id} className="flex items-center gap-2 text-sm">
            <span className={tone}>{arrow}</span>
            <TeamLogo team={rowTeam(m)} size={20} />
            {m.team_name}
          </p>
        ))}
    </div>
  )
  return (
    <Card className="mb-6 p-4">
      <h3 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Promotion &amp; relegation</h3>
      <div className="grid gap-4 md:grid-cols-2">
        {side('major', '▲', 'text-field-600', 'Promoted to the Major League')}
        {side('minor', '▼', 'text-clay', 'Relegated to the Minor League')}
      </div>
    </Card>
  )
}

function ReleasePhase({
  state,
  seasonId,
  refresh
}: {
  state: OffseasonState
  seasonId: number
  refresh: () => void
}): JSX.Element {
  const { run, busy } = useAction()
  const rosters = useApi(
    () => Promise.all(state.teams.map((t) => window.api.teams.roster(t.team_id))),
    [state.teams.map((t) => t.team_id).join(','), state.moves.length]
  )

  const release = (teamId: number, playerId: number): void =>
    void run(async () => {
      await window.api.offseason.release(seasonId, teamId, playerId)
      refresh()
    })

  const undo = (playerId: number): void =>
    void run(async () => {
      await window.api.offseason.undoRelease(seasonId, playerId)
      refresh()
    })

  const startDraft = (): void =>
    void run(async () => {
      await window.api.offseason.startDraft(seasonId)
      refresh()
    })

  if (rosters.loading) return <Loading />

  return (
    <>
      <Card className="mb-6 flex items-center justify-between p-4">
        <p className="text-sm text-chalk/60">
          Each team may release up to {MAX_RELEASES} players into the recruit pool. Everyone you
          cut goes back into the draft, so you can always get back to {ROSTER_MIN}. Any club you
          leave alone cuts its {MAX_RELEASES} weakest performers of the season when the draft starts
          — marked <span className="text-clay">auto-cut</span> below. Your own team is never cut for you.
        </p>
        <Button variant="primary" onClick={startDraft} disabled={busy}>
          Start the draft →
        </Button>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {state.teams.map((team, i) => {
          const roster = rosters.data?.[i] ?? []
          const atLimit = team.released.length >= MAX_RELEASES
          return (
            <Card key={team.team_id} className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-medium">
                  <TeamLogo team={rowTeam(team)} size={28} />
                  {team.team_name}
                  <LeagueBadge league={team.league} />
                </h3>
                <span className="font-score text-xs text-chalk/40">
                  {team.size} on roster · {team.released.length}/{MAX_RELEASES} released
                </span>
              </div>

              <div className="space-y-0.5">
                {roster.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-field-800/60"
                  >
                    <PlayerLine p={p} />
                    {team.autoCut.includes(p.id) && (
                      <span className="text-xs uppercase tracking-wider text-clay">auto-cut</span>
                    )}
                    <Button
                      variant="danger"
                      disabled={busy || atLimit}
                      onClick={() => release(team.team_id, p.id)}
                    >
                      Release
                    </Button>
                  </div>
                ))}
              </div>

              {team.released.length > 0 && (
                <div className="mt-3 border-t border-field-800 pt-3">
                  <p className="mb-1 text-xs uppercase tracking-wider text-chalk/40">Released</p>
                  {team.released.map((p) => (
                    <div key={p.id} className="flex items-center gap-2 px-2 py-1 text-sm text-chalk/50">
                      <span className="flex-1 truncate line-through">{p.name}</span>
                      <Button disabled={busy} onClick={() => undo(p.id)}>
                        Undo
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )
        })}
      </div>
    </>
  )
}

function DraftPhase({
  state,
  seasonId,
  refresh
}: {
  state: OffseasonState
  seasonId: number
  refresh: () => void
}): JSX.Element {
  const { run, busy } = useAction()
  const clock = state.teams.find((t) => t.team_id === state.onTheClock)
  // Which pool is on screen. Follows the team on the clock unless you pick one yourself.
  const [chosenPool, setChosenPool] = useState<League | 'unsorted' | null>(null)
  const pool = chosenPool ?? clock?.league ?? 'major'
  const poolOf = (p: Player): League | 'unsorted' => p.league ?? 'unsorted'
  const counts = {
    major: state.pool.filter((p) => poolOf(p) === 'major').length,
    minor: state.pool.filter((p) => poolOf(p) === 'minor').length,
    unsorted: state.pool.filter((p) => poolOf(p) === 'unsorted').length
  }
  const castoffOfClock = new Set(
    state.moves
      .filter((m) => m.kind === 'release' && m.from_team_id === state.onTheClock)
      .map((m) => m.player_id)
  )

  const draft = (playerId: number): void => {
    if (!state.onTheClock) return
    void run(async () => {
      await window.api.offseason.draft(seasonId, state.onTheClock!, playerId)
      refresh()
    })
  }

  const autoPick = (): void =>
    void run(async () => {
      await window.api.offseason.autoPick(seasonId)
      refresh()
    })

  const autoDraft = (): void =>
    void run(async () => {
      await window.api.offseason.autoDraft(seasonId)
      refresh()
    })

  return (
    <>
      <Card className="mb-6 flex items-center justify-between p-4">
        {clock ? (
          <p className="flex items-center gap-2 text-sm">
            <span className="text-chalk/40">Pick {state.nextPick} —</span>
            <TeamLogo team={rowTeam(clock)} size={26} />
            <span className="font-medium">{clock.team_name}</span>
            <LeagueBadge league={clock.league} />
            <span className="text-chalk/40">
              is on the clock
              {clock.mustDraft && (
                <span className="ml-2 text-clay">
                  must draft — {ROSTER_MIN - clock.size} short of a lineup
                </span>
              )}
            </span>
          </p>
        ) : (
          <p className="text-sm text-chalk/50">The draft is finished.</p>
        )}

        <div className="flex gap-2">
          <Button onClick={autoPick} disabled={busy || !clock}>
            Auto-pick
          </Button>
          <Button variant="primary" onClick={autoDraft} disabled={busy || !clock}>
            Auto-draft the rest
          </Button>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs uppercase tracking-widest text-chalk/40">
              Recruit pool — {state.pool.length} available
            </h3>
            {/* Each league drafts from its own pool until that pool runs dry. */}
            <div className="flex overflow-hidden rounded border border-field-700 text-xs">
              {[...LEAGUES, 'unsorted' as const]
                .filter((k) => k !== 'unsorted' || counts.unsorted > 0)
                .map((k) => (
                  <button
                    key={k}
                    onClick={() => setChosenPool(k)}
                    className={`px-3 py-1 ${pool === k ? 'bg-field-700 text-chalk' : 'text-chalk/50 hover:bg-field-800'}`}
                  >
                    {k === 'unsorted' ? 'Unsorted' : LEAGUE_LABEL[k].replace(' League', '')} pool ({counts[k]})
                  </button>
                ))}
            </div>
          </div>
          {state.pool.length === 0 ? (
            <Empty>The pool is empty.</Empty>
          ) : (
            <div className="space-y-0.5">
              {state.pool
                .filter((p) => poolOf(p) === pool)
                .sort((a, b) => overall(b) - overall(a))
                .map((p) => {
                  // You can't sign back someone you just cut while anyone else is available, and
                  // you draft from your own league's pool until it runs dry.
                  const blocked = state.blockedForClock.includes(p.id)
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                        blocked ? 'opacity-40' : 'hover:bg-field-800/60'
                      }`}
                    >
                      <PlayerLine p={p} />
                      {blocked ? (
                        <span className="w-[4.5rem] text-right text-xs text-chalk/30">
                          {castoffOfClock.has(p.id) ? 'your cut' : 'other pool'}
                        </span>
                      ) : (
                        <Button
                          variant="primary"
                          disabled={busy || !clock}
                          onClick={() => draft(p.id)}
                        >
                          Draft
                        </Button>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Draft order</h3>
          <div className="space-y-1">
            {state.teams.map((team) => (
              <div
                key={team.team_id}
                className={`rounded px-3 py-2 text-sm ${
                  team.team_id === state.onTheClock ? 'bg-field-700' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <TeamLogo team={rowTeam(team)} size={20} />
                  <span className="flex-1 truncate">{team.team_name}</span>
                  <LeagueBadge league={team.league} />
                  <span
                    className={`font-score text-xs ${
                      team.size < ROSTER_MIN ? 'text-clay' : 'text-chalk/40'
                    }`}
                  >
                    {team.size}/{ROSTER_MAX}
                  </span>
                </div>
                {team.drafted.length > 0 && (
                  <p className="mt-0.5 pl-4 text-xs text-chalk/40">
                    + {team.drafted.map((p) => p.name).join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  )
}

function MoveLog({ moves }: { moves: RosterMove[] }): JSX.Element {
  if (moves.length === 0) return <Empty>No moves yet.</Empty>

  return (
    <Card className="divide-y divide-field-800">
      {[...moves].reverse().map((m) => (
        <div key={m.id} className="flex items-center gap-3 px-4 py-2 text-sm">
          <span className="w-14 shrink-0 font-score text-xs text-chalk/30">
            {m.kind === 'draft' ? `#${m.pick_no}` : 'CUT'}
          </span>
          <span className="flex-1">{m.player_name}</span>
          <span className="text-xs text-chalk/50">
            {m.kind === 'release' ? (
              <>
                released by <span className="text-chalk/70">{m.from_team_name}</span>
              </>
            ) : (
              <>
                {m.from_team_name ? (
                  <>
                    <span className="text-chalk/40">{m.from_team_name}</span>
                    <span className="mx-1.5 text-chalk/30">→</span>
                  </>
                ) : (
                  <span className="mr-1.5 text-chalk/30">free agent →</span>
                )}
                <span className="text-chalk/70">{m.to_team_name}</span>
              </>
            )}
          </span>
        </div>
      ))}
    </Card>
  )
}

export default function Offseason(): JSX.Element {
  const { seasonId: param } = useParams()
  const seasonId = Number(param)

  const season = useApi(() => window.api.seasons.get(seasonId), [seasonId])
  const state = useApi(() => window.api.offseason.state(seasonId), [seasonId])
  const placement = useApi(() => window.api.offseason.placement(seasonId), [seasonId])
  const { run, busy, error, clearError } = useAction()

  const refresh = (): void => {
    state.reload()
    placement.reload()
  }

  const start = (): void =>
    void run(async () => {
      await window.api.offseason.start(seasonId)
      refresh()
    })

  if (season.loading || state.loading) return <Loading />
  if (!season.data) return <Empty>That season no longer exists.</Empty>

  const s = state.data

  return (
    <>
      <PageHeader
        title={`${season.data.name} — Offseason`}
        subtitle={
          s?.phase === 'release'
            ? 'Cut players into the recruit pool'
            : s?.phase === 'draft'
              ? `Draft in progress — pick ${s.nextPick}`
              : s?.phase === 'done'
                ? 'Complete'
                : 'Not started'
        }
        actions={
          <Link to={`/seasons/${seasonId}`}>
            <Button>Back to season</Button>
          </Link>
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}

      {/* How they finished is what sets the draft order — worst picks first. */}
      {placement.data && placement.data.length > 0 && (
        <Card className="mb-6 p-4">
          <h3 className="mb-2 text-xs uppercase tracking-widest text-chalk/40">Final standing</h3>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            {placement.data.map((p) => (
              <span key={p.team_id} className="flex items-center gap-2 text-sm">
                <span className="font-score text-xs text-chalk/30">{p.place}</span>
                <TeamLogo team={rowTeam(p)} size={20} />
                {p.team_name}
                {placement.data?.some((x) => x.league === 'minor') && <LeagueBadge league={p.league} />}
                <span className={`text-xs ${p.place === 1 ? 'text-clay' : 'text-chalk/30'}`}>
                  {p.label}
                </span>
              </span>
            ))}
          </div>
        </Card>
      )}

      {s && <LeagueMoves moves={s.leagueMoves} />}
      {s && <PotentialAwards awards={s.potentialAwards} />}

      {!s ? (
        season.data.status !== 'complete' ? (
          <Empty>
            The season isn’t finished yet. Play out the playoffs, then come back to run the
            offseason.
          </Empty>
        ) : (
          <Card className="flex items-center justify-between p-6">
            <p className="text-sm text-chalk/60">
              Opening the offseason promotes the minors&apos; best and relegates the majors&apos;
              worst, and grades every player into a major or minor pool. Teams may then release up
              to {MAX_RELEASES} players and draft from their own league&apos;s pool in reverse
              order of finish — the champion picks last.
            </p>
            <Button variant="primary" onClick={start} disabled={busy}>
              Start the offseason
            </Button>
          </Card>
        )
      ) : s.phase === 'release' ? (
        <ReleasePhase state={s} seasonId={seasonId} refresh={refresh} />
      ) : (
        <DraftPhase state={s} seasonId={seasonId} refresh={refresh} />
      )}

      {s && s.moves.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Transactions</h2>
          <MoveLog moves={s.moves} />
        </section>
      )}
    </>
  )
}
