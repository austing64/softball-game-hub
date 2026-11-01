import type { Highlight, HighlightKind, RoundType } from '../types'

/**
 * Highlights for the My Team hub: the moments from a team's season worth a card — a walk-off, a
 * shutout, a three-hit day, a win streak. Worked out from each finished game's box score, from the
 * team's side only, so nothing is stored.
 */

export interface DigestBatter {
  player_id: number
  player_name: string
  sprite: string | null
  h: number
  hr: number
  rbi: number
}

export interface DigestPitcher {
  player_id: number
  player_name: string
  sprite: string | null
  outs: number
  k: number
  r: number
}

/** One of the team's finished games, boiled down to what the highlights need. */
export interface GameDigest {
  game_id: number
  round_no: number
  round_type: RoundType
  home: boolean
  runs_for: number
  runs_against: number
  opponent: string
  /** Runs the team scored in the last half-inning it batted. */
  last_half_runs: number
  /** True when the team batted in the bottom of the last inning — so a lead taken there ended it. */
  batted_last: boolean
  batting: DigestBatter[]
  pitching: DigestPitcher[]
}

/** How much a kind of highlight matters, for ordering the cards within one game. */
const WEIGHT: Record<HighlightKind, number> = {
  walkoff: 8,
  streak: 7,
  shutout: 6,
  homer: 5,
  big_day: 4,
  strikeouts: 3,
  rbi: 2,
  blowout: 1
}

export const BIG_DAY_HITS = 3
export const BIG_RBI = 4
export const BIG_STRIKEOUTS = 8
export const BLOWOUT_MARGIN = 8
export const STREAK_MIN = 3

/**
 * A walk-off: the home side won, and it was behind or level before its last time up — so the
 * runs that put it ahead ended the game on the spot.
 */
export function isWalkoff(g: GameDigest): boolean {
  return (
    g.home &&
    g.batted_last &&
    g.runs_for > g.runs_against &&
    g.last_half_runs > 0 &&
    g.runs_for - g.last_half_runs <= g.runs_against
  )
}

function gameHighlights(g: GameDigest): Highlight[] {
  const base = { game_id: g.game_id, round_no: g.round_no, round_type: g.round_type }
  const out: Highlight[] = []
  const won = g.runs_for > g.runs_against
  const score = `${g.runs_for}-${g.runs_against}`

  if (isWalkoff(g)) {
    const hero = [...g.batting].sort((a, b) => b.rbi - a.rbi || b.h - a.h)[0]
    out.push({
      ...base,
      kind: 'walkoff',
      title: 'Walk-off win!',
      detail: `Beat ${g.opponent} ${score} in their last at-bat`,
      player_id: hero?.player_id,
      sprite: hero?.sprite
    })
  }
  if (g.runs_against === 0 && won) {
    const ace = [...g.pitching].sort((a, b) => b.outs - a.outs)[0]
    out.push({
      ...base,
      kind: 'shutout',
      title: 'Shutout',
      detail: `Blanked ${g.opponent} ${score}${ace ? ` — ${ace.player_name} on the mound` : ''}`,
      player_id: ace?.player_id,
      sprite: ace?.sprite
    })
  }
  if (won && g.runs_for - g.runs_against >= BLOWOUT_MARGIN) {
    out.push({ ...base, kind: 'blowout', title: 'Rout', detail: `Crushed ${g.opponent} ${score}` })
  }
  for (const b of g.batting) {
    if (b.hr > 0) {
      out.push({
        ...base,
        kind: 'homer',
        title: b.hr > 1 ? `${b.player_name}: ${b.hr} home runs` : `${b.player_name} goes deep`,
        detail: `vs ${g.opponent}, ${b.rbi} RBI`,
        player_id: b.player_id,
        sprite: b.sprite
      })
    } else if (b.h >= BIG_DAY_HITS) {
      out.push({
        ...base,
        kind: 'big_day',
        title: `${b.player_name}: ${b.h}-hit day`,
        detail: `vs ${g.opponent}${b.rbi ? `, ${b.rbi} RBI` : ''}`,
        player_id: b.player_id,
        sprite: b.sprite
      })
    } else if (b.rbi >= BIG_RBI) {
      out.push({
        ...base,
        kind: 'rbi',
        title: `${b.player_name} drives in ${b.rbi}`,
        detail: `vs ${g.opponent}`,
        player_id: b.player_id,
        sprite: b.sprite
      })
    }
  }
  for (const p of g.pitching) {
    if (p.k >= BIG_STRIKEOUTS) {
      out.push({
        ...base,
        kind: 'strikeouts',
        title: `${p.player_name} fans ${p.k}`,
        detail: `vs ${g.opponent}`,
        player_id: p.player_id,
        sprite: p.sprite
      })
    }
  }
  return out
}

/**
 * The team's highlights, newest first. `games` must be in the order they were played. A win
 * streak of three or more gets one card, on the game that took it furthest.
 */
export function teamHighlights(games: GameDigest[], limit = 8): Highlight[] {
  const perGame: Highlight[][] = games.map(gameHighlights)

  let streak = 0
  let streakCard: { index: number; length: number } | null = null
  const streakCards: { index: number; length: number }[] = []
  games.forEach((g, i) => {
    if (g.runs_for > g.runs_against) {
      streak++
      if (streak >= STREAK_MIN) streakCard = { index: i, length: streak }
    } else {
      if (streakCard) streakCards.push(streakCard)
      streak = 0
      streakCard = null
    }
  })
  if (streakCard) streakCards.push(streakCard)
  for (const s of streakCards) {
    const g = games[s.index]
    perGame[s.index].push({
      game_id: g.game_id,
      round_no: g.round_no,
      round_type: g.round_type,
      kind: 'streak',
      title: `${s.length}-game win streak`,
      detail: `Latest: ${g.runs_for}-${g.runs_against} over ${g.opponent}`
    })
  }

  const out: Highlight[] = []
  for (let i = perGame.length - 1; i >= 0 && out.length < limit; i--) {
    out.push(...perGame[i].sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind]))
  }
  return out.slice(0, limit)
}
