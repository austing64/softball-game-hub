import type {
  AtBatFull,
  BattingStats,
  BoxScore,
  BracketEntry,
  FieldingStats,
  GameState,
  GameWithTeams,
  LineupInput,
  LineupSlot,
  NewPlayer,
  OffseasonState,
  PitchingStats,
  Placement,
  PlayByPlayEntry,
  Player,
  RosterMove,
  Season,
  Team,
  TeamRecord,
  TeamStanding
} from './types'
import type { ArchetypeKey } from './engine/generate'
import type { SimPA } from './engine/simulate'

/** How a call actually reaches the database. Electron sends it over IPC; a phone browser
 *  posts it to the desktop over HTTP. Neither the API below nor the React code cares which. */
export type Invoke = <T>(channel: string, ...args: unknown[]) => Promise<T>

/**
 * The one and only definition of what the front end can ask for. The preload builds this over
 * IPC, and the browser build wraps it over fetch — so the two transports can never drift apart,
 * because there is only one list.
 */
export function createApi(invoke: Invoke) {
  return {
    app: {
      dbPath: () => invoke<string>('app:dbPath'),
      /** The address to type into a phone on the same Wi-Fi, or null if the server is off. */
      phoneUrl: () => invoke<string | null>('app:phoneUrl')
    },

    players: {
      list: () => invoke<Player[]>('players:list'),
      get: (id: number) => invoke<Player | undefined>('players:get', id),
      create: (input: NewPlayer) => invoke<Player>('players:create', input),
      update: (id: number, input: NewPlayer) => invoke<Player>('players:update', id, input),
      remove: (id: number) => invoke<void>('players:delete', id),
      generate: (opts: {
        count: number
        minQuality: number
        maxQuality: number
        archetype: ArchetypeKey | null
      }) => invoke<Player[]>('players:generate', opts)
    },

    teams: {
      list: () => invoke<Team[]>('teams:list'),
      get: (id: number) => invoke<Team | undefined>('teams:get', id),
      create: (name: string, color: string) => invoke<Team>('teams:create', name, color),
      update: (id: number, name: string, color: string) =>
        invoke<Team>('teams:update', id, name, color),
      remove: (id: number) => invoke<void>('teams:delete', id),
      roster: (teamId: number) => invoke<Player[]>('teams:roster', teamId),
      setRoster: (teamId: number, playerIds: number[]) =>
        invoke<Player[]>('teams:setRoster', teamId, playerIds),
      playerTeamMap: () => invoke<Record<number, number>>('teams:playerTeamMap')
    },

    seasons: {
      list: () => invoke<Season[]>('seasons:list'),
      get: (id: number) => invoke<Season | undefined>('seasons:get', id),
      create: (name: string) => invoke<Season>('seasons:create', name),
      remove: (id: number) => invoke<void>('seasons:delete', id),
      start: (seasonId: number, teamIds: number[]) =>
        invoke<GameWithTeams[]>('seasons:start', seasonId, teamIds),
      teamIds: (seasonId: number) => invoke<number[]>('seasons:teamIds', seasonId),
      games: (seasonId: number) => invoke<GameWithTeams[]>('seasons:games', seasonId),
      standings: (seasonId: number) => invoke<TeamStanding[]>('seasons:standings', seasonId),
      regularSeasonComplete: (seasonId: number) =>
        invoke<boolean>('seasons:regularSeasonComplete', seasonId),
      startPlayoffs: (seasonId: number) => invoke<GameWithTeams[]>('seasons:startPlayoffs', seasonId),
      bracket: (seasonId: number) => invoke<BracketEntry[]>('seasons:bracket', seasonId)
    },

    games: {
      get: (gameId: number) => invoke<GameWithTeams | undefined>('games:get', gameId),
      lineups: (gameId: number) =>
        invoke<{ away: LineupSlot[]; home: LineupSlot[] }>('games:lineups', gameId),
      setLineup: (gameId: number, teamId: number, slots: LineupInput[]) =>
        invoke<LineupSlot[]>('games:setLineup', gameId, teamId, slots),
      autoLineup: (gameId: number, teamId: number) =>
        invoke<LineupSlot[]>('games:autoLineup', gameId, teamId),
      state: (gameId: number) => invoke<GameState>('games:state', gameId),
      atBats: (gameId: number) => invoke<AtBatFull[]>('games:atBats', gameId),
      record: (gameId: number, pa: SimPA) => invoke<GameWithTeams>('games:record', gameId, pa),
      undo: (gameId: number) => invoke<GameWithTeams>('games:undo', gameId),
      reset: (gameId: number) => invoke<GameWithTeams>('games:reset', gameId),
      sim: (gameId: number, seed?: number) => invoke<GameWithTeams>('games:sim', gameId, seed),
      simHalf: (gameId: number, seed?: number) => invoke<GameWithTeams>('games:simHalf', gameId, seed),
      simRemaining: (seasonId: number) => invoke<number>('games:simRemaining', seasonId),
      box: (gameId: number) => invoke<BoxScore>('games:box', gameId),
      playByPlay: (gameId: number) => invoke<PlayByPlayEntry[]>('games:playByPlay', gameId)
    },

    offseason: {
      state: (seasonId: number) => invoke<OffseasonState | null>('offseason:state', seasonId),
      start: (seasonId: number) => invoke<OffseasonState>('offseason:start', seasonId),
      release: (seasonId: number, teamId: number, playerId: number) =>
        invoke<OffseasonState>('offseason:release', seasonId, teamId, playerId),
      undoRelease: (seasonId: number, playerId: number) =>
        invoke<OffseasonState>('offseason:undoRelease', seasonId, playerId),
      startDraft: (seasonId: number) => invoke<OffseasonState>('offseason:startDraft', seasonId),
      draft: (seasonId: number, teamId: number, playerId: number) =>
        invoke<OffseasonState>('offseason:draft', seasonId, teamId, playerId),
      autoPick: (seasonId: number) => invoke<OffseasonState>('offseason:autoPick', seasonId),
      autoDraft: (seasonId: number) => invoke<OffseasonState>('offseason:autoDraft', seasonId),
      placement: (seasonId: number) => invoke<Placement[]>('offseason:placement', seasonId),
      playerMoves: (playerId: number) => invoke<RosterMove[]>('offseason:playerMoves', playerId)
    },

    stats: {
      batting: (seasonId: number | null) => invoke<BattingStats[]>('stats:batting', seasonId),
      pitching: (seasonId: number | null) => invoke<PitchingStats[]>('stats:pitching', seasonId),
      fielding: (seasonId: number | null) => invoke<FieldingStats[]>('stats:fielding', seasonId),
      teamRecords: () => invoke<TeamRecord[]>('stats:teamRecords')
    }
  }
}

export type Api = ReturnType<typeof createApi>

/**
 * The browser transport: post the call to the desktop, which is running the server.
 * Used when the page is opened from a phone rather than inside Electron.
 */
export function httpInvoke(baseUrl = ''): Invoke {
  return async <T,>(channel: string, ...args: unknown[]): Promise<T> => {
    const res = await fetch(`${baseUrl}/api/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args })
    })

    const payload = (await res.json()) as { ok: boolean; data?: T; error?: string }
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error ?? `${channel} failed (${res.status})`)
    }
    return payload.data as T
  }
}
