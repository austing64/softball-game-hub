import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { PlayerStory, StoryEvent, StoryEventKind, StoryGame, StorySeason, StoryTeam } from '@shared/types'
import { LEAGUE_LABEL, POSITIONS } from '@shared/types'
import { AWARD_INFO } from '@shared/engine/awards'
import { ATTRIBUTES, STAR_OVERALL, averageRating } from '@shared/engine/ratings'
import { useApi } from '@/lib/useApi'
import { Button, Card, Empty, Loading, Table, Td } from '@/components/ui'
import LeagueBadge from '@/components/LeagueBadge'
import Sprite, { PlayerBadge } from '@/components/Sprite'
import { CarryingNow } from '@/components/Effects'
import TeamLogo, { rowTeam } from '@/components/TeamLogo'

/**
 * A player's whole story: who they are now, what they've won, how their ratings grew, every
 * season, every turn of their career, and every game they played.
 */

const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')
const ip = (outs: number): string => `${Math.floor(outs / 3)}.${outs % 3}`
const signed = (n: number, digits = 0): string => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(digits)}`
const posCode = (n: number): string => POSITIONS.find((p) => p.num === n)?.code ?? '—'
const storyTeam = (t: StoryTeam): ReturnType<typeof rowTeam> => rowTeam(t)

const EVENT_ICON: Record<StoryEventKind, string> = {
  joined: '✎',
  debut: '⚾',
  released: '✂',
  drafted: '✍',
  promoted: '⬆',
  relegated: '⬇',
  champion: '🏆',
  runner_up: '🥈',
  playoffs: '📋',
  potential: '✧',
  all_star: '★',
  star_lost: '☆',
  allstar_game: '⭐',
  award: '🏅',
  milestone: '🎯',
  feat: '🔥'
}

/** The colour of an event's marker on the timeline. */
const EVENT_TONE: Partial<Record<StoryEventKind, string>> = {
  champion: 'border-star text-star',
  award: 'border-star text-star',
  allstar_game: 'border-star text-star',
  all_star: 'border-star text-star',
  potential: 'border-potential text-potential',
  promoted: 'border-field-600 text-chalk',
  relegated: 'border-clay/60 text-clay',
  released: 'border-clay/60 text-clay',
  star_lost: 'border-chalk/20 text-chalk/50'
}

function Fact({ label, value, hint }: { label: string; value: string | number; hint?: string }): JSX.Element {
  return (
    <div className="rounded border border-field-700 px-3 py-2" title={hint}>
      <p className="font-score text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wider text-chalk/40">{label}</p>
    </div>
  )
}

function Header({ story }: { story: PlayerStory }): JSX.Element {
  const p = story.player
  const now = averageRating(p)
  const debut = averageRating(story.debutRatings)
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start gap-4">
        <Sprite sprite={p.sprite} name={p.name} size={112} className="rounded-lg bg-field-800" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
            <PlayerBadge player={p} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-chalk/60">
            {story.team ? (
              <>
                <TeamLogo team={storyTeam(story.team)} size={20} />
                <span>{story.team.team_name}</span>
                <LeagueBadge league={story.team.league} />
              </>
            ) : (
              <span className="text-chalk/40">Free agent</span>
            )}
            <span className="text-chalk/30">·</span>
            <span>
              {story.seasons.length} {story.seasons.length === 1 ? 'season' : 'seasons'}, {story.games.length} games
            </span>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-1 sm:grid-cols-8 sm:gap-x-4">
            {ATTRIBUTES.map((a) => {
              const d = p[a.key] - story.debutRatings[a.key]
              return (
                <div key={a.key} className="text-center" title={`${a.label}: ${a.short}`}>
                  <p className="font-score text-base font-semibold tabular-nums">{p[a.key]}</p>
                  <p className="truncate text-[9px] uppercase text-chalk/40 sm:text-[10px] sm:tracking-wider">{a.label}</p>
                  <p className={`font-score text-[10px] ${d > 0 ? 'text-emerald-400' : d < 0 ? 'text-clay' : 'text-chalk/20'}`}>
                    {d === 0 ? '—' : signed(d)}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:w-72">
          <Fact label="Overall" value={now.toFixed(2)} />
          <Fact label="At debut" value={debut.toFixed(2)} hint="Overall rating before their first game" />
          <Fact label="Peak" value={story.peakOverall.toFixed(2)} />
          <Fact label="Titles" value={story.titles} />
          <Fact label="All-Star" value={story.allstarSelections} hint="All-Star Game selections" />
          <Fact label="Awards" value={story.awards.length} />
        </div>
      </div>
    </Card>
  )
}

function TrophyCase({ story }: { story: PlayerStory }): JSX.Element | null {
  const items = [
    ...story.seasons
      .filter((s) => s.finish === 'Champion')
      .map((s) => ({ key: `c${s.season_id}`, icon: '🏆', title: 'Champion', sub: `${s.season_name} · ${s.team?.team_name ?? ''}` })),
    ...story.awards.map((a, i) => ({
      key: `a${i}`,
      icon: AWARD_INFO[a.key].icon,
      title: AWARD_INFO[a.key].title,
      sub: `${a.season_name}${a.league === 'minor' ? ' · Minor League' : ''} · ${a.stat}`
    })),
    ...story.seasons
      .filter((s) => s.allstar)
      .map((s) => ({ key: `s${s.season_id}`, icon: '⭐', title: 'All-Star', sub: s.season_name }))
  ]
  if (items.length === 0) return null
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-star">Trophy case</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((t) => (
          <div key={t.key} className="flex items-center gap-3 rounded border border-star/20 bg-star/5 px-3 py-2">
            <span className="text-2xl" aria-hidden>
              {t.icon}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{t.title}</p>
              <p className="truncate text-xs text-chalk/50">{t.sub}</p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

/** Overall rating after every game, with season boundaries and the all-star line. */
function RatingArc({ story }: { story: PlayerStory }): JSX.Element | null {
  const [hover, setHover] = useState<number | null>(null)
  // Drawn at the width it is shown at, so the labels stay readable on a phone.
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [story.games.length > 0])
  const debut = averageRating(story.debutRatings)
  const points = [debut, ...story.games.map((g) => g.overall_after)]
  if (story.games.length === 0) return null

  const W = width
  const H = width < 500 ? 200 : 180
  const pad = { l: 36, r: 12, t: 16, b: 22 }
  const lo = Math.floor(Math.min(...points, STAR_OVERALL) - 0.25)
  const hi = Math.ceil(Math.max(...points, STAR_OVERALL) + 0.25)
  const x = (i: number): number => pad.l + (i / Math.max(points.length - 1, 1)) * (W - pad.l - pad.r)
  const y = (v: number): number => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b)
  const path = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)

  // Where each season's games start (index into points: game i is point i + 1).
  const starts = story.seasons
    .map((s) => ({ s, i: story.games.findIndex((g) => g.season_id === s.season_id) }))
    .filter((b) => b.i >= 0)

  const g = hover !== null && hover > 0 ? story.games[hover - 1] : null
  const onMove = (e: PointerEvent<SVGRectElement>): void => {
    const box = e.currentTarget.getBoundingClientRect()
    const rel = ((e.clientX - box.left) / box.width) * (W - pad.l - pad.r)
    setHover(Math.max(0, Math.min(points.length - 1, Math.round((rel / (W - pad.l - pad.r)) * (points.length - 1)))))
  }

  return (
    <Card className="p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-chalk/70">Overall rating, game by game</h2>
        <p className="font-score text-xs text-chalk/50">
          {hover === null
            ? `${debut.toFixed(2)} → ${averageRating(story.player).toFixed(2)}`
            : g
              ? `Game ${hover} · ${g.home ? 'vs' : 'at'} ${g.opponent.team_name} · ${points[hover].toFixed(2)}`
              : `Debut · ${debut.toFixed(2)}`}
        </p>
      </div>
      <div ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-pan-y" role="img" aria-label="Overall rating after each game">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#f4f1e8" strokeOpacity={0.06} />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="fill-chalk/40 font-score" fontSize={10}>
              {t}
            </text>
          </g>
        ))}
        {starts.map(({ s, i }) => (
          <g key={s.season_id}>
            <line x1={x(i)} x2={x(i)} y1={pad.t - 6} y2={H - pad.b} stroke="#f4f1e8" strokeOpacity={0.15} strokeDasharray="2 3" />
            <text x={x(i) + 4} y={pad.t - 4} className="fill-chalk/50" fontSize={10}>
              {s.season_name}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(STAR_OVERALL)} y2={y(STAR_OVERALL)} stroke="#e8b931" strokeOpacity={0.6} strokeDasharray="5 4" />
        <text x={W - pad.r} y={y(STAR_OVERALL) - 4} textAnchor="end" className="fill-chalk/60" fontSize={10}>
          ★ All-star {STAR_OVERALL}
        </text>
        <path d={path} fill="none" stroke="#6cc4e8" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#f4f1e8" strokeOpacity={0.35} />
            <circle cx={x(hover)} cy={y(points[hover])} r={4.5} fill="#6cc4e8" stroke="#0f1a15" strokeWidth={2} />
          </>
        )}
        <rect
          x={pad.l}
          y={0}
          width={W - pad.l - pad.r}
          height={H}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      </div>
    </Card>
  )
}

function seasonCells(s: { batting: StorySeason['batting']; pitching: StorySeason['pitching'] }): JSX.Element[] {
  const b = s.batting
  const p = s.pitching && s.pitching.outs > 0 ? s.pitching : null
  return [
    <Td key="g">{b?.g ?? p?.g ?? 0}</Td>,
    <Td key="avg">{b && b.ab ? rate(b.avg) : '—'}</Td>,
    <Td key="h">{b?.h ?? 0}</Td>,
    <Td key="hr">{b?.hr ?? 0}</Td>,
    <Td key="rbi">{b?.rbi ?? 0}</Td>,
    <Td key="r">{b?.r ?? 0}</Td>,
    <Td key="ops">{b && b.pa ? rate(b.ops) : '—'}</Td>,
    <Td key="ip">{p ? p.ip.toFixed(1) : '—'}</Td>,
    <Td key="era">{p ? p.era.toFixed(2) : '—'}</Td>,
    <Td key="k">{p ? p.k : '—'}</Td>,
    <Td key="wl">{p ? `${p.w}-${p.l}` : '—'}</Td>
  ]
}

function Seasons({ story }: { story: PlayerStory }): JSX.Element {
  const twoLeagues = new Set(story.seasons.map((s) => s.league)).size > 1
  return (
    <Card>
      <h2 className="px-4 pt-4 text-sm font-semibold uppercase tracking-wider text-chalk/70">Season by season</h2>
      <Table head={['Season', 'Team', 'Finish', 'G', 'AVG', 'H', 'HR', 'RBI', 'R', 'OPS', 'IP', 'ERA', 'K', 'W-L', 'OVR', 'Honours']}>
        {story.seasons.map((s) => (
          <tr key={s.season_id}>
            <Td align="left">
              <Link to={`/seasons/${s.season_id}`} className="hover:underline">
                {s.season_name}
              </Link>
            </Td>
            <Td align="left">
              {s.team ? (
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <TeamLogo team={storyTeam(s.team)} size={18} />
                  {s.team.team_name}
                  {(twoLeagues || s.league === 'minor') && <LeagueBadge league={s.league} />}
                </span>
              ) : (
                '—'
              )}
            </Td>
            <Td align="left" className="whitespace-nowrap text-chalk/60">
              {s.finish ?? (s.status === 'complete' ? '—' : 'In progress')}
            </Td>
            {seasonCells(s)}
            <Td className={s.overall_end > s.overall_start ? 'text-emerald-400' : s.overall_end < s.overall_start ? 'text-clay' : ''}>
              {signed(s.overall_end - s.overall_start, 2)}
            </Td>
            <Td align="left" className="whitespace-nowrap">
              <span className="flex gap-0.5">
                {s.finish === 'Champion' && <span title="Champion">🏆</span>}
                {s.allstar && <span title="All-Star">⭐</span>}
                {s.awards.map((a) => (
                  <span key={a.key} title={`${AWARD_INFO[a.key].title} · ${a.stat}`}>
                    {AWARD_INFO[a.key].icon}
                  </span>
                ))}
              </span>
            </Td>
          </tr>
        ))}
        <tr className="border-t-2 border-field-600 font-semibold">
          <Td align="left">Career</Td>
          <Td align="left">{''}</Td>
          <Td align="left">{story.titles ? `${story.titles}× champion` : ''}</Td>
          {seasonCells(story.career)}
          <Td>{signed(averageRating(story.player) - averageRating(story.debutRatings), 2)}</Td>
          <Td align="left">{''}</Td>
        </tr>
      </Table>
    </Card>
  )
}

function Timeline({ story }: { story: PlayerStory }): JSX.Element {
  const navigate = useNavigate()
  const [all, setAll] = useState(false)
  // Feats and milestones are the bulk of a long career; the big moments always show.
  const minor = (e: StoryEvent): boolean => e.kind === 'feat' || e.kind === 'milestone'
  const minorCount = story.events.filter(minor).length
  const shown = all ? story.events : story.events.filter((e) => !minor(e) || e.title.startsWith('First'))

  const groups: { label: string; events: StoryEvent[] }[] = []
  for (const e of shown) {
    const label = e.season_name ?? 'Before the first pitch'
    if (groups[groups.length - 1]?.label !== label) groups.push({ label, events: [] })
    groups[groups.length - 1].events.push(e)
  }

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-chalk/70">The journey</h2>
        {minorCount > 0 && (
          <Button onClick={() => setAll((v) => !v)} className="text-xs">
            {all ? 'Big moments only' : `Show every feat & milestone (${minorCount})`}
          </Button>
        )}
      </div>
      <ol className="space-y-5">
        {groups.map((grp, gi) => (
          <li key={`${grp.label}-${gi}`}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-chalk/40">{grp.label}</p>
            <ol className="relative ml-3 space-y-3 border-l border-field-700 pl-5">
              {grp.events.map((e, i) => (
                <li key={i} className="relative">
                  <span
                    className={`absolute -left-[34px] flex h-6 w-6 items-center justify-center rounded-full border bg-field-900 text-xs ${
                      EVENT_TONE[e.kind] ?? 'border-field-700 text-chalk/70'
                    }`}
                    aria-hidden
                  >
                    {e.kind === 'award' && e.award ? AWARD_INFO[e.award].icon : EVENT_ICON[e.kind]}
                  </span>
                  <div className="flex flex-wrap items-center gap-x-2">
                    {e.team && <TeamLogo team={storyTeam(e.team)} size={16} />}
                    <span className="text-sm font-medium">{e.title}</span>
                    {e.game_id !== null && (
                      <button
                        type="button"
                        onClick={() => navigate(`/games/${e.game_id}`)}
                        className="text-[11px] text-chalk/40 hover:text-chalk hover:underline"
                      >
                        box score →
                      </button>
                    )}
                  </div>
                  {e.detail && <p className="text-xs text-chalk/50">{e.detail}</p>}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </Card>
  )
}

const ROUND_LABEL: Record<string, string> = { regular: '', semifinal: 'SF', championship: 'Final' }

function GameLog({ story }: { story: PlayerStory }): JSX.Element {
  const seasonIds = [...new Set(story.games.map((g) => g.season_id))]
  const [seasonId, setSeasonId] = useState<number | undefined>(seasonIds[seasonIds.length - 1])
  const games = useMemo(() => story.games.filter((g) => g.season_id === seasonId), [story, seasonId])
  const pitched = games.some((g) => g.outs > 0)
  const name = (id: number): string => story.seasons.find((s) => s.season_id === id)?.season_name ?? `Season ${id}`

  if (story.games.length === 0) return <Empty>No finished games yet.</Empty>

  const line = (g: StoryGame): JSX.Element[] => [
    <Td key="ab">{g.ab}</Td>,
    <Td key="r">{g.r}</Td>,
    <Td key="h" className={g.h >= 3 ? 'text-star' : ''}>{g.h}</Td>,
    <Td key="2b">{g.doubles}</Td>,
    <Td key="3b">{g.triples}</Td>,
    <Td key="hr" className={g.hr > 0 ? 'text-star' : ''}>{g.hr}</Td>,
    <Td key="rbi">{g.rbi}</Td>,
    <Td key="bb">{g.bb}</Td>,
    <Td key="k">{g.k}</Td>
  ]

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-chalk/70">Game log</h2>
        <div className="flex flex-wrap gap-1">
          {seasonIds.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setSeasonId(id)}
              className={`rounded px-2 py-1 text-xs ${id === seasonId ? 'bg-field-700 text-chalk' : 'text-chalk/50 hover:bg-field-800'}`}
            >
              {name(id)}
            </button>
          ))}
        </div>
      </div>
      <Table
        head={[
          '#',
          'Opponent',
          'Result',
          'Pos',
          'AB',
          'R',
          'H',
          '2B',
          '3B',
          'HR',
          'RBI',
          'BB',
          'K',
          ...(pitched ? ['IP', 'H', 'R', 'K', 'Dec'] : []),
          'OVR'
        ]}
      >
        {games.map((g, i) => (
          <tr key={g.game_id} className="hover:bg-field-800/50">
            <Td align="left" className="text-chalk/40">
              {i + 1}
              {ROUND_LABEL[g.round_type] && <span className="ml-1 text-[10px] text-star">{ROUND_LABEL[g.round_type]}</span>}
            </Td>
            <Td align="left">
              <Link to={`/games/${g.game_id}`} className="flex items-center gap-1.5 whitespace-nowrap hover:underline">
                <span className="w-4 text-chalk/40">{g.home ? 'vs' : '@'}</span>
                <TeamLogo team={storyTeam(g.opponent)} size={16} />
                {g.opponent.team_name}
              </Link>
            </Td>
            <Td align="left" className="whitespace-nowrap font-score">
              <span className={g.result === 'W' ? 'text-emerald-400' : g.result === 'L' ? 'text-clay' : ''}>{g.result}</span>{' '}
              {g.team_score}-{g.opp_score}
            </Td>
            <Td>{posCode(g.position)}</Td>
            {line(g)}
            {pitched &&
              (g.outs > 0
                ? [
                    <Td key="ip">{ip(g.outs)}</Td>,
                    <Td key="ph">{g.hits_allowed}</Td>,
                    <Td key="pr">{g.runs_allowed}</Td>,
                    <Td key="pk" className={g.pitch_k >= 8 ? 'text-star' : ''}>{g.pitch_k}</Td>,
                    <Td key="dec">{g.decision ?? ''}</Td>
                  ]
                : [<Td key="ip">{''}</Td>, <Td key="ph">{''}</Td>, <Td key="pr">{''}</Td>, <Td key="pk">{''}</Td>, <Td key="dec">{''}</Td>])}
            <Td className="text-chalk/60">{g.overall_after.toFixed(2)}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function CareerHighs({ story }: { story: PlayerStory }): JSX.Element | null {
  if (story.careerHighs.length === 0) return null
  return (
    <Card className="h-fit p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-chalk/70">Career highs</h2>
      <ul className="space-y-1.5">
        {story.careerHighs.map((h) => (
          <li key={h.label} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-chalk/60">{h.label}</span>
            <Link to={`/games/${h.game_id}`} className="font-score font-semibold hover:underline" title={h.season_name}>
              {h.value}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function PlayerProfile(): JSX.Element {
  const { playerId } = useParams()
  const id = Number(playerId)
  const navigate = useNavigate()
  const story = useApi(() => window.api.history.story(id), [id])

  if (story.loading && !story.data) return <Loading />
  if (story.error) return <Empty>{story.error}</Empty>
  if (!story.data) return <Empty>No such player.</Empty>
  const s = story.data
  const league = s.team?.league

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-chalk/50">
        <button type="button" onClick={() => navigate(-1)} className="hover:text-chalk">
          ← Back
        </button>
        {league && <span className="text-chalk/30">· {LEAGUE_LABEL[league]}</span>}
      </div>
      <Header story={s} />
      <CarryingNow playerId={id} />
      <TrophyCase story={s} />
      <RatingArc story={s} />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Timeline story={s} />
        <CareerHighs story={s} />
      </div>
      {s.seasons.length > 0 && <Seasons story={s} />}
      <GameLog story={s} />
    </div>
  )
}
