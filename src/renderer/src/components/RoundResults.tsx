import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { BoxScore, GameWithTeams, HubPlayer, League, RoundResult, StandingZone, TeamStanding } from '@shared/types'
import { LEAGUES } from '@shared/types'
import { standingZone } from '@shared/engine/leagues'
import CountUp from './CountUp'
import StandingsBoard from './StandingsBoard'
import LeagueBadge from './LeagueBadge'
import Sprite from './Sprite'
import TeamLogo, { gameTeam } from './TeamLogo'
import { useApi } from '../lib/useApi'
import { teamTheme, withAlpha } from '../lib/teamTheme'

/**
 * The end-of-round show, in three beats: your result, the scores from around the league, then
 * the table — first as it stood, then sliding into its new order with each team's movement
 * marked. Click, Space or → moves on; Esc closes. With reduced motion everything still shows,
 * it just doesn't move.
 */

type Stage = 'mine' | 'league' | 'table'

export default function RoundResults({
  result,
  myTeamId,
  myLeague,
  spots,
  playoffLeague,
  roster,
  onClose
}: {
  result: RoundResult
  myTeamId: number
  myLeague: League
  spots: number
  playoffLeague: League | null
  /** The user's roster, for portraits of the game's standouts. */
  roster: HubPlayer[]
  onClose: () => void
}): JSX.Element {
  const myGame = result.games.find((g) => g.id === result.my_game_id) ?? null
  const others = result.games.filter((g) => g.id !== result.my_game_id)
  const regular = result.round_type === 'regular'

  const stages = useMemo<Stage[]>(
    () => [...(myGame ? ['mine' as const] : []), ...(others.length ? ['league' as const] : []), ...(regular ? ['table' as const] : [])],
    [myGame, others.length, regular]
  )
  const [at, setAt] = useState(0)
  const stage = stages[at]
  const last = at >= stages.length - 1

  const next = (): void => (last ? onClose() : setAt((i) => i + 1))

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const title =
    result.round_type === 'regular'
      ? `Round ${result.round_no}`
      : result.round_type === 'championship'
        ? 'Championship'
        : 'Semifinals'

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-field-950/[0.985] backdrop-blur-md" onClick={next}>
      <div className="flex items-center justify-between gap-4 border-b border-field-800 px-6 py-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <span className="text-xs uppercase tracking-[0.3em] text-star">{title}</span>
          <span className="text-sm text-chalk/40">
            {stage === 'mine' ? 'Your game' : stage === 'league' ? 'Around the league' : 'The table'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5">
            {stages.map((s, i) => (
              <span key={s} className={`h-1.5 w-6 rounded-full ${i <= at ? 'bg-star' : 'bg-field-700'}`} />
            ))}
          </div>
          <button onClick={onClose} className="rounded border border-field-700 px-3 py-1 text-xs text-chalk/60 hover:bg-field-800">
            Skip
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-start justify-center overflow-y-auto px-4 py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={stage}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.35 }}
            className="w-full max-w-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            {stage === 'mine' && myGame && <MyResult game={myGame} myTeamId={myTeamId} roster={roster} />}
            {stage === 'league' && <Scores games={others} before={result.before} />}
            {stage === 'table' && (
              <TableStage
                before={result.before}
                after={result.after}
                myTeamId={myTeamId}
                myLeague={myLeague}
                spots={spots}
                playoffLeague={playoffLeague}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex justify-center border-t border-field-800 px-6 py-4" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={next}
          className="rounded-lg bg-star px-8 py-2.5 text-sm font-semibold text-field-950 shadow-[0_0_24px_rgb(232_185_49/0.35)] transition hover:brightness-110"
        >
          {last ? 'Continue' : 'Next →'}
        </button>
      </div>
    </div>
  )
}

