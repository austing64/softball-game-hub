import { useEffect, useState } from 'react'
import type { RegionCreated, RegionSummary } from '@shared/types'
import { REGION_DEFAULT_TEAMS, REGION_MAX_TEAMS } from '@shared/engine/regions'
import { ELEMENTS } from '@shared/engine/pokemon'
import TeamLogo from '../components/TeamLogo'
import { Banner, Button, Card, Input, Loading, PageHeader, confirmAction } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

/**
 * Switching region swaps the whole save out from under every page, so rather than reload each
 * one, start the app over on the given page.
 */
export function restartIn(path: string): void {
  window.location.hash = `#${path}`
  window.location.reload()
}

const plural = (n: number | null, one: string, many = `${one}s`): string =>
  n === null ? `? ${many}` : `${n} ${n === 1 ? one : many}`

function NewRegionForm({ onCancel }: { onCancel?: () => void }): JSX.Element {
  const { run, busy, error, clearError } = useAction()
  const [name, setName] = useState('')
  const [makeTeams, setMakeTeams] = useState(true)
  const [count, setCount] = useState(String(REGION_DEFAULT_TEAMS))
  const [split, setSplit] = useState(false)
  const [made, setMade] = useState<RegionCreated | null>(null)

  const roll = (): void => {
    void window.api.regions.suggestName().then(setName)
  }
  // Start with a place name to keep or change.
  useEffect(roll, [])

  const teams = makeTeams ? Math.floor(Number(count)) : 0
  const countOk = !makeTeams || (Number.isFinite(teams) && teams >= 2 && teams <= REGION_MAX_TEAMS)
  const canSplit = makeTeams && countOk && teams >= 4

  const create = (): void => {
    void run(async () => {
      const result = await window.api.regions.create({
        name,
        teams,
        splitLeagues: canSplit && split
      })
      // A team left short needs a look before the first season, so say so before moving on.
      if (result.short.length > 0) setMade(result)
      else restartIn(teams > 0 ? '/teams' : '/players')
    })
  }

  if (made) {
    return (
      <Card className="mb-6 space-y-3 p-4">
        <p className="font-medium">{made.region.name} is ready.</p>
        <p className="text-sm text-clay">
          The trainers ran out before every team reached nine:{' '}
          {made.short.map((t) => `${t.team_name} (${t.size})`).join(', ')}. Add players on the Players page.
        </p>
        <Button variant="primary" onClick={() => restartIn('/teams')}>
          Go to the teams
        </Button>
      </Card>
    )
  }

  return (
    <Card className="mb-6 space-y-4 p-4">
      <p className="font-medium">New region</p>
      {error && <Banner message={error} onDismiss={clearError} />}

      <label className="block space-y-1">
        <span className="text-xs uppercase tracking-wider text-chalk/40">Name</span>
        <div className="flex gap-2">
          <Input value={name} onChange={setName} placeholder="e.g. Kanto" className="min-w-0 flex-1" />
          <Button onClick={roll} title="Suggest a place">
            🎲
          </Button>
        </div>
      </label>

      <p className="text-sm text-chalk/60">
        Every trainer joins at their base ratings. From then on the region is its own world: its
        seasons, records and player growth stay here.
      </p>

      <div className="space-y-3 rounded border border-field-800 p-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={makeTeams} onChange={(e) => setMakeTeams(e.target.checked)} />
          Make the teams for me
        </label>

        {makeTeams && (
          <>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span>Teams</span>
              <input
                type="number"
                inputMode="numeric"
                min={2}
                max={REGION_MAX_TEAMS}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="w-20 rounded border border-field-700 bg-field-950 px-2 py-1.5 text-sm outline-none focus:border-field-600"
              />
              <span className="text-xs text-chalk/40">2 to {REGION_MAX_TEAMS}</span>
            </label>
            {!countOk && <p className="text-xs text-clay">Pick between 2 and {REGION_MAX_TEAMS} teams.</p>}

            <label className={`flex items-center gap-2 text-sm ${canSplit ? '' : 'opacity-40'}`}>
              <input
                type="checkbox"
                checked={canSplit && split}
                disabled={!canSplit}
                onChange={(e) => setSplit(e.target.checked)}
              />
              Split into Major and Minor leagues by roster strength
            </label>

            <p className="text-xs text-chalk/50">
              Each team gets a different type — all {ELEMENTS.length} before any repeats — and a Pokémon of
              its own, and is named after it. Rosters are dealt from the trainers at random, so every team
              can pitch and the stars are spread around. Rename or rebuild any of it on the Teams page.
            </p>
          </>
        )}
      </div>

      <div className="flex gap-2">
        <Button variant="primary" onClick={create} disabled={busy || !name.trim() || !countOk}>
          {busy ? 'Creating…' : 'Create region'}
        </Button>
        {onCancel && (
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>
    </Card>
  )
}

function RegionCard({
  region,
  busy,
  onOpen,
  onRename,
  onDelete
}: {
  region: RegionSummary
  busy: boolean
  onOpen: () => void
  onRename: (name: string) => Promise<void>
  onDelete: () => void
}): JSX.Element {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(region.name)

  return (
    <Card className={`space-y-3 p-4 ${region.active ? 'border-field-600' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {editing ? (
          <div className="flex min-w-0 flex-1 gap-2">
            <Input value={name} onChange={setName} className="min-w-0 flex-1" />
            <Button
              variant="primary"
              disabled={busy || !name.trim()}
              onClick={() => void onRename(name).then(() => setEditing(false))}
            >
              Save
            </Button>
            <Button
              onClick={() => {
                setName(region.name)
                setEditing(false)
              }}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">
              {region.name}
              {region.active && (
                <span className="ml-2 rounded bg-field-700 px-1.5 py-0.5 align-middle text-xs font-normal">Open</span>
              )}
            </p>
            <p className="text-xs text-chalk/50">
              {plural(region.teams, 'team')} · {plural(region.players, 'player')} · {plural(region.seasons, 'season')}
              {' · since '}
              {new Date(region.created_at).toLocaleDateString()}
            </p>
          </div>
        )}
      </div>

      {region.badges.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {region.badges.map((t) => (
            <TeamLogo key={t.name} team={t} size={30} />
          ))}
          {region.teams !== null && region.teams > region.badges.length && (
            <span className="self-center text-xs text-chalk/40">+{region.teams - region.badges.length}</span>
          )}
        </div>
      )}

      {!editing && (
        <div className="flex flex-wrap gap-2">
          {region.active ? (
            <Button variant="primary" onClick={() => restartIn('/seasons')}>
              Play
            </Button>
          ) : (
            <Button variant="primary" onClick={onOpen} disabled={busy}>
              Open
            </Button>
          )}
          <Button onClick={() => setEditing(true)} disabled={busy}>
            Rename
          </Button>
          <Button variant="danger" onClick={onDelete} disabled={busy}>
            Delete
          </Button>
        </div>
      )}
    </Card>
  )
}

/** Every region, and the way into a new one. Also the whole app until a region is open. */
export default function Regions(): JSX.Element {
  const regions = useApi(() => window.api.regions.list())
  const { run, busy, error, clearError } = useAction()
  const [creating, setCreating] = useState(false)
  const none = regions.data?.length === 0

  const open = (region: RegionSummary): void => {
    void run(async () => {
      await window.api.regions.open(region.id)
      restartIn('/seasons')
    })
  }

  const rename = (region: RegionSummary, name: string): Promise<void> =>
    run(async () => {
      await window.api.regions.rename(region.id, name)
      regions.reload()
    })

  const remove = (region: RegionSummary): void => {
    const what = `${region.name} and everything in it — ${plural(region.teams, 'team')}, ${plural(region.seasons, 'season')}`
    void run(async () => {
      if (!(await confirmAction(`Delete ${what}? This can't be undone.`, 'Delete region'))) return
      await window.api.regions.delete(region.id)
      // With the open region gone there is nothing for the other pages to show.
      if (region.active) restartIn('/regions')
      else regions.reload()
    })
  }

  return (
    <>
      <PageHeader
        title="Regions"
        subtitle="Each region is a league universe of its own, with its own teams, seasons and history. All of them start from the same trainers."
        actions={
          !none &&
          !creating && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              New region
            </Button>
          )
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}

      {(creating || none) && <NewRegionForm onCancel={none ? undefined : () => setCreating(false)} />}

      {regions.loading && !regions.data ? (
        <Loading />
      ) : none ? null : (
        <div className="grid gap-3 lg:grid-cols-2">
          {regions.data?.map((r) => (
            <RegionCard
              key={r.id}
              region={r}
              busy={busy}
              onOpen={() => open(r)}
              onRename={(name) => rename(r, name)}
              onDelete={() => remove(r)}
            />
          ))}
        </div>
      )}
    </>
  )
}
