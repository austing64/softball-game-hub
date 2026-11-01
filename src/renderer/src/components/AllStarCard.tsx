import type { AllStarGame, AllStarPlayer } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { Card } from './ui'
import PlayerLink from './PlayerLink'
import Sprite from './Sprite'
import TeamLogo, { type TeamBadge } from './TeamLogo'

const posCode = (n: number): string => POSITIONS.find((p) => p.num === n)?.code ?? '—'

function line(p: AllStarPlayer): string {
  const parts: string[] = []
  if (p.ab + p.bb > 0) {
    let bat = `${p.h}-${p.ab}`
    if (p.hr) bat += `, ${p.hr} HR`
    if (p.rbi) bat += `, ${p.rbi} RBI`
    if (p.r) bat += `, ${p.r} R`
    parts.push(bat)
  }
  if (p.outs > 0) parts.push(`${Math.floor(p.outs / 3)}.${p.outs % 3} IP, ${p.runs_allowed} R, ${p.pitch_k} K`)
  return parts.join(' · ')
}

function Squad({ game, side }: { game: AllStarGame; side: 'away' | 'home' }): JSX.Element {
  const badge = squadBadge(game, side)
  const players = game.players.filter((p) => p.squad === side).sort((a, b) => a.batting_order - b.batting_order)
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-sm font-medium">
        <TeamLogo team={badge} size={28} animated />
        {badge.name}
        <span className="text-xs text-chalk/30">{side === 'home' ? 'home' : 'away'}</span>
      </p>
      <ul className="space-y-1">
        {players.map((p) => (
          <li key={p.player_id} className="flex items-center gap-2 text-sm">
            <span className="w-4 text-right font-score text-xs text-chalk/40">{p.batting_order}</span>
            <span className="w-6 font-score text-xs text-chalk/40">{posCode(p.position)}</span>
            <Sprite sprite={p.player_sprite} name={p.player_name} size={24} />
            <PlayerLink id={p.player_id} className="truncate">
              {p.player_name}
            </PlayerLink>
            {p.captain && (
              <span className="rounded bg-star/15 px-1 text-[10px] font-semibold text-star" title="Captain: picked the squad">
                C
              </span>
            )}
            {p.player_id === game.mvp_player_id && (
              <span className="rounded bg-star px-1 text-[10px] font-semibold text-field-950" title="All-Star Game MVP">
                MVP
              </span>
            )}
            {p.team_name && (
              <TeamLogo
                team={{ name: p.team_name, color: p.color ?? undefined, element: p.element ?? undefined, pokemon: p.pokemon }}
                size={16}
              />
            )}
            <span
              className={`ml-auto shrink-0 text-[11px] ${p.selection === 'improved' ? 'text-potential' : 'text-chalk/40'}`}
              title={p.selection === 'improved' ? 'Picked as one of the season’s most improved' : 'Picked as a top performer: runs of value this season'}
            >
              {p.selection === 'improved' ? `📈 +${p.improvement.toFixed(2)}` : `${p.value.toFixed(1)} runs`}
            </span>
            <span className="w-52 shrink-0 truncate text-right font-score text-[11px] text-chalk/60">{line(p)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function squadBadge(game: AllStarGame, side: 'away' | 'home'): TeamBadge {
  return side === 'away'
    ? { name: game.away_name, element: game.away_element, pokemon: game.away_pokemon }
    : { name: game.home_name, element: game.home_element, pokemon: game.home_pokemon }
}

/**
 * The season's All-Star Game: the two Pokémon-flagged squads, the line score, who did what,
 * and who was picked for performing and who for improving.
 */
export default function AllStarCard({ game }: { game: AllStarGame }): JSX.Element {
  const innings = Math.max(game.linescore.away.length, game.linescore.home.length)
  const homeWon = game.home_score > game.away_score
  const row = (side: 'away' | 'home'): JSX.Element => {
    const won = side === 'home' ? homeWon : !homeWon
    return (
      <tr className={won ? 'text-chalk' : 'text-chalk/60'}>
        <td className="flex items-center gap-2 py-1 pr-3">
          <TeamLogo team={squadBadge(game, side)} size={20} />
          <span className="whitespace-nowrap">{side === 'away' ? game.away_name : game.home_name}</span>
        </td>
        {Array.from({ length: innings }, (_, i) => (
          <td key={i} className="px-1.5 text-center font-score text-chalk/60">
            {game.linescore[side][i] ?? 'x'}
          </td>
        ))}
        <td className="pl-3 text-right font-score text-lg font-semibold">{side === 'away' ? game.away_score : game.home_score}</td>
      </tr>
    )
  }

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-field-700 bg-gradient-to-r from-star/10 via-transparent to-potential/10 p-4">
        <p className="text-xs uppercase tracking-widest text-star">⭐ All-Star Game</p>
        <div className="mt-2 overflow-x-auto">
          <table className="text-sm">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-chalk/30">
                <th />
                {Array.from({ length: innings }, (_, i) => (
                  <th key={i} className="px-1.5 font-normal">
                    {i + 1}
                  </th>
                ))}
                <th className="pl-3 text-right font-normal">R</th>
              </tr>
            </thead>
            <tbody>
              {row('away')}
              {row('home')}
            </tbody>
          </table>
        </div>
        {game.mvp_name && (
          <p className="mt-2 text-sm">
            <span className="text-chalk/50">MVP:</span>{' '}
            {game.mvp_player_id !== null ? (
              <PlayerLink id={game.mvp_player_id} className="font-medium text-star">
                {game.mvp_name}
              </PlayerLink>
            ) : (
              game.mvp_name
            )}
          </p>
        )}
        {game.highlights.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs text-chalk/60">
            {game.highlights.map((h, i) => (
              <li key={i}>• {h}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid gap-6 p-4 lg:grid-cols-2">
        <Squad game={game} side="away" />
        <Squad game={game} side="home" />
      </div>
      <p className="border-t border-field-700 px-4 py-2 text-[11px] text-chalk/40">
        Picked on this season alone: twelve for performing (the two best arms first), up to six for improving the most. The
        two best performers captained and picked their squads. An exhibition: nothing here counts toward stats.
      </p>
    </Card>
  )
}
