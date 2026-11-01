import type { AllStarGame, AllStarPlayer, Player } from '../../shared/types'
import { ALLSTAR_SQUAD, allStarPokemon, gameScore, pickAllStars, type AllStarCandidate } from '../../shared/engine/awards'
import { seasonValue } from '../../shared/engine/leagues'
import { buildLineup } from '../../shared/engine/lineup'
import { OUTCOMES } from '../../shared/engine/outcomes'
import { POKEMON, pokemonName } from '../../shared/engine/pokemon'
import { seeded } from '../../shared/engine/rng'
import { simulateToEnd, type SimLineup } from '../../shared/engine/simulate'
import { PLAYOFF_RULES, initialState, lineScore } from '../../shared/engine/state'
import { getDb } from '../db'
import { overallGain, seasonClubs } from './awards'
import { getSeason, seasonTeamIds } from './seasons'
import { battingStats, pitchingStats } from './stats'

/**
 * The All-Star Game. Once a season's championship is decided, its best performers and most
 * improved players (engine/awards.ts picks them) meet in an exhibition, each squad under a
 * Pokémon drawn at random for the day. It is simulated in one go and kept in its own tables:
 * nothing in it counts toward standings, stats or development.
 */

const AWAY = -1
const HOME = -2
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th']

export function allStarGame(seasonId: number): AllStarGame | null {
  const db = getDb()
  const row = db
    .prepare(
      `SELECT a.*, p.name AS mvp_name FROM allstar_games a
       LEFT JOIN players p ON p.id = a.mvp_player_id
       WHERE a.season_id = ?`
    )
    .get(seasonId) as (Omit<AllStarGame, 'linescore' | 'highlights' | 'players'> & { linescore: string; highlights: string }) | undefined
  if (!row) return null
  const players = (
    db
      .prepare(
        `SELECT ap.*, p.name AS player_name, p.sprite AS player_sprite,
                t.name AS team_name, t.color, t.element, t.pokemon
         FROM allstar_players ap
         JOIN players p ON p.id = ap.player_id
         LEFT JOIN teams t ON t.id = ap.team_id
         WHERE ap.season_id = ?
         ORDER BY ap.squad, ap.batting_order`
      )
      .all(seasonId) as (Omit<AllStarPlayer, 'captain'> & { captain: number })[]
  ).map((p) => ({ ...p, captain: p.captain === 1 }))
  return { ...row, linescore: JSON.parse(row.linescore), highlights: JSON.parse(row.highlights), players }
}

/** The seasons a player was an All-Star in. */
export function allStarSeasons(playerId: number): number[] {
  return (
    getDb().prepare('SELECT season_id FROM allstar_players WHERE player_id = ? ORDER BY season_id').all(playerId) as {
      season_id: number
    }[]
  ).map((r) => r.season_id)
}

/**
 * Play the All-Star Game if the season has just been decided. Called whenever a playoff game
 * goes final; does nothing before the championship is won, after the game has been played, or
 * if there aren't enough players who've played to fill two squads.
 */
export function maybePlayAllStarGame(seasonId: number): AllStarGame | null {
  const db = getDb()
  if (getSeason(seasonId)?.status !== 'complete') return null
  if (db.prepare('SELECT 1 FROM allstar_games WHERE season_id = ?').get(seasonId)) return null
  return playAllStarGame(seasonId)
}

