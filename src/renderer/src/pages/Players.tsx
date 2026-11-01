import { useState } from 'react'
import PlayerLink from '../components/PlayerLink'
import type { Gender, League, NewPlayer, Player, PoolSummary, Team } from '@shared/types'
import {
  ATTRIBUTES,
  RATING_AVG,
  RATING_MAX,
  RATING_MIN,
  averageRating,
  isStar,
  ratingTier
} from '@shared/engine/ratings'
import { ARCHETYPES, classify, type ArchetypeKey } from '@shared/engine/generate'
import Sprite, { PlayerBadge } from '../components/Sprite'
import TeamLogo from '../components/TeamLogo'
import LeagueBadge from '../components/LeagueBadge'
import { Banner, Button, Card, Empty, Input, Loading, PageHeader, Select } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'M', label: 'M' },
  { value: 'F', label: 'F' },
  { value: 'X', label: 'X' }
]

function blankPlayer(): NewPlayer {
  return {
    name: '',
    gender: 'M',
    contact: RATING_AVG,
    power: RATING_AVG,
    eye: RATING_AVG,
    speed: RATING_AVG,
    fielding: RATING_AVG,
    arm: RATING_AVG,
    control: RATING_AVG,
    velocity: RATING_AVG
  }
}

/** A rating slider that explains, in plain English, what the number actually does. */
function RatingSlider({
  attrKey,
  value,
  onChange
}: {
  attrKey: (typeof ATTRIBUTES)[number]['key']
  value: number
  onChange: (v: number) => void
}): JSX.Element {
  const info = ATTRIBUTES.find((a) => a.key === attrKey)!
  return (
    <div className="group relative">
      <div className="flex items-baseline justify-between">
        <label className="text-sm text-chalk/80">{info.label}</label>
        <span className="font-score text-sm">
          {value}
          <span className="ml-2 text-xs text-chalk/40">{ratingTier(value)}</span>
        </span>
      </div>
      <input
        type="range"
        min={RATING_MIN}
        max={RATING_MAX}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-field-600"
      />
      <p className="mt-0.5 text-xs text-chalk/35">{info.short}</p>
      {/* The full explanation is one hover away, rather than crowding the form. */}
      <div className="pointer-events-none absolute left-0 top-full z-10 hidden w-72 rounded border border-field-600 bg-field-950 p-3 text-xs leading-relaxed text-chalk/70 shadow-xl group-hover:block">
        {info.detail}
      </div>
    </div>
  )
}

/**
 * Fill out a league in one go, rather than typing in 36 players by hand. The archetype bends
 * the ratings after the quality roll, so a "poor" slugger is still a slugger — just a bad one.
 */
