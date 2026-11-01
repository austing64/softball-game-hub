import { createContext, useContext, useState } from 'react'
import type { BattingStats, FieldingStats, PitchingStats, Player, SeasonAward, StatPhase } from '@shared/types'
import AwardsCard from '../components/AwardsCard'
import PlayerLink from '../components/PlayerLink'
import Sprite, { PlayerBadge, PlayerMark } from '../components/Sprite'
import { Card, Empty, Loading, PageHeader, Select, Table, Td } from '../components/ui'
import { useApi } from '../lib/useApi'

/** Everyone in the league by id, so a stat line can show its player's portrait and star. */
const PlayersById = createContext<Map<number, Player>>(new Map())

function PlayerCell({ id, name }: { id: number; name: string }): JSX.Element {
  const player = useContext(PlayersById).get(id)
  return (
    <Td align="left">
      <span className="flex items-center gap-2">
        <Sprite sprite={player?.sprite} name={name} size={28} />
        <PlayerLink id={id}>{name}</PlayerLink>
        {player && <PlayerMark player={player} />}
      </span>
    </Td>
  )
}

/**
 * The MVP race: the best qualified hitter and pitcher. Qualifying takes two plate appearances
 * (or two outs pitched) per game the busiest player has played, so a hot week can't win it.
 */
function Leaders({ batting, pitching }: { batting: BattingStats[]; pitching: PitchingStats[] }): JSX.Element | null {
  const players = useContext(PlayersById)
  const games = Math.max(0, ...batting.map((r) => r.g))
  const hitters = batting.filter((r) => r.pa >= games * 2).sort((a, b) => b.ops - a.ops).slice(0, 3)
  const arms = pitching.filter((r) => r.outs >= games * 2).sort((a, b) => a.era - b.era).slice(0, 1)
  if (hitters.length === 0 && arms.length === 0) return null

  const card = (
    key: string,
    title: string,
    id: number,
    name: string,
    line: string,
    first: boolean
  ): JSX.Element => {
    const p = players.get(id)
    return (
      <Card key={key} className={`flex items-center gap-3 p-3 ${first ? 'border-star/50' : ''}`}>
        <Sprite sprite={p?.sprite} name={name} size={56} />
        <div className="min-w-0">
          <p className={`text-[10px] uppercase tracking-widest ${first ? 'text-star' : 'text-chalk/40'}`}>{title}</p>
          <p className="truncate font-medium">{name}</p>
          <p className="font-score text-xs text-chalk/60">{line}</p>
          {p && <PlayerBadge player={p} className="mt-0.5" />}
        </div>
      </Card>
    )
  }

  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {hitters.map((r, i) =>
        card(
          `h${r.player_id}`,
          i === 0 ? 'MVP race · leader' : `MVP race · #${i + 1}`,
          r.player_id,
          r.player_name,
          `${rate(r.avg)} / ${r.hr} HR / ${r.rbi} RBI · ${rate(r.ops)} OPS`,
          i === 0
        )
      )}
      {arms.map((r) =>
        card(`p${r.player_id}`, 'Top arm', r.player_id, r.player_name, `${r.era.toFixed(2)} ERA · ${r.k} K · ${innings(r.outs)} IP`, false)
      )}
    </div>
  )
}

type Tab = 'batting' | 'pitching' | 'fielding' | 'awards'

const TABS: { key: Tab; label: string }[] = [
  { key: 'batting', label: 'Batting' },
  { key: 'pitching', label: 'Pitching' },
  { key: 'fielding', label: 'Fielding' },
  { key: 'awards', label: 'Awards' }
]

const PHASES: { value: StatPhase; label: string }[] = [
  { value: 'all', label: 'All games' },
  { value: 'regular', label: 'Regular season' },
  { value: 'playoffs', label: 'Playoffs' }
]

/** Three digits, no leading zero — the way a batting average is always written. */
function rate(value: number): string {
  return value.toFixed(3).replace(/^0/, '')
}

function innings(outs: number): string {
  return `${Math.floor(outs / 3)}.${outs % 3}`
}

function Batting({ rows }: { rows: BattingStats[] }): JSX.Element {
  const sorted = [...rows].sort((a, b) => b.ops - a.ops)
  return (
    <Table head={['Player', 'G', 'PA', 'AB', 'R', 'H', '2B', '3B', 'HR', 'RBI', 'BB', 'K', 'TB', 'AVG', 'OBP', 'SLG', 'OPS']}>
      {sorted.map((r) => (
        <tr key={r.player_id} className="hover:bg-field-800/40">
          <PlayerCell id={r.player_id} name={r.player_name} />
          <Td>{r.g}</Td>
          <Td>{r.pa}</Td>
          <Td>{r.ab}</Td>
          <Td>{r.r}</Td>
          <Td>{r.h}</Td>
          <Td>{r.doubles}</Td>
          <Td>{r.triples}</Td>
          <Td>{r.hr}</Td>
          <Td>{r.rbi}</Td>
          <Td>{r.bb}</Td>
          <Td>{r.k}</Td>
          <Td>{r.tb}</Td>
          <Td>{rate(r.avg)}</Td>
          <Td>{rate(r.obp)}</Td>
          <Td>{rate(r.slg)}</Td>
          <Td className="font-semibold">{rate(r.ops)}</Td>
        </tr>
      ))}
    </Table>
  )
}

