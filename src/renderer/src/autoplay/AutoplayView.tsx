import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react'
import type { BoxScore, GameState, LineupSlot, SimStep, TeamElement } from '@shared/types'
import { OUTCOMES } from '@shared/engine/outcomes'
import { ELEMENT_INFO } from '@shared/engine/pokemon'
import { buildTimeline, finalCallouts, type Callout, type FxCue, type PlaybackStep, type TeamSide } from '@shared/engine/timeline'
import { useApi } from '@/lib/useApi'
import { Banner, Button, Loading } from '@/components/ui'
import Sprite from '@/components/Sprite'
import { gameTeam } from '@/components/TeamLogo'
import PlayerStatsModal from '@/components/PlayerStatsModal'
import { ConditionsPanel, EffectChip } from '@/components/Effects'
import BroadcastScoreboard from './BroadcastScoreboard'
import LiveField from './LiveField'
import FxLayer, { type FxHandle } from './FxLayer'
import RosterDrawer from './RosterDrawer'
import { ballFx, calloutFx, fieldFx as fieldEffects, screenFx as screenEffects } from './elementFx'

const SPEEDS = [1, 2, 4] as const
type Speed = (typeof SPEEDS)[number]

const NO_TALLY = { away: { h: 0, e: 0 }, home: { h: 0, e: 0 } }

class Stopped extends Error {}

/**
 * Autoplay: the game plays itself out as a broadcast. Each plate appearance is simulated and
 * saved in main (exactly like "Sim to final", one at a time), turned into a timeline of steps,
 * and the steps are played against a local copy of the scoreboard so the score, count, bases
 * and particles all land together. Pausing or leaving loses nothing — every finished plate
 * appearance is already in the book.
 */
