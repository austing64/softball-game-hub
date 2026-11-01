import { describe, expect, it } from 'vitest'
import { isWalkoff, teamHighlights, type GameDigest } from '@shared/engine/highlights'
import { PLAYOFF_TEAMS, standingZone } from '@shared/engine/leagues'
import { fitRatio } from '@shared/engine/lineup'
import { ATTRIBUTE_KEYS, RATING_MAX } from '@shared/engine/ratings'
import type { Ratings } from '@shared/types'

let nextId = 1
const game = (over: Partial<GameDigest> = {}): GameDigest => ({
  game_id: nextId++,
  round_no: nextId,
  round_type: 'regular',
  home: false,
  runs_for: 3,
  runs_against: 5,
  opponent: 'Rivals',
  last_half_runs: 0,
  batted_last: false,
  batting: [],
  pitching: [],
  ...over
})

describe('walk-offs', () => {
  it('needs the home side to win with runs in its last time up that took the lead', () => {
    expect(isWalkoff(game({ home: true, batted_last: true, runs_for: 5, runs_against: 4, last_half_runs: 2 }))).toBe(true)
    // Already ahead before the last half: just a home win.
    expect(isWalkoff(game({ home: true, batted_last: true, runs_for: 8, runs_against: 4, last_half_runs: 1 }))).toBe(false)
    // The away side can't walk it off.
    expect(isWalkoff(game({ home: false, batted_last: false, runs_for: 5, runs_against: 4, last_half_runs: 2 }))).toBe(false)
    // A loss is never a walk-off.
    expect(isWalkoff(game({ home: true, batted_last: true, runs_for: 3, runs_against: 4, last_half_runs: 2 }))).toBe(false)
  })
})

describe('team highlights', () => {
  it('cards a shutout with the pitcher who went deepest', () => {
    const g = game({
      runs_for: 4,
      runs_against: 0,
      pitching: [
        { player_id: 1, player_name: 'Starter', sprite: null, outs: 18, k: 3, r: 0 },
        { player_id: 2, player_name: 'Closer', sprite: null, outs: 3, k: 1, r: 0 }
      ]
    })
    const [card] = teamHighlights([g])
    expect(card.kind).toBe('shutout')
    expect(card.player_id).toBe(1)
  })

  it('gives one streak card per streak of three or more, on its last win', () => {
    const win = (): GameDigest => game({ runs_for: 6, runs_against: 2 })
    const loss = (): GameDigest => game({ runs_for: 1, runs_against: 2 })
    const games = [win(), win(), win(), win(), loss(), win(), win(), loss(), win(), win(), win()]
    const streaks = teamHighlights(games, 50).filter((h) => h.kind === 'streak')
    expect(streaks.map((s) => s.title)).toEqual(['3-game win streak', '4-game win streak'])
    expect(streaks[0].game_id).toBe(games[10].game_id)
    expect(streaks[1].game_id).toBe(games[3].game_id)
  })

  it('lists newest first, the walk-off ahead of the rest of its game, and caps the list', () => {
    const early = game({
      runs_for: 2,
      runs_against: 1,
      batting: [{ player_id: 5, player_name: 'Slugger', sprite: null, h: 1, hr: 1, rbi: 1 }]
    })
    const late = game({
      home: true,
      batted_last: true,
      runs_for: 6,
      runs_against: 5,
      last_half_runs: 3,
      batting: [
        { player_id: 6, player_name: 'Hero', sprite: 'hero', h: 3, hr: 0, rbi: 3 },
        { player_id: 7, player_name: 'Other', sprite: null, h: 1, hr: 1, rbi: 1 }
      ]
    })
    const list = teamHighlights([early, late])
    expect(list[0]).toMatchObject({ kind: 'walkoff', player_id: 6, game_id: late.game_id })
    expect(list.at(-1)).toMatchObject({ kind: 'homer', game_id: early.game_id })
    expect(teamHighlights([early, late], 2)).toHaveLength(2)
  })

  it('has nothing to say about quiet games', () => {
    expect(teamHighlights([game(), game()])).toEqual([])
  })
})

describe('standing zones', () => {
  const zones = (size: number, league: 'major' | 'minor', spots: number, playoff: 'major' | 'minor' | null) =>
    Array.from({ length: size }, (_, i) => standingZone(i, size, league, spots, playoff))

  it('marks the bottom three majors for relegation and the top four for the playoffs', () => {
    const z = zones(8, 'major', 3, 'major')
    expect(z.slice(0, PLAYOFF_TEAMS)).toEqual(['playoff', 'playoff', 'playoff', 'playoff'])
    expect(z[4]).toBe('safe')
    expect(z.slice(5)).toEqual(['relegation', 'relegation', 'relegation'])
  })

  it('marks the top three minors for promotion', () => {
    const z = zones(6, 'minor', 3, 'major')
    expect(z).toEqual(['promotion', 'promotion', 'promotion', 'safe', 'safe', 'safe'])
  })

  it('has no promotion or relegation in a one-league season', () => {
    expect(zones(6, 'major', 0, 'major')).toEqual(['playoff', 'playoff', 'playoff', 'playoff', 'safe', 'safe'])
  })
})

describe('lineup fit', () => {
  const all = (v: number): Ratings => Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, v])) as Ratings

  it('is 1 for a maxed player and lower for weaker ones, at every position', () => {
    for (let pos = 1; pos <= 9; pos++) {
      expect(fitRatio(all(RATING_MAX), pos)).toBeCloseTo(1)
      const weak = fitRatio(all(3), pos)
      expect(weak).toBeGreaterThan(0)
      expect(weak).toBeLessThan(fitRatio(all(9), pos))
    }
  })
})