function Pitching({ rows }: { rows: PitchingStats[] }): JSX.Element {
  // Best ERA first, but a pitcher who has never been scored on shouldn't outrank everyone
  // on a single inning of work — so sort by ERA among those who have actually pitched.
  const sorted = [...rows].sort((a, b) => a.era - b.era || b.outs - a.outs)
  return (
    <Table head={['Player', 'G', 'W', 'L', 'CG', 'SHO', 'IP', 'H', 'R', 'BB', 'K', 'HR', 'ERA', 'WHIP']}>
      {sorted.map((r) => (
        <tr key={r.player_id} className="hover:bg-field-800/40">
          <PlayerCell id={r.player_id} name={r.player_name} />
          <Td>{r.g}</Td>
          <Td>{r.w}</Td>
          <Td>{r.l}</Td>
          <Td>{r.cg}</Td>
          <Td>{r.sho}</Td>
          <Td>{innings(r.outs)}</Td>
          <Td>{r.h}</Td>
          <Td>{r.r}</Td>
          <Td>{r.bb}</Td>
          <Td>{r.k}</Td>
          <Td>{r.hr}</Td>
          <Td className="font-semibold">{r.era.toFixed(2)}</Td>
          <Td>{r.whip.toFixed(2)}</Td>
        </tr>
      ))}
    </Table>
  )
}

function Fielding({ rows }: { rows: FieldingStats[] }): JSX.Element {
  const sorted = [...rows].sort((a, b) => b.fpct - a.fpct || b.po + b.a - (a.po + a.a))
  return (
    <Table head={['Player', 'G', 'PO', 'A', 'E', 'FPCT']}>
      {sorted.map((r) => (
        <tr key={r.player_id} className="hover:bg-field-800/40">
          <PlayerCell id={r.player_id} name={r.player_name} />
          <Td>{r.g}</Td>
          <Td>{r.po}</Td>
          <Td>{r.a}</Td>
          <Td className={r.e > 0 ? 'text-clay' : ''}>{r.e}</Td>
          <Td className="font-semibold">{rate(r.fpct)}</Td>
        </tr>
      ))}
    </Table>
  )
}

/** Every award, a card per season, newest first. Awards are judged on the regular season. */
function AwardsBySeason({ awards, loading }: { awards: SeasonAward[] | undefined; loading: boolean }): JSX.Element {
  if (loading && !awards) return <Loading />
  if (!awards || awards.length === 0) {
    return <Empty>Awards are handed out when a season&apos;s champion is crowned.</Empty>
  }
  const seasons = [...new Set(awards.map((a) => a.season_id))]
  return (
    <div className="space-y-4">
      {seasons.map((id) => {
        const rows = awards.filter((a) => a.season_id === id)
        return <AwardsCard key={id} awards={rows} title={rows[0].season_name} />
      })}
    </div>
  )
}

export default function Stats(): JSX.Element {
  const seasons = useApi(() => window.api.seasons.list())
  const roster = useApi(() => window.api.players.list())
  const [tab, setTab] = useState<Tab>('batting')
  // null means career: every season added together.
  const [seasonId, setSeasonId] = useState<number | null>(null)

  const [phase, setPhase] = useState<StatPhase>('all')

  const batting = useApi(() => window.api.stats.batting(seasonId, phase), [seasonId, phase])
  const pitching = useApi(() => window.api.stats.pitching(seasonId, phase), [seasonId, phase])
  const fielding = useApi(() => window.api.stats.fielding(seasonId, phase), [seasonId, phase])
  const awards = useApi(
    () => (seasonId === null ? window.api.awards.all() : window.api.awards.season(seasonId)),
    [seasonId]
  )

  const loading = batting.loading || pitching.loading || fielding.loading
  const empty =
    (batting.data?.length ?? 0) === 0 &&
    (pitching.data?.length ?? 0) === 0 &&
    (fielding.data?.length ?? 0) === 0

  const byId = new Map((roster.data ?? []).map((p) => [p.id, p]))

  return (
    <PlayersById.Provider value={byId}>
      <PageHeader
        title="Stats"
        subtitle="Totals from every game that has been finalized."
        actions={
          <>
          <Select
            value={phase}
            onChange={(v) => setPhase(v as StatPhase)}
            options={PHASES}
          />
          <Select
            value={seasonId === null ? 'career' : String(seasonId)}
            onChange={(v) => setSeasonId(v === 'career' ? null : Number(v))}
            options={[
              { value: 'career', label: 'Career (all seasons)' },
              ...(seasons.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))
            ]}
          />
          </>
        }
      />

      <div className="mb-4 flex gap-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded px-3 py-1.5 text-sm transition-colors ${
              tab === t.key ? 'bg-field-700 text-chalk' : 'text-chalk/50 hover:bg-field-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'awards' ? (
        <AwardsBySeason awards={awards.data} loading={awards.loading} />
      ) : loading ? (
        <Loading />
      ) : empty ? (
        <Empty>
          No finalized games yet. Play or simulate some games and the stats will appear here.
        </Empty>
      ) : (
        <>
        {batting.data && pitching.data && <Leaders batting={batting.data} pitching={pitching.data} />}
        <Card>
          {tab === 'batting' && batting.data && <Batting rows={batting.data} />}
          {tab === 'pitching' && pitching.data && <Pitching rows={pitching.data} />}
          {tab === 'fielding' && fielding.data && <Fielding rows={fielding.data} />}
        </Card>
        </>
      )}
    </PlayersById.Provider>
  )
}