export default function AutoplayView({
  gameId,
  onExit,
  finishLabel,
  onFinish
}: {
  gameId: number
  onExit: () => void
  /** Shown once the game is final, when the game was launched from the My Team hub. */
  finishLabel?: string
  onFinish?: () => void
}): JSX.Element {
  const prefersReduced = useReducedMotion()
  const game = useApi(() => window.api.games.get(gameId), [gameId])
  const lineups = useApi(() => window.api.games.lineups(gameId), [gameId])
  const awayId = game.data?.away_team_id
  const homeId = game.data?.home_team_id
  const awayRoster = useApi(() => (awayId ? window.api.teams.roster(awayId) : Promise.resolve([])), [awayId])
  const homeRoster = useApi(() => (homeId ? window.api.teams.roster(homeId) : Promise.resolve([])), [homeId])
  // Asking for them as the game opens is what rolls them, before the first pitch.
  const effects = useApi(() => window.api.effects.game(gameId), [gameId])

  const [display, setDisplay] = useState<GameState | null>(null)
  const [step, setStep] = useState<PlaybackStep | null>(null)
  const [stepKey, setStepKey] = useState(0)
  const [box, setBox] = useState<BoxScore>()
  const [tally, setTally] = useState(NO_TALLY)
  const [ticker, setTicker] = useState<{ key: number; text: string }[]>([])
  const [flash, setFlash] = useState<{ key: number; color: string } | null>(null)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState<Speed>(1)
  const [reduced, setReduced] = useState(false)
  const [finished, setFinished] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [drawer, setDrawer] = useState<TeamSide | null>(null)

  const playingRef = useRef(playing)
  const speedRef = useRef<number>(speed)
  const reducedRef = useRef(reduced)
  const runRef = useRef(0)
  const keyRef = useRef(0)
  const timers = useRef<number[]>([])
  const fieldFx = useRef<FxHandle>(null)
  const screenFx = useRef<FxHandle>(null)
  const [scope, animate] = useAnimate<HTMLDivElement>()

  playingRef.current = playing
  speedRef.current = speed
  reducedRef.current = reduced || !!prefersReduced

  useEffect(() => {
    if (prefersReduced) setReduced(true)
  }, [prefersReduced])

  const g = game.data
  const lu = lineups.data
  const ready = !!g && !!lu

  const elementOf = useCallback(
    (side: TeamSide): TeamElement => (side === 'away' ? g?.away_team_element : g?.home_team_element) ?? 'normal',
    [g]
  )

  // ---- Effects for one cue ----
  const fire = useCallback(
    (cue: FxCue) => {
      const element = elementOf(cue.team)
      const reducedNow = reducedRef.current
      const rate = Math.sqrt(speedRef.current)
      fieldFx.current?.play(fieldEffects(element, cue.kind, cue.tier, cue.at, reducedNow, cue.seq), rate)
      screenFx.current?.play(screenEffects(element, cue.kind, cue.tier, reducedNow), rate)
      if (cue.tier >= 3) setFlash({ key: ++keyRef.current, color: ELEMENT_INFO[element].color })
      if (cue.tier >= 4 && !reducedNow && scope.current) {
        // The shake grows with the tier: a stacked-up run count rattles more than a triple.
        const k = cue.tier >= 6 ? 1.4 : cue.tier >= 5 ? 1 : 0.5
        void animate(
          scope.current,
          { x: [0, -10, 9, -7, 6, -3, 0].map((v) => v * k), y: [0, 4, -5, 3, -2, 1, 0].map((v) => v * k) },
          { duration: cue.tier >= 6 ? 0.7 : 0.5 }
        )
      }
    },
    [elementOf, animate, scope]
  )

  /** A call in pixel letters over the field. */
  const call = useCallback(
    (c: Callout) => fieldFx.current?.play(calloutFx(elementOf(c.team), c), Math.sqrt(speedRef.current)),
    [elementOf]
  )

  // ---- The loop ----
  useEffect(() => {
    if (!ready) return
    const run = ++runRef.current
    const alive = (): boolean => runRef.current === run

    const sleep = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        timers.current.push(window.setTimeout(resolve, ms))
      })

    /** Wait out `ms` of broadcast time: faster at 2x/4x, frozen while paused. */
    const wait = async (ms: number): Promise<void> => {
      let left = ms
      while (left > 0) {
        if (!alive()) throw new Stopped()
        await sleep(40)
        if (playingRef.current) left -= 40 * speedRef.current
      }
      if (!alive()) throw new Stopped()
    }

    const nameOf = (id: number): string =>
      [...lu!.away, ...lu!.home].find((s) => s.player_id === id)?.player_name ?? 'Batter'

    const play = (s: PlaybackStep, res: SimStep): void => {
      const key = ++keyRef.current
      setDisplay(s.state)
      setStep(s)
      setStepKey(key)
      if (s.ball) {
        const offense: TeamSide = res.before.half === 'top' ? 'away' : 'home'
        const defense: TeamSide = offense === 'away' ? 'home' : 'away'
        // The ball runs on broadcast time exactly, so it meets the bat and the glove on cue.
        fieldFx.current?.play(
          ballFx(elementOf(defense), elementOf(offense), s.ball, s.kind === 'pitch', s.duration, reducedRef.current),
          speedRef.current
        )
      }
      if (s.caption) setTicker((t) => [{ key, text: s.caption! }, ...t].slice(0, 8))
      if (s.kind === 'play') {
        const offense: TeamSide = res.before.half === 'top' ? 'away' : 'home'
        const defense: TeamSide = offense === 'away' ? 'home' : 'away'
        if (OUTCOMES[res.pa.outcome].isHit) setTally((t) => ({ ...t, [offense]: { ...t[offense], h: t[offense].h + 1 } }))
        if (res.pa.outcome === 'error') setTally((t) => ({ ...t, [defense]: { ...t[defense], e: t[defense].e + 1 } }))
      }
      const later = (ms: number | undefined, go: () => void): void => {
        const delay = (ms ?? 0) / speedRef.current
        if (delay > 0) timers.current.push(window.setTimeout(() => alive() && go(), delay))
        else go()
      }
      for (const cue of s.fx) later(cue.delay, () => fire(cue))
      for (const c of s.callouts ?? []) later(c.delay, () => call(c))
    }

    void (async () => {
      try {
        // A beat before the first pitch (and React's dev double-mount lands here, harmlessly).
        await wait(400)
        const start = await window.api.games.state(gameId)
        if (!alive()) return
        setDisplay(start)
        while (alive()) {
          // Hold here while paused, before simulating the next plate appearance.
          while (!playingRef.current) {
            await sleep(80)
            if (!alive()) return
          }
          const current = await window.api.games.box(gameId)
          if (!alive()) return
          setBox(current)
          setTally(NO_TALLY)
          if (current.game.status === 'final') {
            setDisplay(await window.api.games.state(gameId))
            setFinished(true)
            return
          }
          const res = await window.api.games.simPA(gameId)
          if (!alive()) return
          for (const s of buildTimeline(res, nameOf)) {
            play(s, res)
            await wait(s.duration)
          }
          if (res.after.isOver) {
            setBox(await window.api.games.box(gameId))
            setTally(NO_TALLY)
            setFinished(true)
            return
          }
        }
      } catch (e) {
        if (e instanceof Stopped) return
        setError(e instanceof Error ? e.message : String(e))
        setPlaying(false)
      }
    })()

    return () => {
      runRef.current++
      timers.current.forEach((t) => window.clearTimeout(t))
      timers.current = []
    }
  }, [ready, gameId, lu, elementOf, fire, call])

  const skipToFinal = async (): Promise<void> => {
    runRef.current++
    try {
      await window.api.games.sim(gameId)
      const [state, finalBox] = await Promise.all([window.api.games.state(gameId), window.api.games.box(gameId)])
      setDisplay(state)
      setStep(null)
      setBox(finalBox)
      setTally(NO_TALLY)
      setFinished(true)
      const winner: TeamSide | null =
        state.awayScore > state.homeScore ? 'away' : state.homeScore > state.awayScore ? 'home' : null
      for (const c of finalCallouts(winner)) {
        if (c.delay) timers.current.push(window.setTimeout(() => call(c), c.delay))
        else call(c)
      }
      if (winner) fire({ kind: 'game_end', team: winner, tier: 6, at: [50, 50] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  if (game.error || lineups.error) return <Banner message={game.error ?? lineups.error ?? ''} />
  if (!g || !lu || !display) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loading />
      </div>
    )
  }

  const offense: TeamSide = display.half === 'top' ? 'away' : 'home'
  const defense: TeamSide = offense === 'away' ? 'home' : 'away'
  const batting = lu[offense]
  const fielding = lu[defense]
  const order = [...batting].sort((a, b) => a.batting_order - b.batting_order)
  const batter = order[display.lineupIdx[offense] % Math.max(1, order.length)]
  const pitcher = fielding.find((s) => s.position === 1)
  const awayColor = ELEMENT_INFO[g.away_team_element].color
  const homeColor = ELEMENT_INFO[g.home_team_element].color
  const colorOf = (side: TeamSide): string => (side === 'away' ? awayColor : homeColor)

  return (
    // On a phone the scoreboard stays pinned and the field comes straight after it, so the two
    // are always on screen together; the controls and the rest follow the field.
    <div ref={scope} className="flex flex-col gap-3">
      <BroadcastScoreboard game={g} state={display} box={box} tally={tally} onTeam={setDrawer} />

      <div className="order-2 flex flex-wrap items-center gap-2 md:order-none">
        <Button variant="primary" onClick={() => setPlaying((p) => !p)} disabled={finished}>
          {playing && !finished ? '❚❚ Pause' : '▶ Play'}
        </Button>
        <div className="flex overflow-hidden rounded border border-field-700">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={`px-2.5 py-1.5 text-sm font-medium ${speed === s ? 'bg-field-600 text-chalk' : 'text-chalk/60 hover:bg-field-800'}`}
            >
              {s}×
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-chalk/60">
          <input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />
          Reduced effects
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button onClick={() => setDrawer('away')}>{g.away_team_name} roster</Button>
          <Button onClick={() => setDrawer('home')}>{g.home_team_name} roster</Button>
          {!finished && <Button onClick={() => void skipToFinal()}>⏭ Skip to final</Button>}
          <Button onClick={onExit}>Exit to scorebook</Button>
          {finished && onFinish && (
            <Button variant="primary" onClick={onFinish}>
              {finishLabel ?? 'Continue'} →
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="order-2 md:order-none">
          <Banner message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      <div className="contents md:grid md:gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="relative order-1 mx-auto w-full max-w-[760px] overflow-hidden rounded-xl border border-field-700 bg-field-950 md:order-none">
          <LiveField
            state={display}
            step={step}
            stepKey={stepKey}
            speed={speed}
            batting={batting}
            fielding={fielding}
            battingColor={colorOf(offense)}
            fieldingColor={colorOf(defense)}
            onPlayer={setSelected}
          />
          <FxLayer ref={fieldFx} pixel={2} className="absolute inset-0 z-30" />
          <AnimatePresence>
            {flash && (
              <motion.div
                key={flash.key}
                className="pointer-events-none absolute inset-0 z-30"
                style={{ background: `radial-gradient(circle, ${flash.color}66, transparent 70%)` }}
                initial={{ opacity: 0.9 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.6 }}
                onAnimationComplete={() => setFlash((f) => (f?.key === flash.key ? null : f))}
              />
            )}
          </AnimatePresence>
          {!playing && !finished && (
            <div className="pointer-events-none absolute left-3 top-3 z-40 rounded bg-black/60 px-2 py-0.5 text-xs font-semibold uppercase tracking-wider">
              Paused
            </div>
          )}
        </div>

        <aside className="order-3 space-y-3 md:order-none">
          <div className="rounded-lg border border-field-700 bg-field-900 p-3">
            <h4 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-chalk/40">At the plate</h4>
            {[
              { label: 'Batting', slot: finished ? undefined : batter, side: offense },
              { label: 'Pitching', slot: finished ? undefined : pitcher, side: defense }
            ].map(({ label, slot, side }) =>
              slot ? (
                <button
                  key={label}
                  type="button"
                  onClick={() => setSelected(slot.player_id)}
                  className="flex w-full items-center gap-2 rounded px-1 py-1 text-left hover:bg-field-800"
                >
                  <Sprite sprite={slot.player_sprite} name={slot.player_name ?? '?'} size={76} />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider" style={{ color: colorOf(side) }}>
                      {label}
                    </div>
                    <div className="truncate text-sm font-medium">{slot.player_name}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {effects.data
                        ?.filter((e) => e.player_id === slot.player_id)
                        .map((e) => <EffectChip key={e.effect} effect={e.effect} duration={e.duration} gameNo={e.game_no} />)}
                    </div>
                  </div>
                </button>
              ) : null
            )}
            {finished && <p className="text-sm text-chalk/60">Game over.</p>}
          </div>
          <div className="rounded-lg border border-field-700 bg-field-900 p-3">
            <h4 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-chalk/40">Play-by-play</h4>
            <ul className="space-y-1 text-sm">
              <AnimatePresence initial={false}>
                {ticker.map((t, i) => (
                  <motion.li
                    key={t.key}
                    layout
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: i === 0 ? 1 : 0.55, x: 0 }}
                    exit={{ opacity: 0 }}
                    className={i === 0 ? 'font-medium' : ''}
                  >
                    {t.text}
                  </motion.li>
                ))}
              </AnimatePresence>
              {ticker.length === 0 && <li className="text-chalk/40">Play ball!</li>}
            </ul>
          </div>
        </aside>
      </div>

      {effects.data && (
        <div className="order-4 md:order-none">
          <ConditionsPanel
            effects={effects.data}
            teams={[
              { id: g.away_team_id, badge: gameTeam(g, 'away') },
              { id: g.home_team_id, badge: gameTeam(g, 'home') }
            ]}
          />
        </div>
      )}

      <FxLayer ref={screenFx} pixel={3} className="fixed inset-0 z-40" />

      <AnimatePresence>
        {drawer && (
          <RosterDrawer
            key={drawer}
            team={gameTeam(g, drawer)}
            lineup={lu[drawer]}
            roster={drawer === 'away' ? awayRoster.data : homeRoster.data}
            currentBatter={finished ? null : batter?.player_id ?? null}
            onPlayer={setSelected}
            onClose={() => setDrawer(null)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {selected !== null && (
          <PlayerStatsModal
            key={selected}
            playerId={selected}
            seasonId={g.season_id}
            box={box}
            team={gameTeam(g, rosterSide(selected, lu, awayRoster.data?.map((p) => p.id)) ?? 'home')}
            onClose={() => setSelected(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

/** Which team a player belongs to, checking lineups first and then the away bench. */
function rosterSide(id: number, lu: { away: LineupSlot[]; home: LineupSlot[] }, awayBench?: number[]): TeamSide | null {
  if (lu.away.some((s) => s.player_id === id)) return 'away'
  if (lu.home.some((s) => s.player_id === id)) return 'home'
  if (awayBench?.includes(id)) return 'away'
  return null
}

