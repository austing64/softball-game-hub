import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import type {
  GameWithTeams,
  Highlight,
  HighlightKind,
  League,
  MyTeamHub,
  RoundResult,
  StandingZone,
  TeamResult,
  TeamStanding
} from '@shared/types'
import { LEAGUES } from '@shared/types'
import { pokemonName } from '@shared/engine/pokemon'
import CountUp from '../components/CountUp'
import LeagueBadge from '../components/LeagueBadge'
import LineupManager from '../components/LineupManager'
import PlayerStatsModal from '../components/PlayerStatsModal'
import RoundResults from '../components/RoundResults'
import Sprite from '../components/Sprite'
import StandingsBoard from '../components/StandingsBoard'
import TeamLogo, { gameTeam, rowTeam, type TeamBadge } from '../components/TeamLogo'
import TeamPicker from '../components/TeamPicker'
import { Banner, Button, Card, Empty, Loading } from '../components/ui'
import { GameRow, PromotionCard } from './SeasonDetail'
import { useAction, useApi } from '../lib/useApi'
import { heroGradient, teamTheme, withAlpha, type TeamTheme } from '../lib/teamTheme'

/**
 * The My Team hub: manager mode for one club. A banner in the club's colours with its record and
 * form, the next game front and centre (watch it, score it, or sim it), and tabs for the overview,
 * the lineup card, the schedule and the league. Every press of "next game" ends with the round's
 * results and the table sliding into its new order.
 */

type Tab = 'overview' | 'lineup' | 'schedule' | 'league'

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'lineup', label: 'Roster & Lineup' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'league', label: 'League' }
]

const ZONE_PILL: Record<StandingZone, { text: string; tone: string } | null> = {
  promotion: { text: '▲ Promotion zone', tone: 'border-promo/60 bg-promo/15 text-promo' },
  relegation: { text: '▼ Relegation zone', tone: 'border-releg/60 bg-releg/15 text-releg' },
  playoff: { text: '★ Playoff place', tone: 'border-star/60 bg-star/15 text-star' },
  safe: null
}

const HIGHLIGHT_ICON: Record<HighlightKind, string> = {
  walkoff: '🎆',
  streak: '🔥',
  shutout: '🧱',
  homer: '💥',
  big_day: '🎯',
  strikeouts: '⚡',
  rbi: '💪',
  blowout: '🌪️'
}

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')

/** `/my-team`: straight to the latest season with a managed club, or the season list to pick one. */
export function MyTeamHome(): JSX.Element {
  const seasons = useApi(() => window.api.seasons.list())
  if (seasons.loading) return <Loading />
  const managed = (seasons.data ?? []).find((s) => s.my_team_id !== null && s.status !== 'setup')
  if (managed) return <Navigate to={`/seasons/${managed.id}/my-team`} replace />
  const active = (seasons.data ?? []).find((s) => s.status !== 'setup' && s.status !== 'complete')
  if (active) return <Navigate to={`/seasons/${active.id}/my-team`} replace />
  return (
    <Empty>
      Manager mode runs one club through a season. Start a season on the{' '}
      <Link to="/seasons" className="text-star underline">
        Seasons
      </Link>{' '}
      page, then pick your team.
    </Empty>
  )
}

