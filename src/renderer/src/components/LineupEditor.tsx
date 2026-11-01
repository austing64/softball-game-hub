import { useState } from 'react'
import type { LineupInput, Player } from '@shared/types'
import { POSITIONS } from '@shared/types'
import Sprite, { markText } from './Sprite'
import { Banner, Button, Card, Loading, Select, TeamDot } from '../components/ui'
import TeamLogo, { type TeamBadge } from './TeamLogo'
import { useAction, useApi } from '../lib/useApi'

/**
 * Set one team's batting order and defensive positions before the first pitch. The lineup is
 * locked once the game has plays in it, so this only ever appears on an unstarted game.
 */
export default function LineupEditor({
  gameId,
  teamId,
  teamName,
  teamColor,
  team,
  onSaved
}: {
  gameId: number
  teamId: number
  teamName: string
  teamColor: string
  /** The team's badge; falls back to a colour dot without it. */
  team?: TeamBadge
  onSaved: () => void
}): JSX.Element {
  const roster = useApi(() => window.api.teams.roster(teamId), [teamId])
  const existing = useApi(() => window.api.games.lineups(gameId), [gameId])
  const { run, busy, error, clearError } = useAction()
  const [draft, setDraft] = useState<LineupInput[] | null>(null)

  const saved = (existing.data?.away ?? []).concat(existing.data?.home ?? []).filter(
    (s) => s.team_id === teamId
  )

  // Nine slots: whatever is already saved, or an empty card to fill in.
  const slots: LineupInput[] =
    draft ??
    (saved.length === 9
      ? saved.map((s) => ({
          player_id: s.player_id,
          batting_order: s.batting_order,
          position: s.position
        }))
      : Array.from({ length: 9 }, (_, i) => ({ player_id: 0, batting_order: i + 1, position: i + 1 })))

  const update = (index: number, patch: Partial<LineupInput>): void =>
    setDraft(slots.map((s, i) => (i === index ? { ...s, ...patch } : s)))

  const autoFill = (): void => {
    void run(async () => {
      await window.api.games.autoLineup(gameId, teamId)
      setDraft(null)
      onSaved()
    })
  }

  const save = (): void => {
    void run(async () => {
      await window.api.games.setLineup(gameId, teamId, slots)
      setDraft(null)
      onSaved()
    })
  }

  if (roster.loading || existing.loading) return <Loading />

  const players: Player[] = roster.data ?? []
  const chosen = slots.map((s) => s.player_id).filter((id) => id > 0)
  const positions = slots.map((s) => s.position)

  const duplicatePlayer = new Set(chosen).size !== chosen.length
  const duplicatePosition = new Set(positions).size !== 9
  const incomplete = chosen.length !== 9
  const problem = incomplete
    ? 'Every batting slot needs a player.'
    : duplicatePlayer
      ? 'A player can only bat in one slot.'
      : duplicatePosition
        ? 'Each fielding position must be filled exactly once.'
        : null

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-medium">
          {team ? <TeamLogo team={team} size={28} /> : <TeamDot color={teamColor} />}
          {teamName}
        </h3>
        <Button onClick={autoFill} disabled={busy}>
          Auto-fill
        </Button>
      </div>

      {error && <Banner message={error} onDismiss={clearError} />}

      <div className="space-y-1.5">
        {slots.map((slot, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-5 shrink-0 font-score text-sm text-chalk/40">{i + 1}</span>
            {(() => {
              const p = players.find((pl) => pl.id === slot.player_id)
              return <Sprite sprite={p?.sprite} name={p?.name ?? '?'} size={32} />
            })()}

            <Select
              className="flex-1"
              value={slot.player_id}
              onChange={(v) => update(i, { player_id: Number(v) })}
              options={[
                { value: 0, label: '— pick a player —' },
                ...players.map((p) => ({
                  value: p.id,
                  label: `${markText(p)}${p.name}`,
                  // Grey out anyone already batting somewhere else in this order.
                  disabled: chosen.includes(p.id) && p.id !== slot.player_id
                }))
              ]}
            />

            <Select
              className="w-40"
              value={slot.position}
              onChange={(v) => update(i, { position: Number(v) })}
              options={POSITIONS.map((p) => ({
                value: p.num,
                label: `${p.num} ${p.label}`,
                disabled: positions.includes(p.num) && p.num !== slot.position
              }))}
            />
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs text-clay">{problem}</span>
        <Button variant="primary" onClick={save} disabled={busy || problem !== null}>
          Save lineup
        </Button>
      </div>
    </Card>
  )
}
