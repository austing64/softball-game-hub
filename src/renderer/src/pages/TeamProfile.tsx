import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { StoryPlayer, TeamStory, TeamStoryEvent, TeamStoryEventKind, TeamStorySeason } from '@shared/types'
import { LEAGUE_LABEL } from '@shared/types'
import { AWARD_INFO } from '@shared/engine/awards'
import { ELEMENT_INFO, pokemonName } from '@shared/engine/pokemon'
import { averageRating } from '@shared/engine/ratings'
import { useApi } from '@/lib/useApi'
import { Button, Card, Empty, Loading, Table, Td } from '@/components/ui'
import LeagueBadge from '@/components/LeagueBadge'
import PlayerLink from '@/components/PlayerLink'
import Sprite, { PlayerMark } from '@/components/Sprite'
import TeamLogo, { rowTeam } from '@/components/TeamLogo'

/**
 * A club's whole story in the open region: what it has won, how every season went, the turns
 * of its history, the players who carried it, and the clubs it has met most.
 */

const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')
const record = (w: number, l: number, t: number): string => `${w}-${l}${t ? `-${t}` : ''}`
const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

const EVENT_ICON: Record<TeamStoryEventKind, string> = {
  founded: '✎',
  first_game: '⚾',
  first_win: '✓',
  champion: '🏆',
  runner_up: '🥈',
  playoffs: '📋',
  season: '📅',
  promoted: '⬆',
  relegated: '⬇',
  award: '🏅',
  mvp: '★',
  allstar: '⭐',
  potential: '✧',
  drafted: '✍',
  released: '✂',
  milestone: '🎯',
  feat: '🔥'
}

const EVENT_TONE: Partial<Record<TeamStoryEventKind, string>> = {
  champion: 'border-star text-star',
  award: 'border-star text-star',
  allstar: 'border-star text-star',
  mvp: 'border-star text-star',
  potential: 'border-potential text-potential',
  promoted: 'border-field-600 text-chalk',
  relegated: 'border-clay/60 text-clay',
  released: 'border-clay/60 text-clay'
}

function Fact({ label, value, hint }: { label: string; value: string | number; hint?: string }): JSX.Element {
  return (
    <div className="rounded border border-field-700 px-3 py-2" title={hint}>
      <p className="font-score text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wider text-chalk/40">{label}</p>
    </div>
  )
}

function Header({ story }: { story: TeamStory }): JSX.Element {
  const t = story.team
  const tot = story.totals
  const gp = tot.w + tot.l + tot.t
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start gap-4">
        <TeamLogo team={t} size={112} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-chalk/60">
            {t.pokemon && <span>{pokemonName(t.pokemon)}</span>}
            <span style={{ color: ELEMENT_INFO[t.element]?.color }}>{ELEMENT_INFO[t.element]?.label} type</span>
            <span className="text-chalk/30">·</span>
            <LeagueBadge league={t.league} long />
            <span className="text-chalk/30">·</span>
            <span>
              {tot.seasons} {tot.seasons === 1 ? 'season' : 'seasons'}
            </span>
          </div>
          {story.seasons.length > 0 && <SeasonStrip seasons={story.seasons} />}
        </div>
        <div className="grid w-full grid-cols-3 gap-2 sm:w-72">
          <Fact label="All-time" value={record(tot.w, tot.l, tot.t)} hint="Regular-season record" />
          <Fact label="Win %" value={gp ? rate((tot.w + tot.t / 2) / gp) : '—'} />
          <Fact label="Titles" value={tot.titles} />
          <Fact label="Playoffs" value={tot.playoffs} hint={`Playoff record ${tot.playoff_w}-${tot.playoff_l}`} />
          <Fact label="Awards" value={tot.awards} hint="Season awards won by the club's players" />
          <Fact label="All-Stars" value={tot.allstars} />
        </div>
      </div>
    </Card>
  )
}

