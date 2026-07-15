import { Link, useParams } from 'react-router-dom'
import type { DraftTeam, OffseasonState, Player, RosterMove } from '@shared/types'
import { MAX_RELEASES, ROSTER_MAX, ROSTER_MIN } from '@shared/types'
import { averageRating } from '@shared/engine/ratings'
import { classify } from '@shared/engine/generate'
import { Banner, Button, Card, Empty, Loading, PageHeader, TeamDot } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

/** The same overall the Players page shows, so the two can't disagree. */
const overall = (p: Player): number => averageRating(p)

function PlayerLine({ p }: { p: Player }): JSX.Element {
  const kind = classify(p)
  return (
    <>
      <span className="flex-1 truncate">{p.name}</span>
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
          cut goes back into the draft, so you can always get back to {ROSTER_MIN}.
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
                  <TeamDot color={team.color} />
                  {team.team_name}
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
            <TeamDot color={clock.color} />
            <span className="font-medium">{clock.team_name}</span>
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
          <h3 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">
            Recruit pool — {state.pool.length} available
          </h3>
          {state.pool.length === 0 ? (
            <Empty>The pool is empty.</Empty>
          ) : (
            <div className="space-y-0.5">
              {[...state.pool]
                .sort((a, b) => overall(b) - overall(a))
                .map((p) => {
                  // You can't sign back someone you just cut, while anyone else is available.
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
                          your cut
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
                  <TeamDot color={team.color} />
                  <span className="flex-1 truncate">{team.team_name}</span>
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
                <TeamDot color={p.color} />
                {p.team_name}
                <span className={`text-xs ${p.place === 1 ? 'text-clay' : 'text-chalk/30'}`}>
                  {p.label}
                </span>
              </span>
            ))}
          </div>
        </Card>
      )}

      {!s ? (
        season.data.status !== 'complete' ? (
          <Empty>
            The season isn’t finished yet. Play out the playoffs, then come back to run the
            offseason.
          </Empty>
        ) : (
          <Card className="flex items-center justify-between p-6">
            <p className="text-sm text-chalk/60">
              Teams may release up to {MAX_RELEASES} players, then draft from the recruit pool in
              reverse order of finish — the champion picks last.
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