function MyResult({ game, myTeamId, roster }: { game: GameWithTeams; myTeamId: number; roster: HubPlayer[] }): JSX.Element {
  const box = useApi(() => window.api.games.box(game.id), [game.id])
  const home = game.home_team_id === myTeamId
  const mine = home ? gameTeam(game, 'home') : gameTeam(game, 'away')
  const theirs = home ? gameTeam(game, 'away') : gameTeam(game, 'home')
  const runsFor = home ? game.home_score : game.away_score
  const runsAgainst = home ? game.away_score : game.home_score
  const result = runsFor > runsAgainst ? 'W' : runsFor < runsAgainst ? 'L' : 'T'
  const theme = teamTheme(mine)
  const stamp = { W: 'VICTORY', L: 'DEFEAT', T: 'TIED' }[result]
  const stampTone = { W: 'text-star', L: 'text-releg', T: 'text-chalk/70' }[result]

  return (
    <div
      className="relative overflow-hidden rounded-3xl border border-field-700 p-8 text-center"
      style={{
        background: `radial-gradient(90% 120% at 0% 0%, ${withAlpha(theme.primary, result === 'L' ? 0.2 : 0.45)} 0%, transparent 60%), #0f1a15`
      }}
    >
      <motion.p
        initial={{ scale: 2.4, opacity: 0, rotate: -6 }}
        animate={{ scale: 1, opacity: 1, rotate: -3 }}
        transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.15 }}
        className={`text-5xl font-black tracking-[0.2em] md:text-6xl ${stampTone}`}
        style={{ textShadow: '0 0 30px currentColor' }}
      >
        {stamp}
      </motion.p>

      <div className="mt-8 flex items-center justify-center gap-6 md:gap-12">
        <div className="flex flex-col items-center gap-2">
          <motion.div initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.3 }}>
            <TeamLogo team={mine} size={110} animated />
          </motion.div>
          <span className="font-semibold">{mine.name}</span>
        </div>
        <div className="font-score text-6xl font-bold tabular-nums md:text-7xl">
          <span className={result === 'L' ? 'text-chalk/50' : ''}>
            <CountUp to={runsFor} delay={500} />
          </span>
          <span className="mx-3 text-chalk/25">–</span>
          <span className={result === 'W' ? 'text-chalk/50' : ''}>
            <CountUp to={runsAgainst} delay={500} />
          </span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <motion.div initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.3 }}>
            <TeamLogo team={theirs} size={110} animated />
          </motion.div>
          <span className="font-semibold text-chalk/70">{theirs.name}</span>
        </div>
      </div>
      {game.innings_played > 7 && <p className="mt-3 text-xs text-chalk/40">Final / {game.innings_played} innings</p>}

      {box.data && <Standouts box={box.data} home={home} roster={roster} />}
    </div>
  )
}

