import { useState } from 'react'
import type { Ratings } from '@shared/types'
import { STAR_OVERALL, isPotentialStar, isStar } from '@shared/engine/ratings'
import { spriteUrl } from '@shared/engine/trainers'

function initials(name: string): string {
  return name
    .replace(/[^\p{L}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
}

/**
 * A player's trainer portrait. Players without one — or offline, when the sprite can't be
 * fetched — get their initials instead, so a lineup never shows a broken image.
 */
export default function Sprite({
  sprite,
  name,
  size = 32,
  className = ''
}: {
  sprite: string | null | undefined
  name: string
  size?: number
  className?: string
}): JSX.Element {
  const [failed, setFailed] = useState(false)

  if (!sprite || failed) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-field-700 font-medium text-chalk/70 ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.36) }}
        title={name}
      >
        {initials(name)}
      </span>
    )
  }

  return (
    <img
      src={spriteUrl(sprite)}
      alt={name}
      title={name}
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  )
}

/** The all-star marker. */
export function StarBadge({ className = '' }: { className?: string }): JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded bg-star/15 px-1 text-[10px] font-semibold uppercase tracking-wider text-star ${className}`}
      title={`All-star: overall rating of ${STAR_OVERALL} or better`}
    >
      ★ All-star
    </span>
  )
}

export function PotentialBadge({ className = '' }: { className?: string }): JSX.Element {
  return (
    <span
      className={`inline-flex items-center rounded bg-potential/15 px-1 text-[10px] font-semibold uppercase tracking-wider text-potential ${className}`}
      title="Potential star: named on promotion, develops at double the normal rate"
    >
      ✧ Potential star
    </span>
  )
}

/** The full badge for an all-star or a potential star, or nothing. */
export function PlayerBadge({
  player,
  className = ''
}: {
  player: Ratings & { potential_star?: number }
  className?: string
}): JSX.Element | null {
  if (isStar(player)) return <StarBadge className={className} />
  if (isPotentialStar(player)) return <PotentialBadge className={className} />
  return null
}

/** The one-character mark for tight spaces: ★ all-star, ✧ potential star. */
export function PlayerMark({ player }: { player: Ratings & { potential_star?: number } }): JSX.Element | null {
  if (isStar(player)) return <span className="text-star" title="All-star">★</span>
  if (isPotentialStar(player)) {
    return (
      <span className="text-potential" title="Potential star: develops at double speed">
        ✧
      </span>
    )
  }
  return null
}

/** The same mark as text, for places that only take a string, like a select option. */
export function markText(player: Ratings & { potential_star?: number }): string {
  return isStar(player) ? '★ ' : isPotentialStar(player) ? '✧ ' : ''
}
