import { dbPath } from './db'
import * as games from './services/games'
import * as offseason from './services/offseason'
import * as players from './services/players'
import * as seasons from './services/seasons'
import * as stats from './services/stats'
import * as teams from './services/teams'
import { phoneUrl } from './server'

/**
 * Every operation the front end can perform, in one table.
 *
 * There are two ways in and they both land here: Electron's own window calls these over IPC,
 * and a phone on the same Wi-Fi posts to /api/<channel>, which looks the channel up in this
 * same map. That is the whole reason the phone build works — there is no second implementation
 * to keep in step.
 */
export const handlers: Record<string, (...args: never[]) => unknown> = {
  'app:dbPath': () => dbPath(),
  'app:phoneUrl': () => phoneUrl(),

  'players:list': () => players.listPlayers(),
  'players:get': (id: number) => players.getPlayer(id),
  'players:create': (input: Parameters<typeof players.createPlayer>[0]) => players.createPlayer(input),
  'players:update': (id: number, input: Parameters<typeof players.updatePlayer>[1]) =>
    players.updatePlayer(id, input),
  'players:delete': (id: number) => players.deletePlayer(id),
  'players:generate': (opts: Parameters<typeof players.generate>[0]) => players.generate(opts),

  'teams:list': () => teams.listTeams(),
  'teams:get': (id: number) => teams.getTeam(id),
  'teams:create': (name: string, color: string) => teams.createTeam(name, color),
  'teams:update': (id: number, name: string, color: string) => teams.updateTeam(id, name, color),
  'teams:delete': (id: number) => teams.deleteTeam(id),
  'teams:roster': (teamId: number) => teams.getRoster(teamId),
  'teams:setRoster': (teamId: number, playerIds: number[]) => teams.setRoster(teamId, playerIds),
  'teams:playerTeamMap': () => teams.playerTeamMap(),

  'seasons:list': () => seasons.listSeasons(),
  'seasons:get': (id: number) => seasons.getSeason(id),
  'seasons:create': (name: string) => seasons.createSeason(name),
  'seasons:delete': (id: number) => seasons.deleteSeason(id),
  'seasons:start': (seasonId: number, teamIds: number[]) => seasons.startSeason(seasonId, teamIds),
  'seasons:teamIds': (seasonId: number) => seasons.seasonTeamIds(seasonId),
  'seasons:games': (seasonId: number) => seasons.listGames(seasonId),
  'seasons:standings': (seasonId: number) => seasons.standings(seasonId),
  'seasons:regularSeasonComplete': (seasonId: number) => seasons.regularSeasonComplete(seasonId),
  'seasons:startPlayoffs': (seasonId: number) => seasons.startPlayoffs(seasonId),
  'seasons:bracket': (seasonId: number) => seasons.bracket(seasonId),

  'games:get': (gameId: number) => games.getGame(gameId),
  'games:lineups': (gameId: number) => games.getLineups(gameId),
  'games:setLineup': (gameId: number, teamId: number, slots: Parameters<typeof games.setLineup>[2]) =>
    games.setLineup(gameId, teamId, slots),
  'games:autoLineup': (gameId: number, teamId: number) => games.autoLineup(gameId, teamId),
  'games:state': (gameId: number) => games.gameState(gameId),
  'games:atBats': (gameId: number) => games.listAtBats(gameId),
  'games:record': (gameId: number, pa: Parameters<typeof games.recordAtBat>[1]) =>
    games.recordAtBat(gameId, pa),
  'games:undo': (gameId: number) => games.undoAtBat(gameId),
  'games:reset': (gameId: number) => games.resetGame(gameId),
  'games:sim': (gameId: number, seed?: number) => games.simulateGame(gameId, seed),
  'games:simHalf': (gameId: number, seed?: number) => games.simulateHalf(gameId, seed),
  'games:simRemaining': (seasonId: number) => games.simulateRemaining(seasonId),
  'games:box': (gameId: number) => games.boxScore(gameId),
  'games:playByPlay': (gameId: number) => games.playByPlay(gameId),

  'offseason:state': (seasonId: number) => offseason.offseasonState(seasonId),
  'offseason:start': (seasonId: number) => offseason.startOffseason(seasonId),
  'offseason:release': (seasonId: number, teamId: number, playerId: number) =>
    offseason.releasePlayer(seasonId, teamId, playerId),
  'offseason:undoRelease': (seasonId: number, playerId: number) =>
    offseason.undoRelease(seasonId, playerId),
  'offseason:startDraft': (seasonId: number) => offseason.startDraft(seasonId),
  'offseason:draft': (seasonId: number, teamId: number, playerId: number) =>
    offseason.draftPlayer(seasonId, teamId, playerId),
  'offseason:autoPick': (seasonId: number) => offseason.autoPick(seasonId),
  'offseason:autoDraft': (seasonId: number) => offseason.autoDraft(seasonId),
  'offseason:placement': (seasonId: number) => offseason.finalPlacement(seasonId),
  'offseason:playerMoves': (playerId: number) => offseason.playerMoves(playerId),

  'stats:batting': (seasonId: number | null) => stats.battingStats(seasonId),
  'stats:pitching': (seasonId: number | null) => stats.pitchingStats(seasonId),
  'stats:fielding': (seasonId: number | null) => stats.fieldingStats(seasonId),
  'stats:teamRecords': () => stats.teamRecords()
}

/** Run a channel, turning any failure into a clean message the caller can show. */
export function callHandler(channel: string, args: unknown[]): unknown {
  const fn = handlers[channel]
  if (!fn) throw new Error(`Unknown channel: ${channel}`)
  try {
    return (fn as (...a: unknown[]) => unknown)(...args)
  } catch (err) {
    throw new Error(`${channel}: ${err instanceof Error ? err.message : String(err)}`)
  }
}
