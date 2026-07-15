import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { GameState, LineupSlot, OutcomeKind, Pitch, PitchKind } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { OUTCOME_LIST, OUTCOMES, fieldersFor, notation } from '@shared/engine/outcomes'
import { applyOutcome, rulesFor } from '@shared/engine/state'
import type { SimPA } from '@shared/engine/simulate'
import BoxScoreView from '../components/BoxScoreView'
import Diamond from '../components/Diamond'
import LineupEditor from '../components/LineupEditor'
import { Banner, Button, Card, Empty, Loading, PageHeader, TeamDot } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

/** The count and the pitches thrown in the plate appearance currently being scored. */
interface LiveCount {
  pitches: Pitch[]
  balls: number
  strikes: number
}

const EMPTY_COUNT: LiveCount = { pitches: [], balls: 0, strikes: 0 }

function ScoreBoard({
  state,
  awayName,
  homeName,
  awayColor,
  homeColor
}: {
  state: GameState
  awayName: string
  homeName: string
  awayColor: string
  homeColor: string
}): JSX.Element {
  const batting = state.half === 'top' ? 'away' : 'home'

  return (
    <Card className="flex items-center justify-between px-6 py-4">
      <div className="flex items-center gap-6">
        {(
          [
            ['away', awayName, awayColor, state.awayScore],
            ['home', homeName, homeColor, state.homeScore]
          ] as const
        ).map(([side, name, color, score]) => (
          <div
            key={side}
            className={`flex items-center gap-2 ${
              batting === side && !state.isOver ? '' : 'opacity-50'
            }`}
          >
            <TeamDot color={color} />
            <span className="text-sm">{name}</span>
            <span className="font-score text-2xl">{score}</span>
          </div>
        ))}
      </div>

      <div className="text-right">
        {state.isOver ? (
          <span className="font-score text-sm text-clay">FINAL</span>
        ) : (
          <>
            <p className="font-score text-sm">
              {state.half === 'top' ? '▲' : '▼'} {state.inning}
            </p>
            <p className="text-xs text-chalk/40">{state.half === 'top' ? 'Top' : 'Bottom'}</p>
          </>
        )}
      </div>
    </Card>
  )
}

