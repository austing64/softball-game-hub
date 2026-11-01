import { useState } from 'react'
import type { TeamElement, TeamIdentity } from '@shared/types'
import { ELEMENT_INFO, pokemonImageUrl, pokemonName } from '@shared/engine/pokemon'

export type TeamBadge = Pick<TeamIdentity, 'name'> & Partial<Omit<TeamIdentity, 'name'>>

/** The badge fields from a game row, for one side. */
export function gameTeam(
  game: {
    away_team_name: string
    home_team_name: string
    away_team_color: string
    home_team_color: string
    away_team_element?: TeamElement
    home_team_element?: TeamElement
    away_team_pokemon?: string | null
    home_team_pokemon?: string | null
  },
  side: 'away' | 'home'
): TeamBadge {
  return side === 'away'
    ? { name: game.away_team_name, color: game.away_team_color, element: game.away_team_element, pokemon: game.away_team_pokemon }
    : { name: game.home_team_name, color: game.home_team_color, element: game.home_team_element, pokemon: game.home_team_pokemon }
}

/** The badge fields from a standings-style row ({ team_name, color, element, pokemon }). */
export function rowTeam(row: {
  team_name: string
  color?: string
  element?: TeamElement
  pokemon?: string | null
}): TeamBadge {
  return { name: row.team_name, color: row.color, element: row.element, pokemon: row.pokemon }
}

function initials(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
}

/**
 * A team's Pokémon in a ring of its element's colour — the team's face everywhere it appears.
 * With no Pokémon, or offline when the image can't load, the ring shows the team's initials.
 */
export default function TeamLogo({
  team,
  size = 24,
  className = '',
  ring = true,
  animated = false
}: {
  team: TeamBadge
  size?: number
  className?: string
  ring?: boolean
  /** Use the animated battle sprite instead of the still render. */
  animated?: boolean
}): JSX.Element {
  // Pictures that would not load. The newest Pokémon have no animated sprite, so an animated
  // logo falls back to the still render, and only then to the initials.
  const [failed, setFailed] = useState<string[]>([])
  const element = team.element ?? 'normal'
  const info = ELEMENT_INFO[element] ?? ELEMENT_INFO.normal
  const color = team.element ? info.color : team.color ?? info.color
  const sources = team.pokemon
    ? (animated ? [pokemonImageUrl(team.pokemon, 'ani')] : []).concat(pokemonImageUrl(team.pokemon, 'home'))
    : []
  const src = sources.find((s) => !failed.includes(s)) ?? null
  const showImage = src !== null
  const pixelated = animated && src === sources[0]
  const title = `${team.name}${team.pokemon ? ` · ${pokemonName(team.pokemon)}` : ''}${team.element ? ` · ${info.label}` : ''}`

  return (
    <span
      title={title}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 50% 35%, ${info.accent}33, ${color}55 60%, ${color}aa)`,
        boxShadow: ring ? `0 0 0 ${Math.max(1, Math.round(size / 18))}px ${color}` : undefined
      }}
    >
      {showImage ? (
        <img
          src={src}
          alt={team.name}
          draggable={false}
          loading="lazy"
          onError={() => setFailed((f) => [...f, src])}
          className="h-[88%] w-[88%] object-contain drop-shadow"
          style={pixelated ? { imageRendering: 'pixelated' } : undefined}
        />
      ) : (
        <span className="font-semibold text-chalk" style={{ fontSize: Math.max(8, size * 0.38) }}>
          {initials(team.name)}
        </span>
      )}
    </span>
  )
}
