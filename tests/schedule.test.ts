import { describe, expect, it } from 'vitest'
import { doubleRoundRobin, type ScheduledGame } from '@shared/engine/schedule'

const ids = (n: number): number[] => Array.from({ length: n }, (_, i) => (i + 1) * 10)

/** Each team's venues in round order: 'H' or 'A'. */
function venues(games: ScheduledGame[], team: number): string {
  return games
    .filter((g) => g.home === team || g.away === team)
    .sort((a, b) => a.round - b.round)
    .map((g) => (g.home === team ? 'H' : 'A'))
    .join('')
}

const longestRun = (seq: string): number => Math.max(...(seq.match(/H+|A+/g) ?? ['']).map((s) => s.length))
const doubles = (seq: string): number => [...seq].filter((v, i) => i > 0 && v === seq[i - 1]).length

describe('the double round robin', () => {
  for (let n = 2; n <= 13; n++) {
    it(`pairs every team twice, once at each park — ${n} teams`, () => {
      const games = doubleRoundRobin(ids(n))
      expect(games).toHaveLength(n * (n - 1))
      const fixtures = new Set(games.map((g) => `${g.home}>${g.away}`))
      expect(fixtures.size).toBe(n * (n - 1))

      const rounds = new Map<number, number[]>()
      for (const g of games) rounds.set(g.round, [...(rounds.get(g.round) ?? []), g.home, g.away])
      for (const teams of rounds.values()) expect(new Set(teams).size).toBe(teams.length)
      expect(Math.max(...rounds.keys())).toBe(n % 2 === 0 ? 2 * (n - 1) : 2 * n)
    })
  }

  it('alternates home and away every game when the league is odd-sized', () => {
    for (const n of [3, 5, 7, 9, 11]) {
      const games = doubleRoundRobin(ids(n))
      for (const t of ids(n)) expect(longestRun(venues(games, t)), `${n} teams, team ${t}`).toBe(1)
    }
  })

  it('never has a team home or away three straight, with the fewest doubles possible', () => {
    for (const n of [4, 6, 8, 10, 12]) {
      const games = doubleRoundRobin(ids(n))
      const seqs = ids(n).map((t) => venues(games, t))
      for (const s of seqs) expect(longestRun(s)).toBeLessThanOrEqual(2)
      // A single round robin needs at least n − 2 doubles; two halves, twice that.
      expect(seqs.reduce((sum, s) => sum + doubles(s), 0)).toBe(2 * (n - 2))
    }
  })

  it('splits each half evenly between home and away', () => {
    for (let n = 3; n <= 12; n++) {
      const games = doubleRoundRobin(ids(n))
      for (const t of ids(n)) {
        const s = venues(games, t).slice(0, n - 1)
        const home = [...s].filter((v) => v === 'H').length
        expect(Math.abs(home - (n - 1) / 2)).toBeLessThanOrEqual(0.5)
      }
    }
  })

  it('returns nothing for a league too small to play', () => {
    expect(doubleRoundRobin([1])).toEqual([])
  })
})