export default function MyTeam(): JSX.Element {
  const { seasonId: param } = useParams()
  const seasonId = Number(param)
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()

  const season = useApi(() => window.api.seasons.get(seasonId), [seasonId])
  const managed = season.data?.my_team_id ?? null
  const hub = useApi(
    () => (managed === null ? Promise.resolve(undefined) : window.api.myTeam.hub(seasonId)),
    [seasonId, managed]
  )
  const table = useApi(() => window.api.seasons.standings(seasonId), [seasonId])
  const promotion = useApi(() => window.api.leagues.promotion(seasonId), [seasonId])
  const { run, busy, error, clearError } = useAction()

  const [tab, setTab] = useState<Tab>('overview')
  const [result, setResult] = useState<RoundResult | null>(null)
  const [picking, setPicking] = useState(false)
  const [player, setPlayer] = useState<number | null>(null)

  const reloadAll = (): void => {
    season.reload()
    hub.reload()
    table.reload()
    promotion.reload()
  }

  // Back from a game played by hand: finish the round it belonged to, once.
  const finished = useRef<string | null>(null)
  const finish = search.get('finish')
  useEffect(() => {
    const h = hub.data
    if (!finish || !h || finished.current === finish) return
    finished.current = finish
    setSearch({}, { replace: true })
    const playoffs = h.currentRound === null
    if (!playoffs && h.pendingRound === null) return
    void run(async () => {
      setResult(await window.api.myTeam.playRound(seasonId, false, Number(finish)))
    })
  }, [finish, hub.data, run, seasonId, setSearch])

  if (season.loading) return <Loading />
  if (!season.data) return <Empty>That season no longer exists.</Empty>
  if (season.data.status === 'setup') {
    return (
      <Empty>
        This season hasn&apos;t started yet.{' '}
        <Link to={`/seasons/${seasonId}`} className="text-star underline">
          Set it up
        </Link>{' '}
        first, then pick your team.
      </Empty>
    )
  }

  if (managed === null) {
    return (
      <>
        <PickHero seasonName={season.data.name} onPick={() => setPicking(true)} />
        {picking && (
          <TeamPicker
            seasonId={seasonId}
            current={null}
            onClose={() => setPicking(false)}
            onPicked={() => {
              setPicking(false)
              season.reload()
            }}
          />
        )}
      </>
    )
  }

  if (!hub.data) return hub.error ? <Banner message={hub.error} /> : <Loading />
  const h = hub.data
  const rows = table.data ?? []
  const playoffLeague: League | null = rows.some((r) => r.league === 'major') ? 'major' : 'minor'

  const simulate = (): void =>
    void run(async () => {
      setResult(await window.api.myTeam.playRound(seasonId, true))
    })
  const finishRound = (): void =>
    void run(async () => {
      setResult(await window.api.myTeam.playRound(seasonId, false))
    })
  const launch = (game: GameWithTeams, mode: 'autoplay' | 'scorecard'): void =>
    void run(async () => {
      await window.api.myTeam.prepareGame(game.id)
      navigate(`/games/${game.id}?mode=${mode}&from=myteam`)
    })
  const startPlayoffs = (): void =>
    void run(async () => {
      await window.api.seasons.startPlayoffs(seasonId)
      reloadAll()
    })

  return (
    <>
      <div className="mx-auto max-w-7xl space-y-6">
        {error && <Banner message={error} onDismiss={clearError} />}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Hero hub={h} onSwitch={() => setPicking(true)} />
          <NextGame
            hub={h}
            busy={busy}
            onSimulate={simulate}
            onLaunch={launch}
            onFinishRound={finishRound}
            onStartPlayoffs={startPlayoffs}
            onLineup={() => setTab('lineup')}
          />
        </div>

        <nav className="flex gap-1 overflow-x-auto rounded-xl border border-field-800 bg-field-900/60 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`relative whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                tab === t.key ? 'text-field-950' : 'text-chalk/60 hover:text-chalk'
              }`}
            >
              {tab === t.key && (
                <motion.span layoutId="hub-tab" className="absolute inset-0 rounded-lg bg-star" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />
              )}
              <span className="relative">{t.label}</span>
            </button>
          ))}
        </nav>

        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          {tab === 'overview' && (
            <Overview hub={h} rows={rows} playoffLeague={playoffLeague} onPlayer={setPlayer} />
          )}
          {tab === 'lineup' && <LineupManager hub={h} onSaved={hub.reload} onPlayer={setPlayer} />}
          {tab === 'schedule' && <Schedule hub={h} />}
          {tab === 'league' && (
            <div className="space-y-4">
              {LEAGUES.filter((l) => rows.some((r) => r.league === l)).map((l) => (
                <StandingsBoard
                  key={l}
                  table={rows.filter((r) => r.league === l)}
                  league={l}
                  spots={h.spots}
                  playoffLeague={playoffLeague}
                  highlightTeamId={h.team.id}
                />
              ))}
              {promotion.data && promotion.data.spots > 0 && <PromotionCard plan={promotion.data} />}
              <Link to={`/seasons/${seasonId}`} className="inline-block text-sm text-chalk/50 hover:text-chalk">
                Full season page →
              </Link>
            </div>
          )}
        </motion.div>
      </div>
      {result && (
        <RoundResults
          result={result}
          myTeamId={h.team.id}
          myLeague={h.league}
          spots={h.spots}
          playoffLeague={playoffLeague}
          roster={h.roster}
          onClose={() => {
            setResult(null)
            reloadAll()
          }}
        />
      )}
      {picking && (
        <TeamPicker
          seasonId={seasonId}
          current={h.team.id}
          onClose={() => setPicking(false)}
          onPicked={() => {
            setPicking(false)
            reloadAll()
          }}
        />
      )}
      {player !== null && (
        <PlayerStatsModal playerId={player} seasonId={seasonId} team={h.team} onClose={() => setPlayer(null)} />
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Picking a club
// ---------------------------------------------------------------------------

function PickHero({ seasonName, onPick }: { seasonName: string; onPick: () => void }): JSX.Element {
  return (
    <div
      className="relative mx-auto max-w-3xl overflow-hidden rounded-3xl border border-field-700 px-8 py-16 text-center"
      style={{ background: 'radial-gradient(80% 100% at 50% 0%, rgb(232 185 49 / 0.18) 0%, transparent 70%), #0f1a15' }}
    >
      <p className="text-xs uppercase tracking-[0.35em] text-star">Manager mode · {seasonName}</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight">Take charge of a club</h1>
      <p className="mx-auto mt-3 max-w-xl text-chalk/60">
        Pick one team and run its season: set the batting order, play its games your way, and watch the table move
        after every round. Majors fight to stay up; minors chase promotion.
      </p>
      <button
        onClick={onPick}
        className="mt-8 rounded-xl bg-star px-8 py-3 font-semibold text-field-950 shadow-[0_0_30px_rgb(232_185_49/0.35)] transition hover:brightness-110"
      >
        Choose your club
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// The banner
// ---------------------------------------------------------------------------

function Hero({ hub, onSwitch }: { hub: MyTeamHub; onSwitch: () => void }): JSX.Element {
  const theme = teamTheme(hub.team)
  const s = hub.standing
  const pill = ZONE_PILL[hub.zone]
  const badge: TeamBadge = hub.team
  const played = hub.currentRound === null ? hub.totalRounds : hub.currentRound - 1

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-3xl border border-field-700 p-6 md:p-8"
      style={{ background: heroGradient(theme) }}
    >
      {/* The club's Pokémon, huge and faint, behind everything. */}
      <div className="pointer-events-none absolute -right-10 -top-6 opacity-[0.12] blur-[1px]">
        <TeamLogo team={badge} size={300} ring={false} />
      </div>
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{ backgroundImage: 'repeating-linear-gradient(135deg, #fff 0 1px, transparent 1px 14px)' }}
      />

      <div className="relative flex flex-wrap items-start gap-5">
        <div className="animate-float rounded-full p-1" style={{ boxShadow: `0 0 40px ${withAlpha(theme.primary, 0.55)}` }}>
          <TeamLogo team={badge} size={104} animated />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <LeagueBadge league={hub.league} long />
            <span className="text-xs text-chalk/50">{hub.season.name}</span>
            <button onClick={onSwitch} className="text-xs text-chalk/40 underline-offset-2 hover:text-chalk hover:underline">
              Switch team
            </button>
            <Link to={`/teams/${hub.team.id}`} className="text-xs text-chalk/40 underline-offset-2 hover:text-chalk hover:underline">
              Club story
            </Link>
          </div>
          <h1 className="mt-1 text-3xl font-bold tracking-tight md:text-4xl" style={{ textShadow: '0 2px 20px rgb(0 0 0 / 0.5)' }}>
            {hub.team.name}
          </h1>
          <p className="text-sm" style={{ color: theme.accent }}>
            {pokemonName(hub.team.pokemon)}
          </p>
          {pill && (
            <span className={`mt-2 inline-block rounded-full border px-3 py-0.5 text-xs font-semibold ${pill.tone}`}>{pill.text}</span>
          )}
        </div>
      </div>

      <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Record">
          <CountUp to={s?.w ?? 0} />-<CountUp to={s?.l ?? 0} />
          {s && s.t > 0 && (
            <>
              -<CountUp to={s.t} />
            </>
          )}
        </Stat>
        <Stat label="Position">
          {hub.rank > 0 ? ordinal(hub.rank) : '—'}
          <span className="ml-1 text-sm font-normal text-chalk/40">of {hub.leagueSize}</span>
        </Stat>
        <Stat label="Run diff">
          <span className={s && s.diff > 0 ? 'text-promo' : s && s.diff < 0 ? 'text-releg' : ''}>
            {s && s.diff > 0 ? '+' : ''}
            {s?.diff ?? 0}
          </span>
        </Stat>
        <Stat label="Streak">{s?.streak ?? '—'}</Stat>
      </div>

      <div className="relative mt-5 flex flex-wrap items-center justify-between gap-4">
        <FormStrip form={hub.form} />
        {hub.totalRounds > 0 && (
          <div className="min-w-[180px] flex-1 sm:max-w-[240px]">
            <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wider text-chalk/40">
              <span>Regular season</span>
              <span>
                {played}/{hub.totalRounds}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-black/30">
              <motion.div
                className="h-full rounded-full"
                style={{ background: `linear-gradient(90deg, ${theme.primary}, ${theme.accent})` }}
                initial={{ width: 0 }}
                animate={{ width: `${(played / hub.totalRounds) * 100}%` }}
                transition={{ duration: 1, ease: 'easeOut' }}
              />
            </div>
          </div>
        )}
      </div>
    </motion.section>
  )
}

function Stat({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="rounded-xl border border-white/10 bg-black/25 px-4 py-3 backdrop-blur-sm">
      <p className="text-[10px] uppercase tracking-[0.2em] text-chalk/45">{label}</p>
      <p className="mt-0.5 font-score text-2xl font-bold tabular-nums">{children}</p>
    </div>
  )
}

function FormStrip({ form }: { form: TeamResult[] }): JSX.Element {
  if (form.length === 0) return <p className="text-xs text-chalk/40">No games played yet.</p>
  return (
    <div>
      <p className="mb-1 text-[10px] uppercase tracking-wider text-chalk/40">Last {form.length}</p>
      <div className="flex gap-1">
        {form.map((r, i) => (
          <motion.span
            key={r.game_id}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2 + i * 0.05, type: 'spring', stiffness: 400, damping: 20 }}
            title={`${r.result} ${r.runs_for}-${r.runs_against} ${r.home ? 'vs' : '@'} ${r.opponent.team_name}`}
            className={`flex h-7 w-7 items-center justify-center rounded-md font-score text-xs font-bold ${
              r.result === 'W'
                ? 'bg-promo/85 text-field-950'
                : r.result === 'L'
                  ? 'bg-releg/80 text-chalk'
                  : 'bg-chalk/30 text-field-950'
            }`}
          >
            {r.result}
          </motion.span>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Next game
// ---------------------------------------------------------------------------

function NextGame({
  hub,
  busy,
  onSimulate,
  onLaunch,
  onFinishRound,
  onStartPlayoffs,
  onLineup
}: {
  hub: MyTeamHub
  busy: boolean
  onSimulate: () => void
  onLaunch: (game: GameWithTeams, mode: 'autoplay' | 'scorecard') => void
  onFinishRound: () => void
  onStartPlayoffs: () => void
  onLineup: () => void
}): JSX.Element {
  const g = hub.nextGame
  const status = hub.season.status

  const shell = (children: ReactNode): JSX.Element => (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 }}
      className="relative flex flex-col overflow-hidden rounded-3xl border border-field-700 bg-field-900 p-6"
    >
      {children}
    </motion.section>
  )

  // The team's game is done but the rest of the round isn't: finish it.
  if (hub.pendingRound !== null) {
    return shell(
      <CenterCall
        eyebrow={`Round ${hub.pendingRound}`}
        title="Your game is in the books"
        text="The rest of the round is still to play."
        action={`Finish round ${hub.pendingRound} →`}
        onAction={onFinishRound}
        busy={busy}
      />
    )
  }
  if (hub.bye && hub.currentRound !== null) {
    return shell(
      <CenterCall
        eyebrow={`Round ${hub.currentRound}`}
        title="Bye week"
        text={`${hub.team.name} sit this round out. Sim it and watch the table.`}
        action={`Sim round ${hub.currentRound} →`}
        onAction={onSimulate}
        busy={busy}
      />
    )
  }
  if (!g) {
    if (status === 'regular' && hub.regularSeasonComplete) {
      return shell(
        <CenterCall
          eyebrow="Regular season over"
          title={`Finished ${ordinal(hub.rank)} of ${hub.leagueSize}`}
          text={verdict(hub)}
          action="Start the playoffs →"
          onAction={onStartPlayoffs}
          busy={busy}
        />
      )
    }
    if (status === 'playoffs') {
      return shell(
        <CenterCall
          eyebrow="Playoffs"
          title={hub.zone === 'playoff' ? 'Your run is over' : 'Watching from home'}
          text="Sim the remaining playoff games to crown a champion."
          action="Sim playoff games →"
          onAction={onSimulate}
          busy={busy}
        />
      )
    }
    return shell(
      <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-star">Season complete</p>
        <p className="mt-2 text-2xl font-bold">
          {ordinal(hub.rank)} of {hub.leagueSize}
        </p>
        <p className="mt-1 text-sm text-chalk/60">{verdict(hub)}</p>
        <Link
          to={`/seasons/${hub.season.id}/offseason`}
          className="mt-5 rounded-lg bg-star px-5 py-2 text-sm font-semibold text-field-950"
        >
          On to the offseason →
        </Link>
      </div>
    )
  }

  const home = g.home_team_id === hub.team.id
  const us = gameTeam(g, home ? 'home' : 'away')
  const them = gameTeam(g, home ? 'away' : 'home')
  const themTheme = teamTheme(them)
  const usTheme = teamTheme(us)
  const resume = g.status === 'in_progress'
  const label =
    g.round_type === 'regular'
      ? `Round ${g.round_no} of ${hub.totalRounds}`
      : g.round_type === 'championship'
        ? `Championship · Game ${g.series_game_no ?? 1}`
        : `Semifinal · Game ${g.series_game_no ?? 1}`

  return shell(
    <>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(100deg, ${withAlpha(usTheme.primary, 0.22)} 0%, transparent 45%, transparent 55%, ${withAlpha(themTheme.primary, 0.22)} 100%)`
        }}
      />
      <div className="relative flex items-center justify-between">
        <p className="text-xs uppercase tracking-[0.3em] text-star">Next game</p>
        <p className="text-xs text-chalk/50">{label}</p>
      </div>

      <div className="relative my-5 flex items-center justify-around gap-2">
        <Side team={us} theme={usTheme} caption={home ? 'Home' : 'Away'} />
        <div className="text-center">
          <p className="text-3xl font-black italic tracking-tighter text-chalk/80">VS</p>
          {resume && <p className="mt-1 font-score text-sm">{g.away_score}–{g.home_score}</p>}
        </div>
        <Side team={them} theme={themTheme} caption={home ? 'Away' : 'Home'} />
      </div>

      <div className="relative grid grid-cols-3 gap-2">
        <ModeTile icon="▶" title={resume ? 'Watch' : 'Autoplay'} text="Watch the broadcast" onClick={() => onLaunch(g, 'autoplay')} disabled={busy} accent />
        <ModeTile icon="✎" title="Scorecard" text={resume ? 'Resume scoring' : 'Score every pitch'} onClick={() => onLaunch(g, 'scorecard')} disabled={busy} />
        <ModeTile icon="⚡" title="Simulate" text="Instant result" onClick={onSimulate} disabled={busy} />
      </div>
      <div className="relative mt-3 flex items-center justify-between text-xs text-chalk/40">
        <span>{hub.lineup ? 'Using your saved lineup' : 'Using the automatic lineup'}</span>
        <button onClick={onLineup} className="text-chalk/60 hover:text-chalk">
          Edit lineup →
        </button>
      </div>
    </>
  )
}

