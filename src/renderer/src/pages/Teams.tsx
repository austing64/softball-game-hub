import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { League, Player, RosterFillResult, Team } from '@shared/types'
import { LEAGUE_LABEL, LEAGUES, ROSTER_MAX } from '@shared/types'
import { PROMOTION_SPOTS } from '@shared/engine/leagues'
import { elementColor, pokemonName, ELEMENT_INFO } from '@shared/engine/pokemon'
import { Banner, Button, Card, Empty, Loading, PageHeader } from '../components/ui'
import TeamLogo from '../components/TeamLogo'
import LeagueBadge from '../components/LeagueBadge'
import TeamIdentityForm, { type TeamIdentityValue } from '../components/TeamIdentityForm'
import { useAction, useApi } from '../lib/useApi'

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
  // Who the last auto-fill added, so filling again re-rolls them and keeps the hand-picked.
  const [filled, setFilled] = useState<number[]>([])

  const current = selected ?? roster.data?.map((p) => p.id) ?? []
  const picked = current.filter((id) => !filled.includes(id))

  const toggle = (playerId: number): void => {
    setFilled(filled.filter((id) => id !== playerId))
    setSelected(
      current.includes(playerId) ? current.filter((id) => id !== playerId) : [...current, playerId]
    )
  }

  const autoFill = (): void => {
    void run(async () => {
      const ids = await window.api.teams.suggestRoster(team.id, picked)
      setFilled(ids.filter((id) => !picked.includes(id)))
      setSelected(ids)
    })
  }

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
          <TeamLogo team={team} size={28} />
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

      {current.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {current.map((id) => {
            const p = allPlayers.find((pl) => pl.id === id)
            if (!p) return null
            const auto = filled.includes(id)
            return (
              <button
                key={id}
                onClick={() => toggle(id)}
                title="Remove from the roster"
                className={`rounded-full border px-2.5 py-0.5 text-xs ${
                  auto ? 'border-dashed border-field-600 text-chalk/60' : 'border-field-600 bg-field-700 text-chalk'
                } hover:border-clay hover:text-clay`}
              >
                {auto && '🎲 '}
                {p.name} ✕
              </button>
            )
          })}
        </div>
      )}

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
              {filled.includes(p.id) && (
                <span className="text-xs text-chalk/30" title="Added by auto-fill">
                  🎲
                </span>
              )}
              {/* Adding someone who is already spoken for will move them. */}
              {otherTeam && !mine && <span className="text-xs text-chalk/30">on another team</span>}
            </label>
          )
        })}
      </div>

      <div className="mt-4 flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-chalk/40">
          Tick your key players, then auto-fill: they stay, and free agents fill the rest at random.
        </span>
        <Button
          onClick={autoFill}
          disabled={busy || (picked.length >= ROSTER_MAX && filled.length === 0)}
          title={`Keeps your picks and fills up to ${ROSTER_MAX} from players on no team`}
        >
          {filled.length > 0 ? '🎲 Re-roll the rest' : '🎲 Auto-fill the rest'}
        </Button>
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

  const [formKey, setFormKey] = useState(0)
  const [editingRoster, setEditingRoster] = useState<Team | null>(null)
  const [editingTeam, setEditingTeam] = useState<Team | null>(null)
  const [newLeague, setNewLeague] = useState<League>('major')
  const [fillResult, setFillResult] = useState<RosterFillResult | null>(null)

  const refresh = (): void => {
    teams.reload()
    playerTeam.reload()
  }

  const create = (value: TeamIdentityValue): void => {
    void run(async () => {
      await window.api.teams.create(value.name, elementColor(value.element), value.element, value.pokemon, newLeague)
      setFormKey((k) => k + 1)
      refresh()
    })
  }

  const update = (team: Team, value: TeamIdentityValue): void => {
    void run(async () => {
      await window.api.teams.update(team.id, value.name, elementColor(value.element), value.element, value.pokemon)
      setEditingTeam(null)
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

  const moveLeague = (team: Team): void => {
    void run(async () => {
      await window.api.teams.setLeague(team.id, team.league === 'major' ? 'minor' : 'major')
      refresh()
    })
  }

  const autoComplete = (): void => {
    void run(async () => {
      setFillResult(await window.api.teams.autoCompleteRosters())
      setEditingRoster(null)
      refresh()
    })
  }

  const autoSplit = (): void => {
    void run(async () => {
      await window.api.teams.autoSplitLeagues()
      refresh()
    })
  }

  const rosterSize = (teamId: number): number =>
    Object.values(playerTeam.data ?? {}).filter((id) => id === teamId).length

  const inLeague = (league: League): Team[] => (teams.data ?? []).filter((t) => t.league === league)
  const twoLeagues = LEAGUES.every((l) => inLeague(l).length > 0)

  const teamCard = (team: Team): JSX.Element => {
    const size = rosterSize(team.id)
    return (
      <Card key={team.id} className="p-4">
        <div className="flex items-start justify-between">
          <h3 className="flex items-center gap-3 font-medium">
            <TeamLogo team={team} size={44} />
            <span>
              <Link to={`/teams/${team.id}`} className="hover:underline" title="Club story">
                {team.name}
              </Link>
              <span className="block text-xs font-normal text-chalk/40">
                {team.pokemon ? `${pokemonName(team.pokemon)} · ` : ''}
                <span style={{ color: ELEMENT_INFO[team.element]?.color }}>{ELEMENT_INFO[team.element]?.label}</span>
              </span>
            </span>
          </h3>
          <div className="flex gap-1">
            <Button onClick={() => setEditingTeam(team)} disabled={busy}>
              Edit
            </Button>
            <Button variant="danger" onClick={() => remove(team)} disabled={busy}>
              Delete
            </Button>
          </div>
        </div>

        <p
          className={`mt-3 font-score text-sm ${size < MIN_ROSTER ? 'text-clay' : 'text-chalk/50'}`}
        >
          {size} players
          {size < MIN_ROSTER && ` — needs ${MIN_ROSTER - size} more to field a lineup`}
        </p>

        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={() => setEditingRoster(team)}>
            Edit roster
          </Button>
          <Link
            to={`/teams/${team.id}`}
            className="rounded border border-field-700 px-3 py-1.5 text-sm font-medium text-chalk/80 transition-colors hover:bg-field-800"
            title="Every season, title, star and turn of the club's history"
          >
            Story
          </Link>
          <Button
            onClick={() => moveLeague(team)}
            disabled={busy}
            title="Takes effect from the next season started"
          >
            {team.league === 'major' ? 'Send to minors ↓' : 'Call up to majors ↑'}
          </Button>
        </div>
      </Card>
    )
  }

  return (
    <>
      <PageHeader
        title="Teams"
        subtitle="Build the rosters that will play the season."
        actions={
          <>
            <Button
              onClick={autoComplete}
              disabled={busy || !(teams.data ?? []).some((t) => rosterSize(t.id) < ROSTER_MAX)}
              title={`Keeps every player already on a team and fills each roster to ${ROSTER_MAX} from players on no team`}
            >
              🎲 Auto-complete rosters
            </Button>
            <Button onClick={autoSplit} disabled={busy || (teams.data?.length ?? 0) < 4}>
              Split into leagues by strength
            </Button>
          </>
        }
      />

      {error && <Banner message={error} onDismiss={clearError} />}
      {fillResult && (
        <div className="mb-4 flex items-start justify-between gap-4 rounded border border-field-700 bg-field-900 px-4 py-3 text-sm text-chalk/70">
          <span>
            {fillResult.added === 0
              ? 'Every roster was already full, or there were no free agents left to add.'
              : `Added ${fillResult.added} free agent${fillResult.added === 1 ? '' : 's'} at random.`}
            {fillResult.short.length > 0 && (
              <span className="block text-clay">
                Ran out of free agents: {fillResult.short.map((t) => `${t.team_name} (${t.size})`).join(', ')} still
                can&apos;t field nine. Add players on the Players page.
              </span>
            )}
          </span>
          <button onClick={() => setFillResult(null)} className="shrink-0 text-chalk/40 hover:text-chalk">
            ✕
          </button>
        </div>
      )}

      {editingTeam ? (
        <Card className="mb-6 p-4">
          <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Edit {editingTeam.name}</h2>
          <TeamIdentityForm
            key={`edit-${editingTeam.id}`}
            initial={{ name: editingTeam.name, element: editingTeam.element, pokemon: editingTeam.pokemon }}
            submitLabel="Save team"
            busy={busy}
            onSubmit={(v) => update(editingTeam, v)}
            onCancel={() => setEditingTeam(null)}
          />
        </Card>
      ) : (
        <Card className="mb-6 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs uppercase tracking-widest text-chalk/40">New team</h2>
            <div className="flex overflow-hidden rounded border border-field-700 text-xs">
              {LEAGUES.map((l) => (
                <button
                  key={l}
                  onClick={() => setNewLeague(l)}
                  className={`px-3 py-1 ${newLeague === l ? 'bg-field-700 text-chalk' : 'text-chalk/50 hover:bg-field-800'}`}
                >
                  {LEAGUE_LABEL[l]}
                </button>
              ))}
            </div>
          </div>
          <TeamIdentityForm key={`new-${formKey}`} submitLabel="Add team" busy={busy} onSubmit={create} />
        </Card>
      )}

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
        <div className="space-y-8">
          {!twoLeagues && (
            <p className="text-sm text-chalk/40">
              Every team is in the {LEAGUE_LABEL[inLeague('major').length > 0 ? 'major' : 'minor']}. Send
              some to the other league, or split them by strength, to play two leagues. After each
              season the top {PROMOTION_SPOTS} of the minors swap places with the bottom{' '}
              {PROMOTION_SPOTS} of the majors.
            </p>
          )}
          {LEAGUES.filter((l) => inLeague(l).length > 0).map((league) => (
            <section key={league}>
              <h2 className="mb-3 flex items-center gap-2 text-xs uppercase tracking-widest text-chalk/40">
                <LeagueBadge league={league} long />
                <span>{inLeague(league).length} teams</span>
              </h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{inLeague(league).map(teamCard)}</div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