function playAllStarGame(seasonId: number): AllStarGame | null {
  const db = getDb()
  const clubs = seasonClubs(seasonId, 'all')
  const gain = overallGain(seasonId)

  // Performance is judged on the regular season, where every club played the same schedule.
  const batting = battingStats(seasonId, 'regular')
  const pitching = pitchingStats(seasonId, 'regular')
  const outs = pitching.reduce((s, p) => s + p.outs, 0)
  const runsPerOut = outs > 0 ? pitching.reduce((s, p) => s + p.r, 0) / outs : 0

  type SeasonLine = { ab: number; h: number; bb: number; tb: number; outs: number; runsAllowed: number }
  const lines = new Map<number, SeasonLine>()
  const line = (id: number): SeasonLine => {
    if (!lines.has(id)) lines.set(id, { ab: 0, h: 0, bb: 0, tb: 0, outs: 0, runsAllowed: 0 })
    return lines.get(id)!
  }
  for (const b of batting) Object.assign(line(b.player_id), { ab: b.ab, h: b.h, bb: b.bb, tb: b.tb })
  for (const p of pitching) Object.assign(line(p.player_id), { outs: p.outs, runsAllowed: p.r })

  const everyone = new Map((db.prepare('SELECT * FROM players').all() as Player[]).map((p) => [p.id, p]))
  const candidates: (Player & AllStarCandidate)[] = []
  for (const [id, l] of lines) {
    const player = everyone.get(id)
    const team = clubs.get(id) ?? null
    if (!player || team === null) continue
    candidates.push({
      ...player,
      id,
      team_id: team,
      value: seasonValue({ id, overall: 0, ...l }, runsPerOut),
      improvement: gain.get(id) ?? 0,
      outs: l.outs,
      pitchValue: l.outs > 0 ? l.outs * runsPerOut - l.runsAllowed : 0
    })
  }

  const picks = pickAllStars(candidates)
  if (picks.length < ALLSTAR_SQUAD * 2) return null

  const rng = seeded((Math.imul(seasonId, 0x9e3779b1) ^ 0xa11) >>> 0)
  const taken = new Set(
    (
      db
        .prepare(`SELECT pokemon FROM teams WHERE id IN (${seasonTeamIds(seasonId).join(',') || 'NULL'}) AND pokemon IS NOT NULL`)
        .all() as { pokemon: string }[]
    ).map((t) => t.pokemon)
  )
  const [awayMon, homeMon] = allStarPokemon(POKEMON, taken, rng)
  const squadName = (id: string): string => `${pokemonName(id)} All-Stars`

  const squad = (s: 'away' | 'home'): typeof picks => picks.filter((p) => p.squad === s)
  const placed = new Map<number, { batting_order: number; position: number }>()
  const simLineup = (s: 'away' | 'home', teamId: number): SimLineup => {
    const mine = squad(s)
    const lineup = buildLineup(
      mine.map((p) => p.player),
      mine.find((p) => p.pitcher)?.player
    )
    for (const a of lineup) placed.set(a.player.id, { batting_order: a.batting_order, position: a.position })
    return {
      team_id: teamId,
      slots: lineup.map((a) => ({
        player_id: a.player.id,
        order_slot: a.batting_order,
        position: a.position,
        ratings: {
          contact: a.player.contact,
          power: a.player.power,
          eye: a.player.eye,
          speed: a.player.speed,
          fielding: a.player.fielding,
          arm: a.player.arm,
          control: a.player.control,
          velocity: a.player.velocity
        }
      }))
    }
  }

  const ctx = { away: simLineup('away', AWAY), home: simLineup('home', HOME), rng }
  const { state, pas } = simulateToEnd(initialState(), PLAYOFF_RULES, ctx)

  // Each All-Star's line from the game.
  type Line = {
    ab: number; h: number; hr: number; rbi: number; bb: number; k: number; r: number; tb: number
    outs: number; runs_allowed: number; hits_allowed: number; pitch_k: number
  }
  const game = new Map<number, Line>(
    picks.map((p) => [
      p.player.id,
      { ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, k: 0, r: 0, tb: 0, outs: 0, runs_allowed: 0, hits_allowed: 0, pitch_k: 0 }
    ])
  )
  const BASES: Partial<Record<string, number>> = { single: 1, double: 2, triple: 3, homerun: 4 }
  const highlights: string[] = []
  const name = (id: number): string => everyone.get(id)?.name ?? '?'
  const inning = (pa: (typeof pas)[number]): string =>
    `${pa.half === 'top' ? 'top' : 'bottom'} of the ${ORDINAL[pa.inning - 1] ?? `${pa.inning}th`}`

  for (const pa of pas) {
    const b = game.get(pa.batter_id)
    const hit = BASES[pa.outcome] ?? 0
    if (b) {
      if (OUTCOMES[pa.outcome].isAtBat) b.ab++
      if (hit) b.h++
      b.tb += hit
      if (pa.outcome === 'homerun') b.hr++
      if (pa.outcome === 'walk') b.bb++
      if (pa.outcome === 'strikeout') b.k++
      b.rbi += pa.rbi
    }
    for (const e of pa.runners) {
      const r = e.scored ? game.get(e.runner_id) : undefined
      if (r) r.r++
    }
    const p = pa.pitcher_id === null ? undefined : game.get(pa.pitcher_id)
    if (p) {
      p.outs += pa.outs_recorded
      p.runs_allowed += pa.runs_scored
      if (hit) p.hits_allowed++
      if (pa.outcome === 'strikeout') p.pitch_k++
    }
    if (pa.outcome === 'homerun') {
      const kind = pa.rbi === 4 ? 'a grand slam' : pa.rbi > 1 ? `a ${pa.rbi}-run homer` : 'a solo homer'
      highlights.push(`${name(pa.batter_id)} hit ${kind} in the ${inning(pa)}`)
    } else if (pa.outcome === 'triple') {
      highlights.push(`${name(pa.batter_id)} tripled in the ${inning(pa)}${pa.rbi ? `, driving in ${pa.rbi}` : ''}`)
    }
  }
  const last = pas[pas.length - 1]
  if (last && last.half === 'bottom' && state.homeScore > state.awayScore && last.runs_scored > 0) {
    highlights.push(`${name(last.batter_id)} walked it off in the ${inning(last)}`)
  }
  for (const [id, l] of game) if (l.pitch_k >= 5) highlights.push(`${name(id)} struck out ${l.pitch_k}`)

  const winner: 'away' | 'home' = state.homeScore > state.awayScore ? 'home' : 'away'
  const mvp =
    [...squad(winner)].sort(
      (a, b) => gameScore(game.get(b.player.id)!, runsPerOut) - gameScore(game.get(a.player.id)!, runsPerOut)
    )[0]?.player.id ?? null

  const innings = Math.max(...pas.map((p) => p.inning), 1)
  db.prepare(
    `INSERT INTO allstar_games
       (season_id, away_name, home_name, away_score, home_score, innings, linescore, highlights, mvp_player_id,
        away_pokemon, away_element, home_pokemon, home_element)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    seasonId,
    squadName(awayMon.id),
    squadName(homeMon.id),
    state.awayScore,
    state.homeScore,
    innings,
    JSON.stringify(lineScore(pas, innings)),
    JSON.stringify(highlights),
    mvp,
    awayMon.id,
    awayMon.types[0],
    homeMon.id,
    homeMon.types[0]
  )
  const insert = db.prepare(
    `INSERT INTO allstar_players
       (season_id, player_id, team_id, squad, captain, batting_order, position, selection, value, improvement,
        ab, h, hr, rbi, bb, k, r, tb, outs, runs_allowed, hits_allowed, pitch_k)
     VALUES (@season_id, @player_id, @team_id, @squad, @captain, @batting_order, @position, @selection, @value, @improvement,
        @ab, @h, @hr, @rbi, @bb, @k, @r, @tb, @outs, @runs_allowed, @hits_allowed, @pitch_k)`
  )
  for (const p of picks) {
    insert.run({
      season_id: seasonId,
      player_id: p.player.id,
      team_id: p.player.team_id,
      squad: p.squad,
      captain: p.captain ? 1 : 0,
      ...placed.get(p.player.id)!,
      selection: p.selection,
      value: Math.round(p.player.value * 10) / 10,
      improvement: Math.round(p.player.improvement * 100) / 100,
      ...game.get(p.player.id)!
    })
  }
  return allStarGame(seasonId)
}