/** One chip per season, coloured by how it ended — the club's history at a glance. */
function SeasonStrip({ seasons }: { seasons: TeamStorySeason[] }): JSX.Element {
  return (
    <div className="mt-3 flex flex-wrap gap-1">
      {seasons.map((s) => {
        const tone =
          s.finish === 'Champion'
            ? 'border-star bg-star/20 text-star'
            : s.finish === 'Runner-up' || s.finish?.startsWith('Lost semifinal')
              ? 'border-field-600 bg-field-700 text-chalk'
              : s.status !== 'complete'
                ? 'border-dashed border-field-600 text-chalk/50'
                : 'border-field-700 text-chalk/50'
        return (
          <Link
            key={s.season_id}
            to={`/seasons/${s.season_id}`}
            title={`${s.season_name}: ${record(s.w, s.l, s.t)}${s.finish ? ` · ${s.finish}` : ''}`}
            className={`rounded border px-1.5 py-0.5 font-score text-[11px] hover:brightness-125 ${tone}`}
          >
            {s.finish === 'Champion' ? '🏆 ' : ''}
            {s.season_name}
            {s.moved === 'promoted' ? ' ⬆' : s.moved === 'relegated' ? ' ⬇' : ''}
          </Link>
        )
      })}
    </div>
  )
}

