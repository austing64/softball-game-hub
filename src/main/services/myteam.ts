import type {
  BattingStats,
  GameWithTeams,
  HubLeader,
  HubPlayer,
  LineupInput,
  MyTeamHub,
  PitchingStats,
  RoundResult,
  Season,
  TeamResult
} from '../../shared/types'
import { buildLineup } from '../../shared/engine/lineup'
import { promotionSpots, standingZone } from '../../shared/engine/leagues'
import { teamHighlights, type GameDigest } from '../../shared/engine/highlights'
import { getDb, tx } from '../db'
import { boxScore, ensureLineup, getGame, savedLineup, simulateGame, simulateRound, validateSlots } from './games'
import {
  getSeason,
  hasTwoLeagues,
  listGames,
  playoffLeague,
  regularSeasonComplete,
  seasonLeagues,
  standings
} from './seasons'
import { battingStats, formatIP, pitchingStats } from './stats'
import { seasonEffects } from './effects'
import { getRoster, getTeam } from './teams'

/**
 * The My Team hub: one club the user runs for a season, manager-style. The user picks the club,
 * keeps a saved lineup for it, and moves the season along a round at a time — their own game
 * played however they like, everyone else's simulated.
 */

function requireSeason(seasonId: number): Season {
  const season = getSeason(seasonId)
  if (!season) throw new Error(`No such season: ${seasonId}`)
  return season
}

/** The season's managed team, or an error if the user hasn't picked one. */
function requireMyTeam(seasonId: number): number {
  const teamId = requireSeason(seasonId).my_team_id
  if (teamId == null) throw new Error('Pick your team for this season first.')
  return teamId
}

export function setMyTeam(seasonId: number, teamId: number | null): Season {
  requireSeason(seasonId)
  if (teamId !== null && !seasonLeagues(seasonId).has(teamId)) {
    throw new Error('That team is not playing this season.')
  }
  getDb().prepare('UPDATE seasons SET my_team_id = ? WHERE id = ?').run(teamId, seasonId)
  return requireSeason(seasonId)
}

const involves = (g: GameWithTeams, teamId: number): boolean =>
  g.home_team_id === teamId || g.away_team_id === teamId

/** The lowest regular-season round with a game still to play, or null once they are all final. */
function currentRound(games: GameWithTeams[]): number | null {
  const open = games.filter((g) => g.round_type === 'regular' && g.status !== 'final')
  return open.length === 0 ? null : Math.min(...open.map((g) => g.round_no))
}

function resultOf(g: GameWithTeams, teamId: number): TeamResult {
  const home = g.home_team_id === teamId
  const runsFor = home ? g.home_score : g.away_score
  const runsAgainst = home ? g.away_score : g.home_score
  return {
    game_id: g.id,
    round_no: g.round_no,
    round_type: g.round_type,
    result: runsFor > runsAgainst ? 'W' : runsFor < runsAgainst ? 'L' : 'T',
    runs_for: runsFor,
    runs_against: runsAgainst,
    home,
    opponent: home
      ? {
          team_id: g.away_team_id,
          team_name: g.away_team_name,
          color: g.away_team_color,
          element: g.away_team_element,
          pokemon: g.away_team_pokemon
        }
      : {
          team_id: g.home_team_id,
          team_name: g.home_team_name,
          color: g.home_team_color,
          element: g.home_team_element,
          pokemon: g.home_team_pokemon
        }
  }
}

/** Boil the team's finished games down for the highlights engine. */
function digests(finals: GameWithTeams[], teamId: number): GameDigest[] {
  if (finals.length === 0) return []
  const db = getDb()
  const sprites = new Map(
    (db.prepare('SELECT id, sprite FROM players').all() as { id: number; sprite: string | null }[]).map((p) => [
      p.id,
      p.sprite
    ])
  )
  const homers = db.prepare(
    `SELECT batter_id, COUNT(*) AS n FROM at_bats
     WHERE game_id = ? AND batting_team_id = ? AND outcome = 'homerun'
     GROUP BY batter_id`
  )

  return finals.map((g) => {
    const box = boxScore(g.id)
    const home = g.home_team_id === teamId
    const side = home ? 'home' : 'away'
    const line = box.line[side]
    let lastIdx = line.length - 1
    while (lastIdx >= 0 && line[lastIdx] === null) lastIdx--
    const hr = new Map(
      (homers.all(g.id, teamId) as { batter_id: number; n: number }[]).map((r) => [r.batter_id, r.n])
    )
    const r = resultOf(g, teamId)
    return {
      game_id: g.id,
      round_no: g.round_no,
      round_type: g.round_type,
      home,
      runs_for: r.runs_for,
      runs_against: r.runs_against,
      opponent: r.opponent.team_name,
      last_half_runs: lastIdx >= 0 ? (line[lastIdx] ?? 0) : 0,
      batted_last: home && lastIdx === box.line.away.length - 1 && lastIdx >= 0,
      batting: box.batting[side].map((b) => ({
        player_id: b.player_id,
        player_name: b.player_name,
        sprite: sprites.get(b.player_id) ?? null,
        h: b.h,
        hr: hr.get(b.player_id) ?? 0,
        rbi: b.rbi
      })),
      pitching: box.pitching[side].map((p) => ({
        player_id: p.player_id,
        player_name: p.player_name,
        sprite: sprites.get(p.player_id) ?? null,
        outs: p.outs,
        k: p.k,
        r: p.r
      }))
    }
  })
}