function verdict(hub: MyTeamHub): string {
  if (hub.zone === 'promotion') return 'Promotion to the majors!'
  if (hub.zone === 'relegation') return 'Relegated to the minors.'
  if (hub.zone === 'playoff') return 'A playoff place.'
  return hub.spots > 0 ? 'Safe for another season.' : 'Season over.'
}

function Side({ team, theme, caption }: { team: TeamBadge; theme: TeamTheme; caption: string }): JSX.Element {
  return (
    <div className="flex w-32 flex-col items-center text-center">
      <div className="rounded-full" style={{ boxShadow: `0 0 30px ${withAlpha(theme.primary, 0.45)}` }}>
        <TeamLogo team={team} size={84} animated />
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-semibold leading-tight">{team.name}</p>
      <p className="text-[10px] uppercase tracking-wider text-chalk/40">{caption}</p>
    </div>
  )
}

function ModeTile({
  icon,
  title,
  text,
  onClick,
  disabled,
  accent = false
}: {
  icon: string
  title: string
  text: string
  onClick: () => void
  disabled: boolean
  accent?: boolean
}): JSX.Element {
  return (
    <motion.button
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      disabled={disabled}
      className={`flex flex-col items-center rounded-xl border px-2 py-3 text-center transition-colors disabled:opacity-40 ${
        accent
          ? 'border-star bg-star text-field-950 shadow-[0_0_24px_rgb(232_185_49/0.3)] hover:brightness-110'
          : 'border-field-700 bg-field-800/70 hover:border-chalk/30 hover:bg-field-800'
      }`}
    >
      <span className="text-xl leading-none">{icon}</span>
      <span className="mt-1 text-sm font-bold">{title}</span>
      <span className={`text-[10px] ${accent ? 'text-field-950/70' : 'text-chalk/45'}`}>{text}</span>
    </motion.button>
  )
}