function GenerateForm({
  onGenerate,
  onCancel,
  busy
}: {
  onGenerate: (opts: {
    count: number
    minQuality: number
    maxQuality: number
    archetype: ArchetypeKey | null
  }) => void
  onCancel: () => void
  busy: boolean
}): JSX.Element {
  const [count, setCount] = useState(36)
  const [minQuality, setMin] = useState(5)
  const [maxQuality, setMax] = useState(11)
  const [kind, setKind] = useState<ArchetypeKey | 'mixed'>('mixed')

  const chosen = kind === 'mixed' ? null : ARCHETYPES.find((a) => a.key === kind)!

  return (
    <Card className="mb-6 p-6">
      <h2 className="font-medium">Generate players</h2>
      <p className="mt-1 text-sm text-chalk/50">
        A league needs four teams of at least nine, so 36 is enough to get started.
      </p>

      <div className="mt-5 grid gap-6 md:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs uppercase tracking-wider text-chalk/40">
            How many
          </label>
          <Input
            type="number"
            value={String(count)}
            onChange={(v) => setCount(Math.max(1, Math.min(200, Number(v) || 1)))}
            className="w-full"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs uppercase tracking-wider text-chalk/40">
            Quality — {minQuality} to {maxQuality}{' '}
            <span className="normal-case tracking-normal text-chalk/25">
              ({ratingTier(Math.round((minQuality + maxQuality) / 2))} on average)
            </span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={RATING_MIN}
              max={RATING_MAX}
              value={minQuality}
              onChange={(e) => {
                const v = Number(e.target.value)
                setMin(v)
                if (v > maxQuality) setMax(v)
              }}
              className="w-full accent-field-600"
            />
            <input
              type="range"
              min={RATING_MIN}
              max={RATING_MAX}
              value={maxQuality}
              onChange={(e) => {
                const v = Number(e.target.value)
                setMax(v)
                if (v < minQuality) setMin(v)
              }}
              className="w-full accent-field-600"
            />
          </div>
          <p className="mt-0.5 text-xs text-chalk/35">
            A wide band gives you stars and scrubs; a narrow one keeps the league even.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs uppercase tracking-wider text-chalk/40">
            Specialization
          </label>
          <Select
            className="w-full"
            value={kind}
            onChange={(v) => setKind(v as ArchetypeKey | 'mixed')}
            options={[
              { value: 'mixed', label: 'Mixed — a bit of everything' },
              ...ARCHETYPES.map((a) => ({ value: a.key, label: a.label }))
            ]}
          />
          <p className="mt-0.5 text-xs text-chalk/35">
            {chosen ? chosen.blurb : 'Every player gets a random specialization.'}
          </p>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() =>
            onGenerate({
              count,
              minQuality,
              maxQuality,
              archetype: kind === 'mixed' ? null : kind
            })
          }
        >
          {busy ? 'Generating…' : `Generate ${count} players`}
        </Button>
      </div>
    </Card>
  )
}