function TrophyCase({ story }: { story: TeamStory }): JSX.Element | null {
  const items = [
    ...story.seasons
      .filter((s) => s.finish === 'Champion')
      .map((s) => ({ key: `c${s.season_id}`, icon: '🏆', title: 'Champion', sub: `${s.season_name} · ${record(s.w, s.l, s.t)}` })),
    ...story.seasons
      .filter((s) => s.finish === 'Runner-up')
      .map((s) => ({ key: `r${s.season_id}`, icon: '🥈', title: 'Runner-up', sub: s.season_name })),
    ...story.seasons
      .filter((s) => s.moved === 'promoted')
      .map((s) => ({ key: `p${s.season_id}`, icon: '⬆', title: `Promoted from the ${LEAGUE_LABEL.minor}`, sub: s.season_name }))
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

/** Win percentage season by season, as bars, with the .500 line. */
function SeasonArc({ story }: { story: TeamStory }): JSX.Element | null {
  const played = story.seasons.filter((s) => s.gp > 0)
  if (played.length === 0) return null
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-chalk/70">Win percentage, season by season</h2>
      <div className="overflow-x-auto pb-6">
        <div className="relative flex h-32 items-end gap-1.5">
          {played.map((s) => {
          const color =
            s.finish === 'Champion'
              ? 'bg-star'
              : s.finish === 'Runner-up' || s.finish?.startsWith('Lost semifinal')
                ? 'bg-sky-400/80'
                : s.league === 'minor'
                  ? 'bg-field-600'
                  : 'bg-chalk/40'
          return (
            <Link
              key={s.season_id}
              to={`/seasons/${s.season_id}`}
              className="group relative flex h-full w-14 min-w-[28px] shrink flex-col items-center justify-end"
              title={`${s.season_name} · ${record(s.w, s.l, s.t)} (${rate(s.pct)})${s.finish ? ` · ${s.finish}` : ''}`}
            >
              <span className="mb-0.5 font-score text-[10px] text-chalk/50 opacity-0 group-hover:opacity-100">{rate(s.pct)}</span>
              <span className={`w-full rounded-t ${color} group-hover:brightness-125`} style={{ height: `${Math.max(2, s.pct * 100)}%` }} />
              <span className="absolute -bottom-5 max-w-full truncate text-[10px] text-chalk/50">
                {s.moved === 'promoted' ? '⬆' : s.moved === 'relegated' ? '⬇' : ''}
                {s.season_name}
              </span>
            </Link>
          )
          })}
          <div className="pointer-events-none absolute inset-x-0 bottom-1/2 z-10 border-t border-dashed border-chalk/40">
            <span className="absolute right-0 -top-4 font-score text-[10px] text-chalk/50">.500</span>
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-chalk/50">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-star" /> Champion
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-sky-400/80" /> Playoffs
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-chalk/40" /> {LEAGUE_LABEL.major}
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-field-600" /> {LEAGUE_LABEL.minor}
        </span>
      </div>
    </Card>
  )
}

function Who({ p }: { p: StoryPlayer }): JSX.Element {
  return (
    <PlayerLink id={p.player_id} className="inline-flex items-center gap-1.5">
      <Sprite sprite={p.player_sprite} name={p.player_name} size={20} />
      {p.player_name}
    </PlayerLink>
  )
}

function Timeline({ story }: { story: TeamStory }): JSX.Element {
  const navigate = useNavigate()
  const [all, setAll] = useState(false)
  // Feats, milestones and roster churn are the bulk of a long history; the big moments always show.
  const minor = (e: TeamStoryEvent): boolean => e.kind === 'feat' || e.kind === 'milestone' || e.kind === 'drafted' || e.kind === 'released'
  const minorCount = story.events.filter(minor).length
  const shown = all ? story.events : story.events.filter((e) => !minor(e))

  const groups: { label: string; events: TeamStoryEvent[] }[] = []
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
            {all ? 'Big moments only' : `Show every feat & move (${minorCount})`}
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
                    {e.player ? (
                      <Sprite sprite={e.player.player_sprite} name={e.player.player_name} size={18} />
                    ) : (
                      e.opponent && <TeamLogo team={rowTeam(e.opponent)} size={16} />
                    )}
                    {e.player ? (
                      <PlayerLink id={e.player.player_id} className="text-sm font-medium">
                        {e.title}
                      </PlayerLink>
                    ) : (
                      <span className="text-sm font-medium">{e.title}</span>
                    )}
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

function Records({ story }: { story: TeamStory }): JSX.Element | null {
  if (story.records.length === 0) return null
  return (
    <Card className="h-fit p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-chalk/70">Franchise records</h2>
      <ul className="space-y-2">
        {story.records.map((r) => (
          <li key={r.label} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0">
              <span className="block text-chalk/60">{r.label}</span>
              <span className="block truncate text-[11px] text-chalk/40">{r.detail}</span>
            </span>
            <Link
              to={r.game_id !== null ? `/games/${r.game_id}` : `/seasons/${r.season_id}`}
              className="shrink-0 font-score font-semibold hover:underline"
            >
              {r.value}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Leaders({ story }: { story: TeamStory }): JSX.Element | null {
  if (story.leaders.length === 0) return null
  return (
    <Card className="h-fit p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-chalk/70">All-time leaders</h2>
      <div className="space-y-3">
        {story.leaders.map((b) => (
          <div key={b.label}>
            <p className="mb-1 text-[10px] uppercase tracking-wider text-chalk/40">{b.label}</p>
            <ol className="space-y-1">
              {b.leaders.map((p, i) => (
                <li key={p.player_id} className="flex items-center justify-between gap-2 text-sm">
                  <span className={`min-w-0 truncate ${i === 0 ? '' : 'text-chalk/70'}`}>
                    <Who p={p} />
                  </span>
                  <span className="font-score font-semibold tabular-nums">{p.value}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Card>
  )
}

function Seasons({ story }: { story: TeamStory }): JSX.Element {
  const twoLeagues = story.seasons.some((s) => s.twoLeagues)
  return (
    <Card>
      <h2 className="px-4 pt-4 text-sm font-semibold uppercase tracking-wider text-chalk/70">Season by season</h2>
      <Table head={['Season', ...(twoLeagues ? ['League'] : []), 'W-L', 'Pct', 'RS', 'RA', 'Place', 'Finish', 'Top performer', 'Honours']}>
        {story.seasons.map((s) => (
          <tr key={s.season_id}>
            <Td align="left">
              <Link to={`/seasons/${s.season_id}`} className="whitespace-nowrap hover:underline">
                {s.season_name}
              </Link>
            </Td>
            {twoLeagues && (
              <Td align="left">
                <LeagueBadge league={s.league} />
              </Td>
            )}
            <Td>{record(s.w, s.l, s.t)}</Td>
            <Td>{s.gp ? rate(s.pct) : '—'}</Td>
            <Td>{s.rs}</Td>
            <Td>{s.ra}</Td>
            <Td>
              {ordinal(s.rank)}/{s.leagueSize}
            </Td>
            <Td align="left" className="whitespace-nowrap text-chalk/60">
              {s.finish ?? (s.status === 'complete' ? '—' : 'In progress')}
              {s.playoff_w + s.playoff_l > 0 && (
                <span className="ml-1 font-score text-[11px] text-chalk/40">
                  ({s.playoff_w}-{s.playoff_l})
                </span>
              )}
            </Td>
            <Td align="left" className="whitespace-nowrap">
              {s.mvp ? (
                <span title={s.mvp.line}>
                  <Who p={s.mvp} />
                </span>
              ) : (
                '—'
              )}
            </Td>
            <Td align="left" className="whitespace-nowrap">
              <span className="flex gap-0.5">
                {s.finish === 'Champion' && <span title="Champion">🏆</span>}
                {s.moved === 'promoted' && <span title="Promoted">⬆</span>}
                {s.moved === 'relegated' && <span title="Relegated">⬇</span>}
                {s.allstars.length > 0 && (
                  <span title={`All-Stars: ${s.allstars.map((p) => p.player_name).join(', ')}`}>
                    ⭐{s.allstars.length > 1 ? `×${s.allstars.length}` : ''}
                  </span>
                )}
                {s.awards.map((a) => (
                  <span key={`${a.key}-${a.player_id}`} title={`${AWARD_INFO[a.key].title} · ${a.player_name} · ${a.stat}`}>
                    {AWARD_INFO[a.key].icon}
                  </span>
                ))}
              </span>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function Rivals({ story }: { story: TeamStory }): JSX.Element | null {
  if (story.rivals.length === 0) return null
  return (
    <Card>
      <h2 className="px-4 pt-4 text-sm font-semibold uppercase tracking-wider text-chalk/70">Head to head</h2>
      <Table head={['Opponent', 'G', 'W-L', 'Pct', 'RS', 'RA', 'Playoff games']}>
        {story.rivals.map((r) => {
          const g = r.w + r.l + r.t
          return (
            <tr key={r.opponent.team_id}>
              <Td align="left">
                <Link to={`/teams/${r.opponent.team_id}`} className="flex items-center gap-1.5 whitespace-nowrap hover:underline">
                  <TeamLogo team={rowTeam(r.opponent)} size={18} />
                  {r.opponent.team_name}
                </Link>
              </Td>
              <Td>{g}</Td>
              <Td className={r.w > r.l ? 'text-emerald-400' : r.w < r.l ? 'text-clay' : ''}>{record(r.w, r.l, r.t)}</Td>
              <Td>{g ? rate((r.w + r.t / 2) / g) : '—'}</Td>
              <Td>{r.rs}</Td>
              <Td>{r.ra}</Td>
              <Td>{r.playoff_meetings || '—'}</Td>
            </tr>
          )
        })}
      </Table>
    </Card>
  )
}

function Roster({ story }: { story: TeamStory }): JSX.Element | null {
  if (story.roster.length === 0) return null
  const roster = [...story.roster].sort((a, b) => averageRating(b) - averageRating(a))
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-chalk/70">Today’s roster</h2>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {roster.map((p) => (
          <PlayerLink key={p.id} id={p.id} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-field-800 hover:no-underline">
            <Sprite sprite={p.sprite} name={p.name} size={28} />
            <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
            <PlayerMark player={p} />
            <span className="font-score text-xs text-chalk/50">{averageRating(p).toFixed(2)}</span>
          </PlayerLink>
        ))}
      </div>
    </Card>
  )
}

export default function TeamProfile(): JSX.Element {
  const { teamId } = useParams()
  const id = Number(teamId)
  const navigate = useNavigate()
  const story = useApi(() => window.api.history.teamStory(id), [id])

  if (story.loading && !story.data) return <Loading />
  if (story.error) return <Empty>{story.error}</Empty>
  if (!story.data) return <Empty>No such team.</Empty>
  const s = story.data

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-chalk/50">
        <button type="button" onClick={() => navigate(-1)} className="hover:text-chalk">
          ← Back
        </button>
        <span className="text-chalk/30">· {LEAGUE_LABEL[s.team.league]}</span>
      </div>
      <Header story={s} />
      <TrophyCase story={s} />
      <SeasonArc story={s} />
      {s.seasons.length === 0 && <Empty>No seasons played yet — the story starts with the first pitch.</Empty>}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Timeline story={s} />
        <div className="space-y-4">
          <Records story={s} />
          <Leaders story={s} />
        </div>
      </div>
      {s.seasons.length > 0 && <Seasons story={s} />}
      <Rivals story={s} />
      <Roster story={s} />
    </div>
  )
}
