import type { TeamElement } from '@shared/types'
import { ELEMENT_INFO } from '@shared/engine/pokemon'

/**
 * A team's colours for the My Team hub's big surfaces: the banner, the next-game card, the
 * glow on its row. Built from its element (the Pokémon type it flies), which every team has,
 * with the team's own colour as a second stop.
 */
export interface TeamTheme {
  /** The element's main colour. */
  primary: string
  /** A lighter companion colour, for highlights and text on dark. */
  accent: string
  /** The team's own colour. */
  team: string
  /** Space-separated RGB of the primary, for `rgb(var(--glow) / a)`. */
  glowRgb: string
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgb(${r} ${g} ${b} / ${alpha})`
}

export function teamTheme(team: { color?: string; element?: TeamElement | null }): TeamTheme {
  const info = ELEMENT_INFO[team.element ?? 'normal'] ?? ELEMENT_INFO.normal
  return {
    primary: info.color,
    accent: info.accent,
    team: team.color ?? info.color,
    glowRgb: hexToRgb(info.color).join(' ')
  }
}

/** The hero banner's background: element colour fading through the team colour into the pitch. */
export function heroGradient(theme: TeamTheme): string {
  return [
    `radial-gradient(120% 140% at 0% 0%, ${withAlpha(theme.primary, 0.55)} 0%, transparent 55%)`,
    `radial-gradient(90% 120% at 100% 100%, ${withAlpha(theme.team, 0.35)} 0%, transparent 60%)`,
    'linear-gradient(135deg, #16261f 0%, #0b1410 100%)'
  ].join(', ')
}