function PlayerForm({
  initial,
  onSave,
  onCancel,
  busy
}: {
  initial: NewPlayer
  onSave: (p: NewPlayer) => void
  onCancel: () => void
  busy: boolean
}): JSX.Element {
  const [draft, setDraft] = useState<NewPlayer>(initial)
  const set = <K extends keyof NewPlayer>(key: K, value: NewPlayer[K]): void =>
    setDraft((d) => ({ ...d, [key]: value }))

  const groups = [...new Set(ATTRIBUTES.map((a) => a.group))]

  return (
    <Card className="mb-6 p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <label className="mb-1 block text-xs uppercase tracking-wider text-chalk/40">Name</label>
          <Input
            value={draft.name}
            onChange={(v) => set('name', v)}
            placeholder="Player name"
            className="w-full"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs uppercase tracking-wider text-chalk/40">Gender</label>
          <Select
            value={draft.gender}
            onChange={(v) => set('gender', v as Gender)}
            options={GENDERS}
          />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-4">
        {groups.map((group) => (
          <div key={group} className="space-y-5">
            <p className="text-xs uppercase tracking-wider text-chalk/40">{group}</p>
            {ATTRIBUTES.filter((a) => a.group === group).map((attr) => (
              <RatingSlider
                key={attr.key}
                attrKey={attr.key}
                value={draft[attr.key]}
                onChange={(v) => set(attr.key, v)}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          disabled={busy || draft.name.trim() === ''}
          onClick={() => onSave({ ...draft, name: draft.name.trim() })}
        >
          Save player
        </Button>
      </div>
    </Card>
  )
}

/**
 * The pre-season sort: where the major/minor cutoff sits, how wide the scouting noise is, and how
 * the player base currently splits. Sorting again re-rolls the noise against today's ratings.
 */
function PoolPanel({
  pools,
  onSort,
  busy
}: {
  pools: PoolSummary
  onSort: () => void
  busy: boolean
}): JSX.Element {
  const pct = Math.round(pools.variance * 100)
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
      <div>
        <p className="text-xs uppercase tracking-widest text-chalk/40">League pools</p>
        <p className="mt-1">
          Cutoff line <span className="font-score">{pools.line.toFixed(2)}</span> overall
          <span className="text-chalk/40"> ±{pct}% scouting</span>
        </p>
      </div>
      <p className="text-xs text-chalk/50" title="Players in this range can be graded either way">
        Bubble <span className="font-score">{pools.bubble[0].toFixed(1)}–{pools.bubble[1].toFixed(1)}</span>
        <span className="mx-1 text-chalk/30">·</span>
        aiming for the top {Math.round(pools.majorShare * 100)}% in the majors
      </p>
      <p className="flex items-center gap-3 font-score text-xs">
        <span className="flex items-center gap-1.5">
          <LeagueBadge league="major" /> {pools.major}
        </span>
        <span className="flex items-center gap-1.5">
          <LeagueBadge league="minor" /> {pools.minor}
        </span>
        {pools.unsorted > 0 && (
          <span className="flex items-center gap-1.5">
            <LeagueBadge league={null} /> {pools.unsorted}
          </span>
        )}
      </p>
      <Button className="ml-auto" onClick={onSort} disabled={busy}>
        {pools.major + pools.minor === 0 ? 'Sort into leagues' : 'Re-sort leagues'}
      </Button>
    </Card>
  )
}

export default function Players(): JSX.Element {
  const players = useApi(() => window.api.players.list())
  const teamMap = useApi(() => window.api.teams.playerTeamMap())
  const teams = useApi(() => window.api.teams.list())
  const pools = useApi(() => window.api.leagues.pools())
  const { run, busy, error, clearError } = useAction()

  const [editing, setEditing] = useState<Player | 'new' | null>(null)
  const [generating, setGenerating] = useState(false)
  const [search, setSearch] = useState('')
  const [starsOnly, setStarsOnly] = useState(false)
  const [leagueFilter, setLeagueFilter] = useState<League | 'all'>('all')
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = (): void => {
    players.reload()
    teamMap.reload()
    pools.reload()
  }

  const sortLeagues = (): void => {
    void run(async () => {
      const s = await window.api.leagues.sortPlayers()
      setNotice(`Sorted: ${s.major} major-league and ${s.minor} minor-league players.`)
      refresh()
    })
  }

  const seedTrainers = (): void => {
    void run(async () => {
      const { added, total } = await window.api.players.seedTrainers()
      setNotice(
        added === 0
          ? `All ${total} trainers are already in the league.`
          : `Added ${added} trainers (${total} in the roster).`
      )
      refresh()
    })
  }

  const needle = search.trim().toLowerCase()
  const shown = (players.data ?? [])
    .filter((p) => !starsOnly || isStar(p))
    .filter((p) => leagueFilter === 'all' || p.league === leagueFilter)
    .filter((p) => needle === '' || p.name.toLowerCase().includes(needle))
  const starCount = (players.data ?? []).filter(isStar).length

  const generate = (opts: {
    count: number
    minQuality: number
    maxQuality: number
    archetype: ArchetypeKey | null
  }): void => {
    void run(async () => {
      await window.api.players.generate(opts)
      setGenerating(false)
      refresh()
    })
  }

  const save = (input: NewPlayer): void => {
    void run(async () => {
      if (editing === 'new') await window.api.players.create(input)
      else if (editing) await window.api.players.update(editing.id, input)
      setEditing(null)
      refresh()
    })
  }

  const remove = (player: Player): void => {
    void run(async () => {
      await window.api.players.remove(player.id)
      refresh()
    })
  }

  const teamOf = (playerId: number): Team | null => {
    const teamId = teamMap.data?.[playerId]
    return teams.data?.find((t) => t.id === teamId) ?? null
  }

  return (
    <>
      <PageHeader
        title="Players"
        subtitle="Everyone in the league. Ratings run 1–15; 8 is average."
        actions={
          <>
            <Button onClick={seedTrainers} disabled={busy}>
              Add trainer roster
            </Button>
            <Button
              onClick={() => {
                setGenerating(true)
                setEditing(null)
              }}
            >
              Generate players
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setEditing('new')
                setGenerating(false)
              }}
            >
              Add player
            </Button>
          </>
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}
      {notice && (
        <div className="mb-4 flex items-center justify-between rounded border border-field-600 bg-field-800 px-4 py-2 text-sm">
          {notice}
          <button onClick={() => setNotice(null)} className="text-chalk/40 hover:text-chalk">
            ✕
          </button>
        </div>
      )}

      {generating && (
        <GenerateForm onGenerate={generate} onCancel={() => setGenerating(false)} busy={busy} />
      )}

      {editing && (
        <PlayerForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? blankPlayer() : editing}
          onSave={save}
          onCancel={() => setEditing(null)}
          busy={busy}
        />
      )}

      {pools.data && (players.data?.length ?? 0) > 0 && (
        <PoolPanel pools={pools.data} onSort={sortLeagues} busy={busy} />
      )}

      {players.loading ? (
        <Loading />
      ) : players.data?.length === 0 ? (
        <Empty>
          No players yet. Hit <span className="text-chalk/60">Add trainer roster</span> for the full
          cast of trainers, <span className="text-chalk/60">Generate players</span> to fill out a
          league in one go, or add them one at a time.
        </Empty>
      ) : (
        <>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Input value={search} onChange={setSearch} placeholder="Search players…" className="w-64" />
          <label className="flex cursor-pointer items-center gap-2 text-sm text-chalk/70">
            <input type="checkbox" checked={starsOnly} onChange={(e) => setStarsOnly(e.target.checked)} />
            All-stars only <span className="text-xs text-star">({starCount})</span>
          </label>
          <Select
            className="w-44"
            value={leagueFilter}
            onChange={(v) => setLeagueFilter(v as League | 'all')}
            options={[
              { value: 'all', label: 'Both pools' },
              { value: 'major', label: 'Major-league pool' },
              { value: 'minor', label: 'Minor-league pool' }
            ]}
          />
          <span className="ml-auto text-xs text-chalk/40">
            {shown.length} of {players.data?.length ?? 0}
          </span>
        </div>
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-field-700 text-left text-xs uppercase tracking-wider text-chalk/40">
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium" title="Talent pool from the pre-season sort">
                  Pool
                </th>
                <th className="px-4 py-2 font-medium">Team</th>
                <th className="px-4 py-2 text-right font-medium" title="Average of all eight ratings">
                  Overall
                </th>
                <th className="px-4 py-2 font-medium">Specialty</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-field-800">
              {shown.map((p) => {
                const ovr = averageRating(p)
                const kind = classify(p)
                return (
                  <tr key={p.id} className="hover:bg-field-800/40">
                    <td className="px-4 py-1.5">
                      <span className="flex items-center gap-2.5">
                        <Sprite sprite={p.sprite} name={p.name} size={40} />
                        <span>
                          <PlayerLink id={p.id}>{p.name}</PlayerLink>
                          <span className="ml-2 text-xs text-chalk/30">{p.gender}</span>
                          <PlayerBadge player={p} className="ml-2" />
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <LeagueBadge league={p.league} />
                    </td>
                    <td className="px-4 py-2 text-chalk/50">
                      {(() => {
                        const team = teamOf(p.id)
                        return team ? (
                          <span className="flex items-center gap-2">
                            <TeamLogo team={team} size={20} />
                            {team.name}
                          </span>
                        ) : (
                          <span className="text-chalk/25">Free agent</span>
                        )
                      })()}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span className="font-score">{ovr.toFixed(1)}</span>
                      <span className="ml-2 text-xs text-chalk/40">{ratingTier(Math.round(ovr))}</span>
                    </td>
                    <td className="px-4 py-2">
                      {/* Read back out of the ratings, so it can never contradict them. */}
                      <span
                        className={kind.key === 'balanced' ? 'text-chalk/40' : 'text-chalk/80'}
                        title={kind.blurb}
                      >
                        {kind.label}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <Button onClick={() => setEditing(p)}>Edit</Button>
                        <Button variant="danger" onClick={() => remove(p)} disabled={busy}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
        </>
      )}
    </>
  )
}