const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')

function leadersOf(
  roster: HubPlayer[],
  gamesPlayed: number
): HubLeader[] {
  const out: HubLeader[] = []
  const pick = <T>(
    label: string,
    lines: { p: HubPlayer; s: T }[],
    score: (s: T) => number,
    show: (s: T) => string,
    lowWins = false
  ): void => {
    if (lines.length === 0) return
    const best = [...lines].sort((a, b) => (lowWins ? score(a.s) - score(b.s) : score(b.s) - score(a.s)))[0]
    if (!lowWins && score(best.s) <= 0) return
    out.push({
      label,
      value: show(best.s),
      player_id: best.p.id,
      player_name: best.p.name,
      sprite: best.p.sprite
    })
  }

  const hitters = roster.filter((p) => p.batting).map((p) => ({ p, s: p.batting as BattingStats }))
  // Rate stats need a fair sample: about two trips to the plate a game.
  const qualified = hitters.filter((h) => h.s.pa >= Math.max(1, gamesPlayed * 2))
  pick('AVG', qualified, (s) => s.avg, (s) => rate(s.avg))
  pick('HR', hitters, (s) => s.hr, (s) => String(s.hr))
  pick('RBI', hitters, (s) => s.rbi, (s) => String(s.rbi))
  pick('OPS', qualified, (s) => s.ops, (s) => rate(s.ops))

  const arms = roster.filter((p) => p.pitching).map((p) => ({ p, s: p.pitching as PitchingStats }))
  const workhorses = arms.filter((a) => a.s.outs >= Math.max(3, gamesPlayed * 6))
  pick('ERA', workhorses, (s) => s.era, (s) => s.era.toFixed(2), true)
  pick('K', arms, (s) => s.k, (s) => `${s.k} in ${formatIP(s.outs)}`)
  return out
}

export function hub(seasonId: number): MyTeamHub {
  const season = requireSeason(seasonId)
  const teamId = requireMyTeam(seasonId)
  const team = getTeam(teamId)
  if (!team) throw new Error('Your team no longer exists.')

  const leagues = seasonLeagues(seasonId)
  const league = leagues.get(teamId) ?? team.league
  const twoLeagues = hasTwoLeagues(seasonId)
  const table = standings(seasonId)
  const leagueTable = table.filter((r) => r.league === league)
  const index = leagueTable.findIndex((r) => r.team_id === teamId)
  const majors = table.filter((r) => r.league === 'major').length
  const minors = table.filter((r) => r.league === 'minor').length
  const spots = twoLeagues ? promotionSpots(majors, minors) : 0

  const games = listGames(seasonId)
  const mine = games.filter((g) => involves(g, teamId))
  const finals = mine
    .filter((g) => g.status === 'final')
    .sort((a, b) => (a.played_at ?? '').localeCompare(b.played_at ?? '') || a.id - b.id)
  const open = mine.filter((g) => g.status !== 'final')

  const round = currentRound(games)
  const roundGames = round === null ? [] : games.filter((g) => g.round_type === 'regular' && g.round_no === round)
  const myRoundGame = roundGames.find((g) => involves(g, teamId))

  const roster = getRoster(teamId)
  const bat = new Map(battingStats(seasonId, 'regular').map((s) => [s.player_id, s]))
  const pitch = new Map(pitchingStats(seasonId, 'regular').map((s) => [s.player_id, s]))
  const effects = seasonEffects(seasonId)
  const hubRoster: HubPlayer[] = roster.map((p) => ({
    ...p,
    batting: bat.get(p.id) ?? null,
    pitching: pitch.get(p.id) ?? null,
    effects: effects.get(p.id) ?? []
  }))
  const regularFinals = finals.filter((g) => g.round_type === 'regular').length

  return {
    season,
    team,
    league,
    twoLeagues,
    standing: leagueTable[index] ?? null,
    rank: index + 1,
    leagueSize: leagueTable.length,
    spots,
    zone: index < 0 ? 'safe' : standingZone(index, leagueTable.length, league, spots, playoffLeague(seasonId)),
    form: finals.slice(-10).map((g) => resultOf(g, teamId)),
    nextGame: open[0] ?? null,
    currentRound: round,
    totalRounds: Math.max(0, ...games.filter((g) => g.round_type === 'regular').map((g) => g.round_no)),
    bye: round !== null && roundGames.length > 0 && !myRoundGame,
    pendingRound: myRoundGame?.status === 'final' ? round : null,
    upcoming: open.slice(1, 4),
    schedule: mine,
    leaders: leadersOf(hubRoster, regularFinals),
    roster: hubRoster,
    highlights: teamHighlights(digests(finals, teamId)),
    autoLineup: roster.length >= 9 ? toInputs(buildLineup(roster)) : [],
    lineup: savedLineup(seasonId, teamId),
    regularSeasonComplete: regularSeasonComplete(seasonId)
  }
}

