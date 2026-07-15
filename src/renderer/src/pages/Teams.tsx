import { useState } from 'react'
import type { Player, Team } from '@shared/types'
import { Banner, Button, Card, Empty, Input, Loading, PageHeader, TeamDot } from '../components/ui'
import { useAction, useApi } from '../lib/useApi'

const PALETTE = ['#3b82f6', '#ef4444', '#22c55e', '#eab308', '#a855f7', '#f97316', '#14b8a6', '#ec4899']

/** A team needs nine on the field, so anything short of that can't play. */
const MIN_ROSTER = 9

function RosterEditor({
  team,
  allPlayers,
  playerTeam,
  onDone
}: {
  team: Team
  allPlayers: Player[]
  playerTeam: Record<number, number>
  onDone: () => void
}): JSX.Element {
  const roster = useApi(() => window.api.teams.roster(team.id), [team.id])
  const { run, busy, error, clearError } = useAction()
  const [selected, setSelected] = useState<number[] | null>(null)

  const current = selected ?? roster.data?.map((p) => p.id) ?? []

  const toggle = (playerId: number): void =>
    setSelected(
      current.includes(playerId) ? current.filter((id) => id !== playerId) : [...current, playerId]
    )

  const save = (): void => {
    void run(async () => {
      await window.api.teams.setRoster(team.id, current)
      onDone()
    })
  }

  if (roster.loading) return <Loading />

  return (
    <Card className="mb-6 p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-medium">
          <TeamDot color={team.color} />
          {team.name} roster
        </h2>
        <span
          className={`font-score text-sm ${current.length < MIN_ROSTER ? 'text-clay' : 'text-chalk/50'}`}
        >
          {current.length} selected
          {current.length < MIN_ROSTER && ` — need at least ${MIN_ROSTER}`}
        </span>
      </div>

      {error && <Banner message={error} onDismiss={clearError} />}

      <div className="grid max-h-80 grid-cols-2 gap-1 overflow-y-auto lg:grid-cols-3">
        {allPlayers.map((p) => {
          const mine = current.includes(p.id)
          const otherTeam = playerTeam[p.id] !== undefined && playerTeam[p.id] !== team.id
          return (
            <label
              key={p.id}
              className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm ${
                mine ? 'bg-field-700' : 'hover:bg-field-800'
              }`}
            >
              <input
                type="checkbox"
                checked={mine}
                onChange={() => toggle(p.id)}
                className="accent-field-600"
              />
              <span className="flex-1 truncate">{p.name}</span>
              {/* Adding someone who is already spoken for will move them. */}
              {otherTeam && !mine && <span className="text-xs text-chalk/30">on another team</span>}
            </label>
          )
        })}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={busy}>
          Save roster
        </Button>
      </div>
    </Card>
  )
}

export default function Teams(): JSX.Element {
  const teams = useApi(() => window.api.teams.list())
  const players = useApi(() => window.api.players.list())
  const playerTeam = useApi(() => window.api.teams.playerTeamMap())
  const { run, busy, error, clearError } = useAction()

  const [name, setName] = useState('')
  const [editingRoster, setEditingRoster] = useState<Team | null>(null)

  const refresh = (): void => {
    teams.reload()
    playerTeam.reload()
  }

  const create = (): void => {
    const trimmed = name.trim()
    if (!trimmed) return
    void run(async () => {
      const color = PALETTE[(teams.data?.length ?? 0) % PALETTE.length]
      await window.api.teams.create(trimmed, color)
      setName('')
      refresh()
    })
  }

  const remove = (team: Team): void => {
    void run(async () => {
      await window.api.teams.remove(team.id)
      if (editingRoster?.id === team.id) setEditingRoster(null)
      refresh()
    })
  }

  const rosterSize = (teamId: number): number =>
    Object.values(playerTeam.data ?? {}).filter((id) => id === teamId).length

  return (
    <>
      <PageHeader title="Teams" subtitle="Build the rosters that will play the season." />

      {error && <Banner message={error} onDismiss={clearError} />}

      <Card className="mb-6 flex gap-2 p-4">
        <Input
          value={name}
          onChange={setName}
          placeholder="New team name"
          className="flex-1"
        />
        <Button variant="primary" onClick={create} disabled={busy || !name.trim()}>
          Add team
        </Button>
      </Card>

      {editingRoster && players.data && (
        <RosterEditor
          key={editingRoster.id}
          team={editingRoster}
          allPlayers={players.data}
          playerTeam={playerTeam.data ?? {}}
          onDone={() => {
            setEditingRoster(null)
            refresh()
          }}
        />
      )}

      {teams.loading ? (
        <Loading />
      ) : teams.data?.length === 0 ? (
        <Empty>No teams yet. Add one above.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {teams.data?.map((team) => {
            const size = rosterSize(team.id)
            return (
              <Card key={team.id} className="p-4">
                <div className="flex items-start justify-between">
                  <h3 className="flex items-center gap-2 font-medium">
                    <TeamDot color={team.color} />
                    {team.name}
                  </h3>
                  <Button variant="danger" onClick={() => remove(team)} disabled={busy}>
                    Delete
                  </Button>
                </div>

                <p
                  className={`mt-3 font-score text-sm ${size < MIN_ROSTER ? 'text-clay' : 'text-chalk/50'}`}
                >
                  {size} players
                  {size < MIN_ROSTER && ` — needs ${MIN_ROSTER - size} more to field a lineup`}
                </p>

                <Button className="mt-3 w-full" onClick={() => setEditingRoster(team)}>
                  Edit roster
                </Button>
              </Card>
            )
          })}
        </div>
      )}
    </>
  )
}
