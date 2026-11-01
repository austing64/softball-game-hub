import type { ActiveEffect, AttributeKey, EffectKind, GameEffect } from '@shared/types'
import { durationLabel, findEffect } from '@shared/engine/effects'
import { attributeInfo } from '@shared/engine/ratings'
import Sprite from './Sprite'
import TeamLogo, { type TeamBadge } from './TeamLogo'
import { Card } from './ui'
import { useApi } from '../lib/useApi'

const KIND_STYLE: Record<EffectKind, string> = {
  buff: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  debuff: 'border-clay/50 bg-clay/10 text-clay',
  mixed: 'border-amber-400/50 bg-amber-400/10 text-amber-300'
}

/** "+2 CON, −1 SPD" — what a condition does to the ratings. */
export function modsText(effect: string): string {
  const def = findEffect(effect)
  if (!def) return ''
  return (Object.entries(def.mods) as [AttributeKey, number][])
    .map(([attr, d]) => `${d > 0 ? '+' : '−'}${Math.abs(d)} ${attributeInfo(attr).label}`)
    .join(', ')
}

/** Where a condition is in its run: "Game 2 of 3", "All season". */
function progress(duration: number | null, gameNo: number): string {
  return duration === null ? 'Rest of the season' : `Game ${gameNo} of ${duration}`
}

/** One buff or debuff, as a small coloured chip with the details on hover. */
export function EffectChip({
  effect,
  duration,
  gameNo,
  compact = false
}: {
  effect: string
  duration?: number | null
  /** Which of its games this is, for "Game 2 of 3". */
  gameNo?: number
  compact?: boolean
}): JSX.Element | null {
  const def = findEffect(effect)
  if (!def) return null
  const when = gameNo !== undefined && duration !== undefined ? progress(duration, gameNo) : durationLabel(def)
  const title = `${def.name} (${def.kind}) — ${def.blurb}\n${modsText(effect)}\n${when}`
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${KIND_STYLE[def.kind]}`}
    >
      <span aria-hidden>{def.emoji}</span>
      {!compact && def.name}
      {!compact && duration !== undefined && gameNo !== undefined && (
        <span className="text-[10px] opacity-60">{duration === null ? 'season' : `${gameNo}/${duration}`}</span>
      )}
    </span>
  )
}

/** "2 games left", "rest of season" — for a condition still running. */
export function remaining(e: ActiveEffect): string {
  if (e.duration === null) return 'rest of season'
  const left = e.duration - e.games_used
  return `${left} game${left === 1 ? '' : 's'} left`
}

/** A player's running conditions as emoji chips, for tight rows like the lineup card. */
export function EffectBadges({ effects }: { effects: ActiveEffect[] }): JSX.Element | null {
  if (effects.length === 0) return null
  return (
    <span className="inline-flex shrink-0 gap-0.5">
      {effects.map((e) => {
        const def = findEffect(e.effect)
        if (!def) return null
        return (
          <span
            key={e.effect}
            title={`${def.name} — ${modsText(e.effect)} (${remaining(e)})`}
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] ${KIND_STYLE[def.kind]}`}
          >
            {def.emoji}
          </span>
        )
      })}
    </span>
  )
}

/** A player's running buffs and debuffs, for their profile. Nothing at all when they have none. */
export function CarryingNow({ playerId }: { playerId: number }): JSX.Element | null {
  const active = useApi(() => window.api.effects.active(playerId), [playerId])
  if (!active.data || active.data.length === 0) return null
  return (
    <Card className="p-4">
      <h2 className="mb-2 text-xs uppercase tracking-widest text-chalk/40">Carrying into the next game</h2>
      <ul className="space-y-2">
        {active.data.map((e) => (
          <li key={`${e.season_id}-${e.effect}`} className="flex flex-wrap items-center gap-2 text-sm">
            <EffectChip effect={e.effect} />
            <span className="text-chalk/70">{modsText(e.effect)}</span>
            <span className="text-xs text-chalk/40">· {remaining(e)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Group a game's conditions by player, keeping their order. */
function byPlayer(effects: GameEffect[]): GameEffect[][] {
  const groups = new Map<number, GameEffect[]>()
  for (const e of effects) groups.set(e.player_id, [...(groups.get(e.player_id) ?? []), e])
  return [...groups.values()]
}

/**
 * Who carried a buff or debuff into this game, team by team. Rolled before the first pitch;
 * they bend the ratings the game is simulated with.
 */
export function ConditionsPanel({
  effects,
  teams
}: {
  effects: GameEffect[]
  teams: { id: number; badge: TeamBadge }[]
}): JSX.Element {
  return (
    <section>
      <h2 className="mb-3 text-xs uppercase tracking-widest text-chalk/40">Buffs &amp; debuffs</h2>
      <Card className="grid gap-px overflow-hidden bg-field-800 md:grid-cols-2">
        {teams.map(({ id, badge }) => {
          const players = byPlayer(effects.filter((e) => e.team_id === id))
          return (
            <div key={id} className="bg-field-900 px-4 py-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-medium">
                <TeamLogo team={badge} size={20} />
                {badge.name}
              </p>
              {players.length === 0 ? (
                <p className="text-xs text-chalk/40">Everyone is playing as themselves today.</p>
              ) : (
                <ul className="space-y-2">
                  {players.map((list) => (
                    <li key={list[0].player_id} className="flex items-start gap-2">
                      <Sprite sprite={list[0].player_sprite} name={list[0].player_name} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{list[0].player_name}</p>
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {list.map((e) => (
                            <EffectChip key={e.effect} effect={e.effect} duration={e.duration} gameNo={e.game_no} />
                          ))}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </Card>
    </section>
  )
}