function toInputs(placed: { player: { id: number }; batting_order: number; position: number }[]): LineupInput[] {
  return placed.map((a) => ({ player_id: a.player.id, batting_order: a.batting_order, position: a.position }))
}

export function lineup(seasonId: number): LineupInput[] | null {
  return savedLineup(seasonId, requireMyTeam(seasonId))
}

/**
 * Save the team's lineup for the season. Any of its games already given a lineup but not yet
 * started is cleared, so it picks up the new one when it is played.
 */
export function setLineup(seasonId: number, slots: LineupInput[]): LineupInput[] {
  const teamId = requireMyTeam(seasonId)
  validateSlots(slots)
  const onRoster = new Set(getRoster(teamId).map((p) => p.id))
  if (!slots.every((s) => onRoster.has(s.player_id))) {
    throw new Error('Everyone in the lineup has to be on the roster.')
  }
  tx(() => {
    const db = getDb()
    db.prepare('DELETE FROM team_lineups WHERE season_id = ? AND team_id = ?').run(seasonId, teamId)
    const insert = db.prepare(
      `INSERT INTO team_lineups (season_id, team_id, player_id, batting_order, position)
       VALUES (?, ?, ?, ?, ?)`
    )
    for (const s of slots) insert.run(seasonId, teamId, s.player_id, s.batting_order, s.position)
    clearUnstartedLineups(seasonId, teamId)
  })
  return savedLineup(seasonId, teamId)!
}

/** Forget the saved lineup; games go back to the automatic one. */
export function resetLineup(seasonId: number): void {
  const teamId = requireMyTeam(seasonId)
  tx(() => {
    getDb().prepare('DELETE FROM team_lineups WHERE season_id = ? AND team_id = ?').run(seasonId, teamId)
    clearUnstartedLineups(seasonId, teamId)
  })
}

function clearUnstartedLineups(seasonId: number, teamId: number): void {
  getDb()
    .prepare(
      `DELETE FROM game_lineups
       WHERE team_id = ? AND game_id IN (SELECT id FROM games WHERE season_id = ? AND status = 'scheduled')`
    )
    .run(teamId, seasonId)
}

/** Give both sides of a game their lineups so it can be played straight away. */
export function prepareGame(gameId: number): GameWithTeams {
  const game = getGame(gameId)
  if (!game) throw new Error(`No such game: ${gameId}`)
  ensureLineup(gameId, game.away_team_id)
  ensureLineup(gameId, game.home_team_id)
  return getGame(gameId)!
}

/**
 * Play the next round from the team's point of view. With `simulateMine`, the team's own game
 * is simulated too; without it, that game must already be final (played in autoplay or on the
 * scorecard). Then every other game of the round is simulated.
 *
 * In the regular season a round is the whole slate, both leagues. In the playoffs there are no
 * fixed rounds, so it plays the team's next game and every other playoff game pending right now.
 */
export function playRound(seasonId: number, simulateMine: boolean, playedGameId?: number): RoundResult {
  const teamId = requireMyTeam(seasonId)
  const games = listGames(seasonId)
  const round = currentRound(games)

  if (round !== null) {
    const myGame = games.find((g) => g.round_type === 'regular' && g.round_no === round && involves(g, teamId))
    if (myGame && myGame.status !== 'final') {
      if (!simulateMine) throw new Error('Your game this round has not been played yet.')
      prepareGame(myGame.id)
      simulateGame(myGame.id)
    }
    const before = standings(seasonId, undefined, round)
    simulateRound(seasonId, round)
    return {
      round_no: round,
      round_type: 'regular',
      games: listGames(seasonId).filter((g) => g.round_type === 'regular' && g.round_no === round),
      before,
      after: standings(seasonId),
      my_game_id: myGame?.id ?? null
    }
  }

  // Playoffs. Take a snapshot first: finishing a game can create the next one in its series,
  // and that belongs to the next press, not this one.
  // Without `simulateMine` the team has just played its game by hand (`playedGameId`), and any
  // game of its own still pending is the next one in its series — left for the next press.
  const pending = games.filter(
    (g) => g.round_type !== 'regular' && g.status !== 'final' && (simulateMine || !involves(g, teamId))
  )
  const played = playedGameId === undefined ? undefined : getGame(playedGameId)
  if (pending.length === 0 && !played) throw new Error('There are no games left to play.')
  const myGame = simulateMine ? pending.find((g) => involves(g, teamId)) : played
  const table = standings(seasonId)
  for (const g of pending) {
    if (getGame(g.id)?.status === 'final') continue
    prepareGame(g.id)
    simulateGame(g.id)
  }
  const ids = new Set(pending.map((g) => g.id))
  if (myGame) ids.add(myGame.id)
  const first = myGame ?? pending[0]
  return {
    round_no: first.round_no,
    round_type: first.round_type,
    games: listGames(seasonId).filter((g) => ids.has(g.id)),
    before: table,
    after: table,
    my_game_id: myGame?.id ?? null
  }
}
