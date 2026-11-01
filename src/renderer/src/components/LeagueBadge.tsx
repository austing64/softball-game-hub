import type { League } from '@shared/types'
import { LEAGUE_LABEL } from '@shared/types'

/** A small MAJ / MIN tag. The majors are gold, the minors chalk. */
export default function LeagueBadge({
  league,
  className = '',
  long = false
}: {
  league: League | null | undefined
  className?: string
  /** Spell it out ("Major League") instead of the three-letter tag. */
  long?: boolean
}): JSX.Element {
  if (!league) {
    return (
      <span
        className={`rounded border border-chalk/15 px-1.5 py-px font-score text-[10px] uppercase tracking-wider text-chalk/30 ${className}`}
        title="Not sorted into a pool yet"
      >
        {long ? 'Unsorted' : '—'}
      </span>
    )
  }
  const major = league === 'major'
  return (
    <span
      className={`rounded border px-1.5 py-px font-score text-[10px] uppercase tracking-wider ${
        major ? 'border-star/50 text-star' : 'border-chalk/25 text-chalk/60'
      } ${className}`}
      title={LEAGUE_LABEL[league]}
    >
      {long ? LEAGUE_LABEL[league] : major ? 'MAJ' : 'MIN'}
    </span>
  )
}
