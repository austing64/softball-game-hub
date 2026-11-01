import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type {
  AtBatFull,
  GameState,
  GameWithTeams,
  Half,
  LineupSlot,
  OutcomeKind,
  Pitch,
  PitchKind,
  RatingChange
} from '@shared/types'
import { POSITIONS } from '@shared/types'
import { OUTCOME_LIST, OUTCOMES, fieldersFor, notation } from '@shared/engine/outcomes'
import { applyOutcome, lineScore, rulesFor } from '@shared/engine/state'
import { attributeInfo } from '@shared/engine/ratings'
import type { SimPA } from '@shared/engine/simulate'
import BoxScoreView from '../components/BoxScoreView'
import FieldDiamond, { NO_CALLS, callsToAdvance, type RunnerCall } from '../components/FieldDiamond'
import LineupEditor from '../components/LineupEditor'
import Scorecard from '../components/Scorecard'
import Sprite from '../components/Sprite'
import { ConditionsPanel } from '../components/Effects'
import { Banner, Button, Card, Empty, Loading, PageHeader, confirmAction } from '../components/ui'
import TeamLogo, { gameTeam } from '../components/TeamLogo'
import { useAction, useApi } from '../lib/useApi'
import AutoplayView from '@/autoplay/AutoplayView'

/** The count and the pitches thrown in the plate appearance currently being scored. */
interface LiveCount {
  pitches: Pitch[]
  balls: number
  strikes: number
}

const EMPTY_COUNT: LiveCount = { pitches: [], balls: 0, strikes: 0 }

/** One key per outcome, so a whole plate appearance can be scored from the keyboard. */
const OUTCOME_KEYS: Record<OutcomeKind, string> = {
  single: 'H',
  double: 'D',
  triple: 'T',
  homerun: 'R',
  walk: 'W',
  strikeout: 'K',
  groundout: 'G',
  flyout: 'Y',
  lineout: 'L',
  popout: 'P',
  sacfly: 'X',
  error: 'E',
  fielders_choice: 'C'
}

const KEY_TO_OUTCOME = new Map(
  (Object.entries(OUTCOME_KEYS) as [OutcomeKind, string][]).map(([kind, key]) => [key.toLowerCase(), kind])
)

const PITCH_KEYS: Record<string, PitchKind> = { b: 'ball', s: 'strike', f: 'foul' }

function Kbd({ children }: { children: string }): JSX.Element {
  return (
    <kbd className="ml-1.5 rounded border border-chalk/30 px-1 font-score text-[10px] opacity-50">{children}</kbd>
  )
}

/**
 * The line score across the top: runs by inning, then R / H / E, recomputed from the at-bat
 * ledger after every play. The half-inning being played is highlighted and reads 0 until
 * somebody scores, the way a stadium board does.
 */