/** The best two bats and the arm with the most outs, from the user's side of the box. */
function Standouts({ box, home, roster }: { box: BoxScore; home: boolean; roster: HubPlayer[] }): JSX.Element {
  const side = home ? 'home' : 'away'
  const sprites = new Map(roster.map((p) => [p.id, p.sprite]))
  const bats = [...box.batting[side]]
    .filter((b) => b.h > 0 || b.rbi > 0)
    .sort((a, b) => b.h + b.rbi * 0.8 + b.r * 0.5 - (a.h + a.rbi * 0.8 + a.r * 0.5))
    .slice(0, 2)
  const arm = [...box.pitching[side]].sort((a, b) => b.outs - a.outs)[0]

  const cards = [
    ...bats.map((b) => ({
      id: b.player_id,
      name: b.player_name,
      line: `${b.h}-for-${b.ab}${b.rbi ? `, ${b.rbi} RBI` : ''}${b.r ? `, ${b.r} R` : ''}`
    })),
    ...(arm
      ? [{ id: arm.player_id, name: arm.player_name, line: `${Math.floor(arm.outs / 3)}.${arm.outs % 3} IP, ${arm.r} R, ${arm.k} K` }]
      : [])
  ]
  if (cards.length === 0) return <></>

  return (
    <div className="mt-8">
      <p className="mb-3 text-xs uppercase tracking-[0.25em] text-chalk/40">Standouts</p>
      <div className="flex flex-wrap justify-center gap-3">
        {cards.map((c, i) => (
          <motion.div
            key={`${c.id}-${i}`}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 1.1 + i * 0.12 }}
            className="flex items-center gap-3 rounded-xl border border-field-700 bg-field-900/80 px-4 py-2 text-left"
          >
            <Sprite sprite={sprites.get(c.id) ?? null} name={c.name} size={40} />
            <div>
              <p className="text-sm font-semibold">{c.name}</p>
              <p className="font-score text-xs text-chalk/60">{c.line}</p>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function Scores({ games, before }: { games: GameWithTeams[]; before: TeamStanding[] }): JSX.Element {
  const leagueOf = new Map(before.map((r) => [r.team_id, r.league]))
  const groups = LEAGUES.map((l) => ({ league: l, games: games.filter((g) => (leagueOf.get(g.home_team_id) ?? 'major') === l) })).filter(
    (g) => g.games.length > 0
  )
  let n = 0
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.league}>
          {groups.length > 1 && (
            <div className="mb-2">
              <LeagueBadge league={group.league} long />
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {group.games.map((g) => (
              <ScoreCard key={g.id} game={g} index={n++} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function ScoreCard({ game, index }: { game: GameWithTeams; index: number }): JSX.Element {
  const awayWon = game.away_score > game.home_score
  const homeWon = game.home_score > game.away_score
  const side = (s: 'away' | 'home', won: boolean, score: number): JSX.Element => (
    <div className={`flex items-center gap-3 ${won ? '' : 'opacity-50'}`}>
      <TeamLogo team={gameTeam(game, s)} size={34} />
      <span className={`flex-1 truncate ${won ? 'font-semibold' : ''}`}>
        {s === 'away' ? game.away_team_name : game.home_team_name}
      </span>
      <span className={`font-score text-2xl tabular-nums ${won ? 'font-bold text-chalk' : ''}`}>
        <CountUp to={score} delay={150 + index * 80} duration={600} />
      </span>
      {won && <span className="h-0 w-0 border-y-[5px] border-r-[7px] border-y-transparent border-r-star" aria-label="winner" />}
    </div>
  )
  return (
    <motion.div
      initial={{ opacity: 0, y: 18, rotateX: -40 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ delay: index * 0.08, type: 'spring', stiffness: 220, damping: 22 }}
      className="space-y-2 rounded-xl border border-field-700 bg-field-900/90 p-4"
    >
      {side('away', awayWon, game.away_score)}
      {side('home', homeWon, game.home_score)}
      <p className="text-right text-[10px] uppercase tracking-wider text-chalk/30">
        Final{game.innings_played > 7 ? ` / ${game.innings_played}` : ''}
      </p>
    </motion.div>
  )
}

const ZONE_NEWS: Partial<Record<`${StandingZone}>${StandingZone}`, { text: string; tone: string }>> = {
  'safe>promotion': { text: 'Into the promotion zone!', tone: 'border-promo/60 bg-promo/15 text-promo' },
  'playoff>promotion': { text: 'Into the promotion zone!', tone: 'border-promo/60 bg-promo/15 text-promo' },
  'promotion>safe': { text: 'Slipped out of the promotion places', tone: 'border-releg/50 bg-releg/10 text-releg' },
  'safe>relegation': { text: 'Dropped into the relegation zone', tone: 'border-releg/60 bg-releg/15 text-releg' },
  'playoff>relegation': { text: 'Dropped into the relegation zone', tone: 'border-releg/60 bg-releg/15 text-releg' },
  'relegation>safe': { text: 'Climbed out of the drop zone!', tone: 'border-promo/60 bg-promo/15 text-promo' },
  'relegation>playoff': { text: 'Climbed out of the drop zone!', tone: 'border-promo/60 bg-promo/15 text-promo' },
  'safe>playoff': { text: 'Into a playoff place!', tone: 'border-star/60 bg-star/15 text-star' },
  'playoff>safe': { text: 'Fell out of the playoff places', tone: 'border-releg/50 bg-releg/10 text-releg' }
}

function TableStage({
  before,
  after,
  myTeamId,
  myLeague,
  spots,
  playoffLeague
}: {
  before: TeamStanding[]
  after: TeamStanding[]
  myTeamId: number
  myLeague: League
  spots: number
  playoffLeague: League | null
}): JSX.Element {
  const reduced = useReducedMotion()
  const leagues = LEAGUES.filter((l) => after.some((r) => r.league === l))
  const [league, setLeague] = useState<League>(myLeague)
  // Show the old order first, then let the rows slide.
  const [moved, setMoved] = useState(!!reduced)
  useEffect(() => {
    setMoved(!!reduced)
    if (reduced) return
    const t = setTimeout(() => setMoved(true), 900)
    return () => clearTimeout(t)
  }, [league, reduced])

  const of = (rows: TeamStanding[]): TeamStanding[] => rows.filter((r) => r.league === league)
  const prev = of(before)
  const now = of(after)

  const zoneIn = (rows: TeamStanding[]): StandingZone => {
    const i = rows.findIndex((r) => r.team_id === myTeamId)
    return i < 0 ? 'safe' : standingZone(i, rows.length, league, spots, playoffLeague)
  }
  const news = league === myLeague ? ZONE_NEWS[`${zoneIn(prev)}>${zoneIn(now)}`] : undefined
  const rankBefore = prev.findIndex((r) => r.team_id === myTeamId) + 1
  const rankNow = now.findIndex((r) => r.team_id === myTeamId) + 1

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {leagues.length > 1 ? (
          <div className="flex overflow-hidden rounded-lg border border-field-700">
            {leagues.map((l) => (
              <button
                key={l}
                onClick={() => setLeague(l)}
                className={`px-4 py-1.5 text-sm ${l === league ? 'bg-field-700 text-chalk' : 'text-chalk/50 hover:bg-field-800'}`}
              >
                {l === 'major' ? 'Majors' : 'Minors'}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        {league === myLeague && rankNow > 0 && moved && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm text-chalk/60">
            You: <span className="font-score">{ordinal(rankBefore)}</span> →{' '}
            <span className="font-score font-bold text-chalk">{ordinal(rankNow)}</span>
          </motion.p>
        )}
      </div>

      <AnimatePresence>
        {moved && news && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ delay: 0.7, type: 'spring', stiffness: 300, damping: 18 }}
            className={`rounded-xl border px-4 py-3 text-center text-lg font-bold tracking-wide ${news.tone}`}
          >
            {news.text}
          </motion.div>
        )}
      </AnimatePresence>

      <StandingsBoard
        table={moved ? now : prev}
        previous={moved ? prev : undefined}
        league={league}
        spots={spots}
        playoffLeague={playoffLeague}
        highlightTeamId={myTeamId}
      />
    </div>
  )
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
