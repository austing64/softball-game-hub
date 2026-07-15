import { useState } from 'react'
import type { BattingStats, FieldingStats, PitchingStats } from '@shared/types'
import { Card, Empty, Loading, PageHeader, Select, Table, Td } from '../components/ui'
import { useApi } from '../lib/useApi'

type Tab = 'batting' | 'pitching' | 'fielding'

const TABS: { key: Tab; label: string }[] = [
  { key: 'batting', label: 'Batting' },
  { key: 'pitching', label: 'Pitching' },
  { key: 'fielding', label: 'Fielding' }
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
    <Table head={['Player', 'G', 'PA', 'AB', 'R', 'H', '2B', '3B', 'HR', 'RBI', 'BB', 'K', 'AVG', 'OBP', 'SLG', 'OPS']}>
      {sorted.map((r) => (
        <tr key={r.player_id} className="hover:bg-field-800/40">
          <Td align="left">{r.player_name}</Td>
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
    <Table head={['Player', 'G', 'IP', 'H', 'R', 'BB', 'K', 'HR', 'ERA', 'WHIP']}>
      {sorted.map((r) => (
        <tr key={r.player_id} className="hover:bg-field-800/40">
          <Td align="left">{r.player_name}</Td>
          <Td>{r.g}</Td>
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
          <Td align="left">{r.player_name}</Td>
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

export default function Stats(): JSX.Element {
  const seasons = useApi(() => window.api.seasons.list())
  const [tab, setTab] = useState<Tab>('batting')
  // null means career: every season added together.
  const [seasonId, setSeasonId] = useState<number | null>(null)

  const batting = useApi(() => window.api.stats.batting(seasonId), [seasonId])
  const pitching = useApi(() => window.api.stats.pitching(seasonId), [seasonId])
  const fielding = useApi(() => window.api.stats.fielding(seasonId), [seasonId])

  const loading = batting.loading || pitching.loading || fielding.loading
  const empty =
    (batting.data?.length ?? 0) === 0 &&
    (pitching.data?.length ?? 0) === 0 &&
    (fielding.data?.length ?? 0) === 0

  return (
    <>
      <PageHeader
        title="Stats"
        subtitle="Totals from every game that has been finalized."
        actions={
          <Select
            value={seasonId === null ? 'career' : String(seasonId)}
            onChange={(v) => setSeasonId(v === 'career' ? null : Number(v))}
            options={[
              { value: 'career', label: 'Career (all seasons)' },
              ...(seasons.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))
            ]}
          />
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

      {loading ? (
        <Loading />
      ) : empty ? (
        <Empty>
          No finalized games yet. Play or simulate some games and the stats will appear here.
        </Empty>
      ) : (
        <Card>
          {tab === 'batting' && batting.data && <Batting rows={batting.data} />}
          {tab === 'pitching' && pitching.data && <Pitching rows={pitching.data} />}
          {tab === 'fielding' && fielding.data && <Fielding rows={fielding.data} />}
        </Card>
      )}
    </>
  )
}