export default function GamePage(): JSX.Element {
  const { gameId: param } = useParams()
  const gameId = Number(param)

  const game = useApi(() => window.api.games.get(gameId), [gameId])
  const lineups = useApi(() => window.api.games.lineups(gameId), [gameId])
  const state = useApi(() => window.api.games.state(gameId), [gameId])
  const box = useApi(() => window.api.games.box(gameId), [gameId])
  const feed = useApi(() => window.api.games.playByPlay(gameId), [gameId])
  const { run, busy, error, clearError } = useAction()

  const [count, setCount] = useState<LiveCount>(EMPTY_COUNT)
  const [fielder, setFielder] = useState<number | null>(null)

  const refresh = (): void => {
    game.reload()
    state.reload()
    box.reload()
    feed.reload()
    setCount(EMPTY_COUNT)
    setFielder(null)
  }

  if (game.loading || lineups.loading || state.loading) return <Loading />
  if (!game.data) return <Empty>That game no longer exists.</Empty>

  const g = game.data
  const away = lineups.data?.away ?? []
  const home = lineups.data?.home ?? []
  const ready = away.length === 9 && home.length === 9

  // ---- Before the first pitch: set the lineups. -----------------------------------------
  if (!ready) {
    return (
      <>
        <PageHeader
          title={`${g.away_team_name} at ${g.home_team_name}`}
          subtitle="Set both lineups to start the game."
        />
        <div className="grid gap-4 xl:grid-cols-2">
          <LineupEditor
            gameId={gameId}
            teamId={g.away_team_id}
            teamName={g.away_team_name}
            teamColor={g.away_team_color}
            onSaved={() => {
              lineups.reload()
              refresh()
            }}
          />
          <LineupEditor
            gameId={gameId}
            teamId={g.home_team_id}
            teamName={g.home_team_name}
            teamColor={g.home_team_color}
            onSaved={() => {
              lineups.reload()
              refresh()
            }}
          />
        </div>
      </>
    )
  }

  const s = state.data!
  const rules = rulesFor(g.round_type)

  const battingSide = s.half === 'top' ? 'away' : 'home'
  const batLineup: LineupSlot[] = battingSide === 'away' ? away : home
  const fieldLineup: LineupSlot[] = battingSide === 'away' ? home : away
  const batter = batLineup[s.lineupIdx[battingSide]]
  const onDeck = batLineup[(s.lineupIdx[battingSide] + 1) % 9]
  const pitcher = fieldLineup.find((slot) => slot.position === 1)

  const nameOf = (playerId: number): string =>
    [...away, ...home].find((slot) => slot.player_id === playerId)?.player_name ?? `#${playerId}`

  /**
   * Score a completed plate appearance. This runs the identical engine call the simulator
   * makes, so a hand-scored at-bat lands in the ledger exactly like a simulated one — the
   * only difference is that the pitches came from the buttons instead of the RNG.
   */
  const record = (outcome: OutcomeKind, live: LiveCount, pos: number | null): void => {
    const result = applyOutcome(s, rules, {
      batter: { player_id: batter.player_id, order_slot: batter.batting_order },
      outcome
    })

    const pa: SimPA = {
      inning: result.inning,
      half: result.half,
      batting_team_id: battingSide === 'away' ? g.away_team_id : g.home_team_id,
      batter_id: batter.player_id,
      pitcher_id: pitcher?.player_id ?? null,
      order_slot: batter.batting_order,
      // The count the plate appearance actually ended on, from the pitch buttons.
      balls: live.balls,
      strikes: live.strikes,
      outcome,
      fielders: fieldersFor(outcome, pos),
      rbi: result.rbi,
      outs_before: result.outsBefore,
      outs_recorded: result.outsRecorded,
      runs_scored: result.runs,
      pitches: live.pitches,
      runners: result.events
    }

    void run(async () => {
      await window.api.games.record(gameId, pa)
      refresh()
    })
  }

  /** A pitch that doesn't end the at-bat just moves the count; ball four and strike three do. */
  const pitch = (kind: PitchKind): void => {
    const pitches = [...count.pitches, { seq: count.pitches.length + 1, kind }]

    if (kind === 'ball') {
      const balls = count.balls + 1
      if (balls >= 4) return record('walk', { pitches, balls, strikes: count.strikes }, null)
      return setCount({ pitches, balls, strikes: count.strikes })
    }

    if (kind === 'strike') {
      const strikes = count.strikes + 1
      if (strikes >= 3) return record('strikeout', { pitches, balls: count.balls, strikes }, null)
      return setCount({ pitches, balls: count.balls, strikes })
    }

    // A foul can't be the third strike.
    const strikes = Math.min(2, count.strikes + 1)
    setCount({ pitches, balls: count.balls, strikes })
  }

  const putInPlay = (outcome: OutcomeKind): void => {
    const info = OUTCOMES[outcome]
    const pitches = info.inPlay
      ? [...count.pitches, { seq: count.pitches.length + 1, kind: 'in_play' as const }]
      : count.pitches
    record(outcome, { ...count, pitches }, info.inPlay ? fielder : null)
  }

  const simHalf = (): void =>
    void run(async () => {
      await window.api.games.simHalf(gameId)
      refresh()
    })

  const simGame = (): void =>
    void run(async () => {
      await window.api.games.sim(gameId)
      refresh()
    })

  const undo = (): void =>
    void run(async () => {
      await window.api.games.undo(gameId)
      refresh()
    })

  const reset = (): void =>
    void run(async () => {
      await window.api.games.reset(gameId)
      refresh()
    })

  const groups: { group: 'hit' | 'reach' | 'out'; label: string }[] = [
    { group: 'hit', label: 'Hits' },
    { group: 'reach', label: 'Reached' },
    { group: 'out', label: 'Outs' }
  ]

  return (
    <>
      <PageHeader
        title={`${g.away_team_name} at ${g.home_team_name}`}
        subtitle={
          g.round_type === 'regular'
            ? 'Regular season'
            : g.round_type === 'championship'
              ? 'Championship'
              : 'Semifinal'
        }
        actions={
          <>
            <Link to={`/seasons/${g.season_id}`}>
              <Button>Back to season</Button>
            </Link>
            {!s.isOver && (
              <>
                <Button onClick={simHalf} disabled={busy}>
                  Sim half-inning
                </Button>
                <Button variant="primary" onClick={simGame} disabled={busy}>
                  Sim to final
                </Button>
              </>
            )}
            <Button variant="danger" onClick={reset} disabled={busy}>
              Reset
            </Button>
          </>
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}

      <div className="space-y-4">
        <ScoreBoard
          state={s}
          awayName={g.away_team_name}
          homeName={g.home_team_name}
          awayColor={g.away_team_color}
          homeColor={g.home_team_color}
        />

        {!s.isOver && (
          <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
            <Card className="flex justify-center p-6">
              <Diamond state={s} nameOf={nameOf} />
            </Card>

            <Card className="p-4 md:p-6">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wider text-chalk/40">At bat</p>
                  <p className="mt-0.5 text-lg font-medium">{batter?.player_name}</p>
                  <p className="text-xs text-chalk/40">
                    On deck: {onDeck?.player_name} · Pitching: {pitcher?.player_name ?? '—'}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs uppercase tracking-wider text-chalk/40">Count</p>
                  <p className="font-score text-2xl">
                    {count.balls}–{count.strikes}
                  </p>
                </div>
              </div>

              {/* Big targets — this is the screen you use standing at a field, on a phone. */}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button onClick={() => pitch('ball')} disabled={busy} className="flex-1 py-3">
                  Ball
                </Button>
                <Button onClick={() => pitch('strike')} disabled={busy} className="flex-1 py-3">
                  Strike
                </Button>
                <Button onClick={() => pitch('foul')} disabled={busy} className="flex-1 py-3">
                  Foul
                </Button>
                <Button onClick={undo} disabled={busy} variant="danger" className="py-3">
                  Undo last play
                </Button>
              </div>

              <div className="mt-5">
                <p className="mb-1.5 text-xs uppercase tracking-wider text-chalk/40">
                  Fielded by{' '}
                  <span className="normal-case tracking-normal text-chalk/25">
                    (optional — sets the scorecard notation)
                  </span>
                </p>
                <div className="flex flex-wrap gap-1">
                  {POSITIONS.map((p) => (
                    <button
                      key={p.num}
                      onClick={() => setFielder(fielder === p.num ? null : p.num)}
                      className={`rounded border px-2 py-1 font-score text-xs transition-colors ${
                        fielder === p.num
                          ? 'border-field-600 bg-field-600 text-chalk'
                          : 'border-field-700 text-chalk/50 hover:bg-field-800'
                      }`}
                      title={p.label}
                    >
                      {p.num} {p.code}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {groups.map(({ group, label }) => (
                  <div key={group}>
                    <p className="mb-1.5 text-xs uppercase tracking-wider text-chalk/40">{label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {OUTCOME_LIST.filter((o) => o.group === group).map((o) => (
                        <Button
                          key={o.kind}
                          onClick={() => putInPlay(o.kind)}
                          disabled={busy}
                          variant={group === 'hit' ? 'primary' : 'ghost'}
                        >
                          {o.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {box.data && <BoxScoreView box={box.data} />}

        <section>
          <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Play by play</h2>
          {feed.data?.length === 0 ? (
            <Empty>No plays yet. Score an at-bat, or simulate the game.</Empty>
          ) : (
            <Card className="max-h-96 divide-y divide-field-800 overflow-y-auto">
              {feed.data?.map((play) => (
                <div key={play.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-14 shrink-0 font-score text-xs text-chalk/30">
                    {play.half === 'top' ? '▲' : '▼'} {play.inning}
                  </span>
                  <span className="w-14 shrink-0 font-score text-xs text-chalk/60">
                    {notation(play.outcome, play.fielders)}
                  </span>
                  <span className="flex-1">{play.batter_name}</span>
                  <span className="font-score text-xs text-chalk/40">
                    {play.runs_scored > 0 && (
                      <span className="mr-2 text-clay">
                        {play.runs_scored} {play.runs_scored === 1 ? 'run' : 'runs'}
                      </span>
                    )}
                    {play.rbi > 0 && `${play.rbi} RBI`}
                  </span>
                </div>
              ))}
            </Card>
          )}
        </section>
      </div>
    </>
  )
}