function LiveLineScore({
  game,
  state,
  atBats,
  innings,
  count
}: {
  game: GameWithTeams
  state: GameState
  atBats: AtBatFull[]
  innings: number
  count: LiveCount
}): JSX.Element {
  const line = lineScore(atBats, Math.max(innings, state.inning))
  const live = !state.isOver
  if (live) {
    const arr = state.half === 'top' ? line.away : line.home
    arr[state.inning - 1] ??= 0
  }

  const totals = (half: Half): { r: number; h: number; e: number } => {
    const own = atBats.filter((ab) => ab.half === half)
    const theirs = atBats.filter((ab) => ab.half !== half)
    return {
      r: own.reduce((n, ab) => n + ab.runs_scored, 0),
      h: own.filter((ab) => OUTCOMES[ab.outcome].isHit).length,
      // Errors belong to the defense: count the ones made while the other team batted.
      e: theirs.filter((ab) => ab.outcome === 'error').length
    }
  }

  const rows: [Half, string, string, (number | null)[]][] = [
    ['top', game.away_team_name, game.away_team_color, line.away],
    ['bottom', game.home_team_name, game.home_team_color, line.home]
  ]

  return (
    <Card className="overflow-x-auto">
      <div className="flex min-w-max items-stretch">
        <table className="flex-1">
          <thead>
            <tr className="border-b border-field-700 text-[11px] uppercase tracking-wider text-chalk/40">
              <th className="px-3 py-1.5 text-left font-medium">
                {state.isOver ? <span className="font-score text-clay">Final</span> : 'Team'}
              </th>
              {line.away.map((_, i) => (
                <th
                  key={i}
                  className={`w-8 px-1 py-1.5 text-center font-medium ${
                    live && state.inning === i + 1 ? 'text-star' : ''
                  }`}
                >
                  {i + 1}
                </th>
              ))}
              <th className="w-9 border-l border-field-700 px-1 py-1.5 text-center font-medium">R</th>
              <th className="w-9 px-1 py-1.5 text-center font-medium">H</th>
              <th className="w-9 px-1 py-1.5 text-center font-medium">E</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-field-800">
            {rows.map(([half, name, color, runs]) => {
              const t = totals(half)
              const batting = live && state.half === half
              return (
                <tr key={half} className={batting ? 'bg-field-800/60' : ''}>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2 text-sm">
                      <TeamLogo team={gameTeam(game, half === 'top' ? 'away' : 'home')} size={24} />
                      <span className={batting ? 'font-semibold' : ''}>{name}</span>
                      {batting && <span className="text-[10px] text-star">{half === 'top' ? '▲' : '▼'}</span>}
                    </span>
                  </td>
                  {runs.map((r, i) => {
                    const current = batting && state.inning === i + 1
                    return (
                      <td
                        key={i}
                        className={`px-1 py-2 text-center font-score text-sm ${
                          current ? 'rounded bg-star/20 font-semibold text-star' : ''
                        }`}
                      >
                        {r === null ? <span className="text-chalk/20">–</span> : r}
                      </td>
                    )
                  })}
                  <td className="border-l border-field-700 px-1 py-2 text-center font-score text-lg font-semibold">
                    {t.r}
                  </td>
                  <td className="px-1 py-2 text-center font-score text-sm">{t.h}</td>
                  <td className="px-1 py-2 text-center font-score text-sm">{t.e}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {live && (
          <div className="flex shrink-0 flex-col justify-center gap-1 border-l border-field-700 px-4 font-score text-xs">
            {(
              [
                ['B', count.balls, 3, 'bg-emerald-500'],
                ['S', count.strikes, 2, 'bg-star'],
                ['O', state.outs, 2, 'bg-clay']
              ] as const
            ).map(([label, n, max, color]) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className="w-3 text-chalk/50">{label}</span>
                {Array.from({ length: max }, (_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full ${i < n ? color : 'border border-chalk/25'}`}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

/** Who got better or worse in this game, and the play that earned it. */
function DevelopmentPanel({ changes }: { changes: RatingChange[] }): JSX.Element {
  const byPlayer = new Map<number, RatingChange[]>()
  for (const c of changes) byPlayer.set(c.player_id, [...(byPlayer.get(c.player_id) ?? []), c])

  return (
    <section>
      <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Player development</h2>
      {changes.length === 0 ? (
        <Empty>Nobody's ratings moved this game.</Empty>
      ) : (
        <Card className="grid gap-px overflow-hidden bg-field-800 sm:grid-cols-2 xl:grid-cols-3">
          {[...byPlayer.values()].map((list) => (
            <div key={list[0].player_id} className="flex items-start gap-3 bg-field-900 px-4 py-3">
              <Sprite sprite={list[0].player_sprite} name={list[0].player_name ?? ''} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{list[0].player_name}</p>
                {list.map((c, i) => (
                  <p key={i} className="text-xs text-chalk/60">
                    <span className={`font-score font-semibold ${c.delta > 0 ? 'text-emerald-400' : 'text-clay'}`}>
                      {c.delta > 0 ? '▲' : '▼'} {attributeInfo(c.attribute).label}
                    </span>{' '}
                    <span className="text-chalk/40">— {c.reason}</span>
                  </p>
                ))}
              </div>
            </div>
          ))}
        </Card>
      )}
    </section>
  )
}

export default function GamePage(): JSX.Element {
  const { gameId: param } = useParams()
  const gameId = Number(param)

  const game = useApi(() => window.api.games.get(gameId), [gameId])
  const lineups = useApi(() => window.api.games.lineups(gameId), [gameId])
  const state = useApi(() => window.api.games.state(gameId), [gameId])
  const atBats = useApi(() => window.api.games.atBats(gameId), [gameId])
  const box = useApi(() => window.api.games.box(gameId), [gameId])
  const feed = useApi(() => window.api.games.playByPlay(gameId), [gameId])
  const development = useApi(() => window.api.games.ratingChanges(gameId), [gameId])
  // Asking for a ready game's buffs and debuffs is what rolls them, before the first pitch.
  const effects = useApi(() => window.api.effects.game(gameId), [gameId])
  const { run, busy, error, clearError } = useAction()

  const [count, setCount] = useState<LiveCount>(EMPTY_COUNT)
  const [fielder, setFielder] = useState<number | null>(null)
  const [calls, setCalls] = useState<[RunnerCall, RunnerCall, RunnerCall]>(NO_CALLS)
  const [cardHalf, setCardHalf] = useState<Half | null>(null)
  // Launched from the My Team hub: it picks the mode, and the way out goes back to the hub,
  // which finishes the round once this game is final.
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const fromHub = params.get('from') === 'myteam'
  const [autoplay, setAutoplay] = useState(params.get('mode') === 'autoplay')

  // Keyboard scoring. The handler is rebuilt every render (it closes over the live state),
  // so the listener just calls whatever the latest one is.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    const listener = (e: KeyboardEvent): void => onKey.current(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const clearPlay = (): void => {
    setCount(EMPTY_COUNT)
    setFielder(null)
    setCalls(NO_CALLS)
  }

  const refresh = (): void => {
    game.reload()
    state.reload()
    atBats.reload()
    box.reload()
    feed.reload()
    development.reload()
    effects.reload()
    clearPlay()
  }

  if (game.loading || lineups.loading || state.loading) return <Loading />
  if (!game.data) return <Empty>That game no longer exists.</Empty>

  const g = game.data
  const hubPath = `/seasons/${g.season_id}/my-team`
  const finishRound = (): void => navigate(`${hubPath}?finish=${g.id}`)
  const finishLabel = g.round_type === 'regular' ? `Finish round ${g.round_no}` : 'Back to My Team'
  const away = lineups.data?.away ?? []
  const home = lineups.data?.home ?? []
  const ready = away.length === 9 && home.length === 9

  // ---- Before the first pitch: set the lineups. -----------------------------------------
  if (!ready) {
    onKey.current = () => undefined
    // One tap to skip the paperwork: both managers' best nine, in a sensible order.
    const autoBoth = (): void =>
      void run(async () => {
        if (away.length !== 9) await window.api.games.autoLineup(gameId, g.away_team_id)
        if (home.length !== 9) await window.api.games.autoLineup(gameId, g.home_team_id)
        lineups.reload()
        refresh()
      })
    return (
      <>
        <PageHeader
          title={`${g.away_team_name} at ${g.home_team_name}`}
          subtitle="Set both lineups to start the game."
          actions={
            <Button variant="primary" onClick={autoBoth} disabled={busy}>
              Auto-fill both &amp; play ball
            </Button>
          }
        />
        {error && <Banner message={error} onDismiss={clearError} />}
        <div className="grid gap-4 xl:grid-cols-2">
          <LineupEditor
            gameId={gameId}
            teamId={g.away_team_id}
            teamName={g.away_team_name}
            teamColor={g.away_team_color}
            team={gameTeam(g, 'away')}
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
            team={gameTeam(g, 'home')}
            onSaved={() => {
              lineups.reload()
              refresh()
            }}
          />
        </div>
      </>
    )
  }

  // ---- Autoplay: the game plays itself out as a broadcast. ------------------------------
  if (autoplay) {
    onKey.current = () => undefined
    return (
      <AutoplayView
        gameId={gameId}
        onExit={() => {
          setAutoplay(false)
          refresh()
        }}
        onFinish={fromHub ? finishRound : undefined}
        finishLabel={finishLabel}
      />
    )
  }

  const s = state.data!
  const rules = rulesFor(g.round_type)
  const plays = atBats.data ?? []

  const battingSide = s.half === 'top' ? 'away' : 'home'
  const batLineup: LineupSlot[] = battingSide === 'away' ? away : home
  const fieldLineup: LineupSlot[] = battingSide === 'away' ? home : away
  const batter = batLineup[s.lineupIdx[battingSide]]
  const onDeck = batLineup[(s.lineupIdx[battingSide] + 1) % 9]
  const pitcher = fieldLineup.find((slot) => slot.position === 1)
  const hasRunners = s.bases.some((b) => b !== null)

  /**
   * Score a completed plate appearance. This runs the identical engine call the simulator
   * makes, so a hand-scored at-bat lands in the ledger exactly like a simulated one — the
   * only difference is that the pitches and runner calls came from taps instead of the RNG.
   */
  const record = (outcome: OutcomeKind, live: LiveCount, pos: number | null): void => {
    if (busy || s.isOver) return
    const result = applyOutcome(s, rules, {
      batter: { player_id: batter.player_id, order_slot: batter.batting_order },
      outcome,
      ...callsToAdvance(calls)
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
    if (busy || s.isOver) return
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

  /** Take back the last pitch of the count in progress. */
  const unPitch = (): void => {
    const pitches = count.pitches.slice(0, -1)
    let balls = 0
    let strikes = 0
    for (const p of pitches) {
      if (p.kind === 'ball') balls++
      else if (p.kind === 'strike' || p.kind === 'foul') strikes = Math.min(2, strikes + 1)
    }
    setCount({ pitches, balls, strikes })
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

  const undo = (): void => {
    if (busy || plays.length === 0) return
    void run(async () => {
      await window.api.games.undo(gameId)
      refresh()
    })
  }

  const reset = (): void => {
    void run(async () => {
      if (!(await confirmAction('Erase every play in this game and start over?', 'Erase plays'))) return
      await window.api.games.reset(gameId)
      refresh()
    })
  }

  onKey.current = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement | null
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return
    if (e.altKey || e.metaKey) return

    if (e.ctrlKey) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
      }
      return
    }

    const key = e.key.toLowerCase()
    if (key === 'backspace') {
      e.preventDefault()
      // Backspace walks back one step at a time: the last pitch first, then the last play.
      if (count.pitches.length > 0) unPitch()
      else undo()
      return
    }
    if (key === 'escape') return clearPlay()
    if (s.isOver) return

    if (PITCH_KEYS[key]) {
      e.preventDefault()
      return pitch(PITCH_KEYS[key])
    }
    if (/^[1-9]$/.test(key)) {
      const pos = Number(key)
      return setFielder(fielder === pos ? null : pos)
    }
    const outcome = KEY_TO_OUTCOME.get(key)
    if (outcome) {
      e.preventDefault()
      putInPlay(outcome)
    }
  }

  const groups: { group: 'hit' | 'reach' | 'out'; label: string }[] = [
    { group: 'hit', label: 'Hit' },
    { group: 'reach', label: 'Reached' },
    { group: 'out', label: 'Out' }
  ]

  const fielderSlot = fielder ? fieldLineup.find((slot) => slot.position === fielder) : undefined
  const fielderPos = fielder ? POSITIONS.find((p) => p.num === fielder) : undefined
  const shownHalf: Half = cardHalf ?? (s.isOver ? 'top' : s.half)
  const shownLineup = shownHalf === 'top' ? away : home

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
            {fromHub ? (
              s.isOver ? (
                <Button variant="primary" onClick={finishRound}>
                  {finishLabel} →
                </Button>
              ) : (
                <Link to={hubPath}>
                  <Button>Back to My Team</Button>
                </Link>
              )
            ) : (
              <Link to={`/seasons/${g.season_id}`}>
                <Button>Back to season</Button>
              </Link>
            )}
            {!s.isOver && (
              <>
                <Button
                  variant="primary"
                  onClick={() => {
                    clearPlay()
                    setAutoplay(true)
                  }}
                  disabled={busy}
                >
                  ▶ Watch autoplay
                </Button>
                <Button onClick={simHalf} disabled={busy}>
                  Sim half-inning
                </Button>
                <Button onClick={simGame} disabled={busy}>
                  Sim to final
                </Button>
              </>
            )}
            <Button variant="danger" onClick={reset} disabled={busy || plays.length === 0}>
              Reset
            </Button>
          </>
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}

      {fromHub && s.isOver && (
        <button
          onClick={finishRound}
          className="mb-4 flex w-full items-center justify-between gap-4 rounded-xl border border-star/40 bg-gradient-to-r from-star/15 via-field-800/60 to-field-900 px-5 py-4 text-left transition hover:border-star/70"
        >
          <span>
            <span className="block text-xs uppercase tracking-widest text-star/80">Game over</span>
            <span className="text-lg font-semibold">See how the rest of the league did</span>
          </span>
          <span className="rounded-lg bg-star px-4 py-2 text-sm font-semibold text-field-950">{finishLabel} →</span>
        </button>
      )}

      <div className="space-y-4">
        <LiveLineScore game={g} state={s} atBats={plays} innings={rules.innings} count={count} />

        {!s.isOver && (
          <div className="grid gap-4 lg:grid-cols-[minmax(340px,560px)_1fr]">
            <Card className="p-3">
              <FieldDiamond
                state={s}
                batter={batter}
                battingLineup={batLineup}
                fieldingLineup={fieldLineup}
                fielder={fielder}
                onFielder={setFielder}
                calls={calls}
                onCalls={setCalls}
                disabled={busy}
              />
              <p className="mt-2 text-center text-[11px] text-chalk/40">
                Tap a fielder for who handled it{hasRunners ? ' · tap a runner to send them or call them out' : ''}
              </p>
            </Card>

            <Card className="p-4 md:p-5">
              <div className="flex items-center gap-3">
                <Sprite sprite={batter?.player_sprite} name={batter?.player_name ?? ''} size={88} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wider text-chalk/40">
                    At bat · #{batter?.batting_order}
                  </p>
                  <p className="truncate text-lg font-medium">{batter?.player_name}</p>
                  <p className="truncate text-xs text-chalk/40">
                    On deck: {onDeck?.player_name} · Pitching: {pitcher?.player_name ?? '—'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-wider text-chalk/40">Count</p>
                  <p className="font-score text-3xl">
                    {count.balls}–{count.strikes}
                  </p>
                </div>
              </div>

              {/* Big targets — this is the screen you use standing at a field, on a phone. */}
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Button onClick={() => pitch('ball')} disabled={busy} className="py-4 text-base">
                  Ball
                  <Kbd>B</Kbd>
                </Button>
                <Button onClick={() => pitch('strike')} disabled={busy} className="py-4 text-base">
                  Strike
                  <Kbd>S</Kbd>
                </Button>
                <Button onClick={() => pitch('foul')} disabled={busy} className="py-4 text-base">
                  Foul
                  <Kbd>F</Kbd>
                </Button>
              </div>
              <p className="mt-1.5 text-[11px] text-chalk/30">
                Ball four and strike three score themselves. Pitches are optional — tap a result any time.
              </p>

              <div className="mt-4 flex min-h-[28px] flex-wrap items-center gap-2 text-xs">
                {fielderPos ? (
                  <button
                    onClick={() => setFielder(null)}
                    className="rounded-full bg-star/20 px-2.5 py-1 text-star hover:bg-star/30"
                  >
                    Fielded by {fielderPos.num} {fielderPos.code}
                    {fielderSlot?.player_name ? ` · ${fielderSlot.player_name}` : ''} ✕
                  </button>
                ) : (
                  <span className="text-chalk/30">No fielder picked (optional, keys 1–9)</span>
                )}
                {calls.some((c) => c !== 'auto') && (
                  <button
                    onClick={() => setCalls(NO_CALLS)}
                    className="rounded-full bg-sky-500/20 px-2.5 py-1 text-sky-300 hover:bg-sky-500/30"
                  >
                    Runner calls set ✕
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-3">
                {groups.map(({ group, label }) => (
                  <div key={group}>
                    <p className="mb-1.5 text-xs uppercase tracking-wider text-chalk/40">{label}</p>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
                      {OUTCOME_LIST.filter((o) => o.group === group).map((o) => (
                        <Button
                          key={o.kind}
                          onClick={() => putInPlay(o.kind)}
                          disabled={busy}
                          variant={group === 'hit' ? 'primary' : 'ghost'}
                          className="flex items-center justify-between py-2.5"
                        >
                          <span>
                            {o.label}
                            {o.inPlay && fielder && (
                              <span className="ml-1 font-score text-[11px] opacity-60">
                                {notation(o.kind, fieldersFor(o.kind, fielder))}
                              </span>
                            )}
                          </span>
                          <Kbd>{OUTCOME_KEYS[o.kind]}</Kbd>
                        </Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-field-800 pt-3">
                <Button onClick={undo} disabled={busy || plays.length === 0} variant="danger">
                  Undo last play <Kbd>⌫</Kbd>
                </Button>
                <span className="text-[11px] text-chalk/30">Esc clears picks · Ctrl+Z undo</span>
              </div>
            </Card>
          </div>
        )}

        {s.isOver && development.data && <DevelopmentPanel changes={development.data} />}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs uppercase tracking-widest text-chalk/40">Scorecard</h2>
            <div className="flex overflow-hidden rounded border border-field-700 text-xs">
              {(
                [
                  ['top', g.away_team_name, g.away_team_color],
                  ['bottom', g.home_team_name, g.home_team_color]
                ] as const
              ).map(([half, name, color]) => (
                <button
                  key={half}
                  onClick={() => setCardHalf(half)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 ${
                    shownHalf === half ? 'bg-field-700 text-chalk' : 'text-chalk/50 hover:bg-field-800'
                  }`}
                >
                  <TeamLogo team={{ ...gameTeam(g, half === 'top' ? 'away' : 'home'), color }} size={18} />
                  {name}
                  {!s.isOver && s.half === half && <span className="text-star">●</span>}
                </button>
              ))}
            </div>
          </div>
          <Scorecard
            atBats={plays}
            half={shownHalf}
            lineup={shownLineup}
            teamName={shownHalf === 'top' ? g.away_team_name : g.home_team_name}
            teamColor={shownHalf === 'top' ? g.away_team_color : g.home_team_color}
            team={gameTeam(g, shownHalf === 'top' ? 'away' : 'home')}
            innings={rules.innings}
            live={
              !s.isOver && s.half === shownHalf && batter
                ? { inning: s.inning, slot: batter.batting_order, pitches: count.pitches }
                : null
            }
          />
        </section>

        {effects.data && (
          <ConditionsPanel
            effects={effects.data}
            teams={[
              { id: g.away_team_id, badge: gameTeam(g, 'away') },
              { id: g.home_team_id, badge: gameTeam(g, 'home') }
            ]}
          />
        )}

        {box.data && <BoxScoreView box={box.data} />}

        <section>
          <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Play by play</h2>
          {feed.data?.length === 0 ? (
            <Empty>No plays yet. Score an at-bat, or simulate the game.</Empty>
          ) : (
            <Card className="max-h-96 divide-y divide-field-800 overflow-y-auto">
              {feed.data?.map((play) => (
                <div key={play.id} className="flex items-center gap-3 px-4 py-1.5 text-sm">
                  <span className="w-10 shrink-0 font-score text-xs text-chalk/30">
                    {play.half === 'top' ? '▲' : '▼'} {play.inning}
                  </span>
                  <Sprite sprite={play.batter_sprite} name={play.batter_name} size={40} />
                  <span className="flex-1 truncate">{play.batter_name}</span>
                  <span className="w-14 shrink-0 font-score text-xs text-chalk/60">
                    {notation(play.outcome, play.fielders)}
                  </span>
                  <span className="w-24 shrink-0 text-right font-score text-xs text-chalk/40">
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
