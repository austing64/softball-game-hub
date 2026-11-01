import type { League, SeasonAward } from '@shared/types'
import { LEAGUE_LABEL } from '@shared/types'
import { AWARD_INFO } from '@shared/engine/awards'
import { Card } from './ui'
import PlayerLink from './PlayerLink'
import Sprite from './Sprite'
import TeamLogo from './TeamLogo'

function AwardTile({ award }: { award: SeasonAward }): JSX.Element {
  const info = AWARD_INFO[award.key]
  return (
    <div className="flex items-start gap-3 rounded border border-field-700 bg-field-950/40 px-3 py-2" title={info.blurb}>
      <span className="mt-1 text-xl" aria-hidden>
        {info.icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider text-chalk/40">{info.title}</p>
        <p className="flex items-center gap-1.5 text-sm">
          <Sprite sprite={award.player_sprite} name={award.player_name} size={22} />
          <PlayerLink id={award.player_id} className="truncate font-medium">
            {award.player_name}
          </PlayerLink>
          {award.team_name && (
            <TeamLogo
              team={{ name: award.team_name, color: award.color ?? undefined, element: award.element ?? undefined, pokemon: award.pokemon }}
              size={16}
            />
          )}
        </p>
        <p className="mt-0.5 font-score text-[11px] text-chalk/60">{award.stat}</p>
      </div>
    </div>
  )
}

/**
 * A season's awards, league by league, with the post-season honours (Finals MVP, All-Star MVP)
 * on their own. Shared crowns show every winner.
 */
export default function AwardsCard({ awards, title }: { awards: SeasonAward[]; title?: string }): JSX.Element | null {
  if (awards.length === 0) return null
  const leagues = [...new Set(awards.map((a) => a.league).filter((l): l is League => l !== null))]
  const groups: { label: string | null; rows: SeasonAward[] }[] = [
    ...leagues.map((l) => ({ label: leagues.length > 1 ? LEAGUE_LABEL[l] : null, rows: awards.filter((a) => a.league === l) })),
    { label: 'Post-season', rows: awards.filter((a) => a.league === null) }
  ].filter((g) => g.rows.length > 0)

  return (
    <Card className="p-4">
      {title && <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-star">{title}</h3>}
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.label ?? 'league'}>
            {g.label && <p className="mb-1.5 text-xs uppercase tracking-wider text-chalk/40">{g.label}</p>}
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {g.rows.map((a, i) => (
                <AwardTile key={`${a.key}-${a.player_id}-${i}`} award={a} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
