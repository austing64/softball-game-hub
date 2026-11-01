import { dbPath } from './db'
import * as allstar from './services/allstar'
import * as awards from './services/awards'
import * as development from './services/development'
import * as effects from './services/effects'
import * as games from './services/games'
import * as history from './services/history'
import * as leagues from './services/leagues'
import * as myteam from './services/myteam'
import * as offseason from './services/offseason'
import * as players from './services/players'
import * as regions from './services/regions'
import * as seasons from './services/seasons'
import * as stats from './services/stats'
import * as teamhistory from './services/teamhistory'
import * as teams from './services/teams'
import { phoneUrl } from './server'
import type { League, NewRegion, StatPhase, TeamElement } from '../shared/types'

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

  'regions:list': () => regions.listRegions(),
  'regions:current': () => regions.currentRegion(),
  'regions:suggestName': () => regions.suggestName(),
  'regions:create': (input: NewRegion) => regions.createRegion(input),
  'regions:open': (id: string) => regions.openRegion(id),
  'regions:rename': (id: string, name: string) => regions.renameRegion(id, name),
  'regions:delete': (id: string) => regions.deleteRegion(id),

  'players:list': () => players.listPlayers(),
  'players:get': (id: number) => players.getPlayer(id),
  'players:create': (input: Parameters<typeof players.createPlayer>[0]) => players.createPlayer(input),
  'players:update': (id: number, input: Parameters<typeof players.updatePlayer>[1]) =>
    players.updatePlayer(id, input),
  'players:delete': (id: number) => players.deletePlayer(id),
  'players:generate': (opts: Parameters<typeof players.generate>[0]) => players.generate(opts),
  'players:seedTrainers': () => players.seedTrainers(),
  'players:ratingChanges': (playerId: number) => development.playerRatingChanges(playerId),

  'teams:list': () => teams.listTeams(),
  'teams:get': (id: number) => teams.getTeam(id),
  'teams:create': (
    name: string,
    color: string,
    element?: TeamElement,
    pokemon?: string | null,
    league?: League
  ) => teams.createTeam(name, color, element, pokemon, league),
  'teams:update': (id: number, name: string, color: string, element?: TeamElement, pokemon?: string | null) =>
    teams.updateTeam(id, name, color, element, pokemon),
  'teams:delete': (id: number) => teams.deleteTeam(id),
  'teams:roster': (teamId: number) => teams.getRoster(teamId),
  'teams:setRoster': (teamId: number, playerIds: number[]) => teams.setRoster(teamId, playerIds),
  'teams:playerTeamMap': () => teams.playerTeamMap(),
  'teams:suggestRoster': (teamId: number, keepIds: number[]) => teams.suggestRoster(teamId, keepIds),
  'teams:autoCompleteRosters': () => teams.autoCompleteRosters(),
  'teams:setLeague': (teamId: number, league: League) => teams.setLeague(teamId, league),
  'teams:autoSplitLeagues': () => teams.autoSplitLeagues(),

  'effects:game': (gameId: number) => effects.gameEffectsForPage(gameId),
  'effects:active': (playerId?: number) => effects.activeEffects(playerId),

  'leagues:pools': () => leagues.poolSummary(),
  'leagues:sortPlayers': () => leagues.sortPlayers(),
  'leagues:promotion': (seasonId: number) => leagues.promotionPlan(seasonId),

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
  'seasons:setMyTeam': (seasonId: number, teamId: number | null) => myteam.setMyTeam(seasonId, teamId),

  'myTeam:hub': (seasonId: number) => myteam.hub(seasonId),
  'myTeam:lineup': (seasonId: number) => myteam.lineup(seasonId),
  'myTeam:setLineup': (seasonId: number, slots: Parameters<typeof myteam.setLineup>[1]) =>
    myteam.setLineup(seasonId, slots),
  'myTeam:resetLineup': (seasonId: number) => myteam.resetLineup(seasonId),
  'myTeam:prepareGame': (gameId: number) => myteam.prepareGame(gameId),
  'myTeam:playRound': (seasonId: number, simulateMine: boolean, playedGameId?: number) =>
    myteam.playRound(seasonId, simulateMine, playedGameId),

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
  'games:simPA': (gameId: number, seed?: number) => games.simulateNextPA(gameId, seed),
  'games:simRemaining': (seasonId: number) => games.simulateRemaining(seasonId),
  'games:box': (gameId: number) => games.boxScore(gameId),
  'games:playByPlay': (gameId: number) => games.playByPlay(gameId),
  'games:ratingChanges': (gameId: number) => development.gameRatingChanges(gameId),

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

  'stats:batting': (seasonId: number | null, phase?: StatPhase) => stats.battingStats(seasonId, phase),
  'stats:pitching': (seasonId: number | null, phase?: StatPhase) => stats.pitchingStats(seasonId, phase),
  'stats:fielding': (seasonId: number | null, phase?: StatPhase) => stats.fieldingStats(seasonId, phase),
  'stats:teamRecords': () => stats.teamRecords(),
  'stats:player': (playerId: number, seasonId: number | null) => stats.playerStats(playerId, seasonId),

  'players:story': (playerId: number) => history.playerStory(playerId),
  'teams:story': (teamId: number) => teamhistory.teamStory(teamId),
  'awards:season': (seasonId: number) => awards.seasonAwards(seasonId),
  'awards:all': () => awards.allAwards(),
  'allstar:game': (seasonId: number) => allstar.allStarGame(seasonId)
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
