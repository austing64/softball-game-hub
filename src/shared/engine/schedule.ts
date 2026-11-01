/**
 * The regular-season schedule: a double round robin, where every pair meets twice, once at each
 * team's park.
 *
 * Built with the circle method: one slot stays fixed and everyone else rotates a seat each round,
 * pairing the top row with the bottom row. Who hosts is chosen so home and away alternate:
 *
 * - The fixed slot hosts in even rounds and travels in odd ones.
 * - Every other pairing is hosted by the top-row team when the pairing's slot is odd and by the
 *   bottom-row team when it is even. A team moving one seat along flips the slot's parity (or
 *   swaps rows at the turn), so it flips venue every round.
 *
 * The only repeats come where a team wraps past the fixed slot. With an odd number of teams the
 * bye sits in the fixed slot and absorbs that, so every team alternates perfectly. With an even
 * number, n − 2 teams get one double per half, which is the fewest possible.
 *
 * The second half replays the first in reverse with venues swapped, so the turn between halves
 * alternates too. It opens with a home-and-home against the team you just played.
 */

export interface ScheduledGame {
  home: number
  away: number
  /** 1-based round number. */
  round: number
}

const BYE = -1

export function doubleRoundRobin(teamIds: number[]): ScheduledGame[] {
  if (teamIds.length < 2) return []
  const teams = teamIds.length % 2 === 1 ? [BYE, ...teamIds] : [...teamIds]
  const n = teams.length
  const roundsPerHalf = n - 1
  const half = n / 2

  const firstHalf: { home: number; away: number }[][] = []
  let seats = [...teams]
  for (let round = 0; round < roundsPerHalf; round++) {
    const games: { home: number; away: number }[] = []
    for (let slot = 0; slot < half; slot++) {
      const top = seats[slot]
      const bottom = seats[n - 1 - slot]
      if (top === BYE || bottom === BYE) continue
      const topHosts = slot === 0 ? round % 2 === 0 : slot % 2 === 1
      games.push(topHosts ? { home: top, away: bottom } : { home: bottom, away: top })
    }
    firstHalf.push(games)
    // Everyone but the fixed seat moves one seat along.
    seats = [seats[0], seats[n - 1], ...seats.slice(1, n - 1)]
  }

  const schedule: ScheduledGame[] = []
  firstHalf.forEach((games, r) => {
    for (const g of games) schedule.push({ ...g, round: r + 1 })
  })
  ;[...firstHalf].reverse().forEach((games, r) => {
    for (const g of games) schedule.push({ home: g.away, away: g.home, round: roundsPerHalf + r + 1 })
  })
  return schedule
}