function CenterCall({
  eyebrow,
  title,
  text,
  action,
  onAction,
  busy
}: {
  eyebrow: string
  title: string
  text: string
  action: string
  onAction: () => void
  busy: boolean
}): JSX.Element {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
      <p className="text-xs uppercase tracking-[0.3em] text-star">{eyebrow}</p>
      <p className="mt-2 text-2xl font-bold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-chalk/60">{text}</p>
      <button
        onClick={onAction}
        disabled={busy}
        className="mt-5 rounded-lg bg-star px-6 py-2.5 text-sm font-semibold text-field-950 shadow-[0_0_24px_rgb(232_185_49/0.3)] transition hover:brightness-110 disabled:opacity-50"
      >
        {busy ? 'Playing…' : action}
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

function Overview({
  hub,
  rows,
  playoffLeague,
  onPlayer
}: {
  hub: MyTeamHub
  rows: TeamStanding[]
  playoffLeague: League | null
  onPlayer: (id: number) => void
}): JSX.Element {
  const leagues = LEAGUES.filter((l) => rows.some((r) => r.league === l))
  const ordered = [hub.league, ...leagues.filter((l) => l !== hub.league)]
  const recent = [...hub.form].reverse().slice(0, 5)
  const navigate = useNavigate()

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Section title="Team leaders">
          {hub.leaders.length === 0 ? (
            <p className="text-sm text-chalk/40">Leaders appear once games are played.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {hub.leaders.map((l, i) => (
                <motion.button
                  key={l.label}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  whileHover={{ y: -2 }}
                  onClick={() => onPlayer(l.player_id)}
                  className="flex items-center gap-3 rounded-xl border border-field-700 bg-gradient-to-br from-field-800/80 to-field-900 p-3 text-left hover:border-star/40"
                >
                  <Sprite sprite={l.sprite} name={l.player_name} size={44} />
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-star">{l.label}</p>
                    <p className="font-score text-lg font-bold leading-tight">{l.value}</p>
                    <p className="truncate text-xs text-chalk/55">{l.player_name}</p>
                  </div>
                </motion.button>
              ))}
            </div>
          )}
        </Section>

        <Section title="Highlights">
          {hub.highlights.length === 0 ? (
            <p className="text-sm text-chalk/40">Big moments from your games will show up here.</p>
          ) : (
            <div className="space-y-2">
              {hub.highlights.map((hl, i) => (
                <HighlightCard key={`${hl.game_id}-${hl.kind}-${hl.player_id ?? i}`} highlight={hl} index={i} />
              ))}
            </div>
          )}
        </Section>

        <Section title="Recent results">
          {recent.length === 0 ? (
            <p className="text-sm text-chalk/40">No results yet.</p>
          ) : (
            <div className="space-y-1.5">
              {recent.map((r) => (
                <Link
                  key={r.game_id}
                  to={`/games/${r.game_id}`}
                  className="flex items-center gap-3 rounded-lg border border-field-800 px-3 py-2 text-sm hover:border-field-600 hover:bg-field-800/40"
                >
                  <span
                    className={`w-6 text-center font-score font-bold ${
                      r.result === 'W' ? 'text-promo' : r.result === 'L' ? 'text-releg' : 'text-chalk/50'
                    }`}
                  >
                    {r.result}
                  </span>
                  <span className="font-score tabular-nums">
                    {r.runs_for}–{r.runs_against}
                  </span>
                  <span className="text-chalk/40">{r.home ? 'vs' : '@'}</span>
                  <TeamLogo team={rowTeam(r.opponent)} size={22} />
                  <span className="flex-1 truncate">{r.opponent.team_name}</span>
                  <span className="text-xs text-chalk/30">
                    {r.round_type === 'regular' ? `Rd ${r.round_no}` : r.round_type === 'championship' ? 'Final' : 'Semi'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Section>
      </div>

      <div className="space-y-4">
        {ordered.map((l) => (
          <StandingsBoard
            key={l}
            table={rows.filter((r) => r.league === l)}
            league={l}
            spots={hub.spots}
            playoffLeague={playoffLeague}
            highlightTeamId={hub.team.id}
            compact
            onTeamClick={(teamId) => navigate(`/teams/${teamId}`)}
          />
        ))}
        {hub.upcoming.length > 0 && (
          <Section title="Coming up">
            <div className="space-y-1.5">
              {hub.upcoming.map((g) => {
                const home = g.home_team_id === hub.team.id
                return (
                  <div key={g.id} className="flex items-center gap-3 rounded-lg border border-field-800 px-3 py-2 text-sm">
                    <span className="w-12 text-xs text-chalk/40">
                      {g.round_type === 'regular' ? `Rd ${g.round_no}` : 'Playoff'}
                    </span>
                    <span className="text-chalk/40">{home ? 'vs' : '@'}</span>
                    <TeamLogo team={gameTeam(g, home ? 'away' : 'home')} size={22} />
                    <span className="truncate">{home ? g.away_team_name : g.home_team_name}</span>
                  </div>
                )
              })}
            </div>
          </Section>
        )}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">{title}</h2>
      {children}
    </Card>
  )
}

function HighlightCard({ highlight: hl, index }: { highlight: Highlight; index: number }): JSX.Element {
  const gold = hl.kind === 'walkoff' || hl.kind === 'streak' || hl.kind === 'shutout'
  return (
    <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.05 }}>
      <Link
        to={`/games/${hl.game_id}`}
        className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors hover:bg-field-800/60 ${
          gold ? 'border-star/40 bg-gradient-to-r from-star/10 to-transparent' : 'border-field-800'
        }`}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-field-950 text-xl">
          {hl.sprite !== undefined && hl.player_id ? (
            <Sprite sprite={hl.sprite} name={hl.title} size={36} />
          ) : (
            HIGHLIGHT_ICON[hl.kind]
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <span>{HIGHLIGHT_ICON[hl.kind]}</span>
            <span className="truncate">{hl.title}</span>
          </span>
          <span className="block truncate text-xs text-chalk/50">{hl.detail}</span>
        </span>
        <span className="shrink-0 text-[10px] uppercase tracking-wider text-chalk/30">
          {hl.round_type === 'regular' ? `Rd ${hl.round_no}` : 'Playoffs'}
        </span>
      </Link>
    </motion.div>
  )
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

function Schedule({ hub }: { hub: MyTeamHub }): JSX.Element {
  const finals = hub.schedule.filter((g) => g.status === 'final')
  const wins = finals.filter((g) => (g.home_team_id === hub.team.id ? g.home_score > g.away_score : g.away_score > g.home_score)).length
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-widest text-chalk/40">All games</h2>
        <p className="text-xs text-chalk/40">
          {finals.length} played · {wins} won
        </p>
      </div>
      <div className="space-y-1.5">
        {hub.schedule.map((g) => {
          const mine = g.id === hub.nextGame?.id
          return (
            <div key={g.id} className="flex items-center gap-2">
              <span className={`w-14 shrink-0 text-xs ${mine ? 'font-semibold text-star' : 'text-chalk/30'}`}>
                {g.round_type === 'regular' ? `Rd ${g.round_no}` : g.round_type === 'championship' ? 'Final' : 'Semi'}
              </span>
              <div className={`flex-1 ${mine ? 'rounded ring-1 ring-star/50' : ''}`} style={mine ? ({} as CSSProperties) : undefined}>
                <GameRow game={g} />
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
