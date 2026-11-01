import type {
  ActiveEffect,
  AllStarGame,
  AtBatFull,
  BattingStats,
  BoxScore,
  BracketEntry,
  FieldingStats,
  GameEffect,
  GameState,
  GameWithTeams,
  LineupInput,
  League,
  LineupSlot,
  MyTeamHub,
  RoundResult,
  NewPlayer,
  OffseasonState,
  PitchingStats,
  Placement,
  PlayByPlayEntry,
  NewRegion,
  Player,
  PlayerStatLines,
  PlayerStory,
  PoolSummary,
  PromotionPlan,
  RatingChange,
  Region,
  RegionCreated,
  RegionSummary,
  RosterFillResult,
  RosterMove,
  Season,
  SeasonAward,
  SimStep,
  StatPhase,
  Team,
  TeamElement,
  TeamRecord,
  TeamStanding,
  TeamStory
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
      dbPath: () => invoke<string | null>('app:dbPath'),
      /** The address to type into a phone on the same Wi-Fi, or null if the server is off. */
      phoneUrl: () => invoke<string | null>('app:phoneUrl')
    },

    /** Buffs and debuffs: what players carried into a game, and what they carry now. */
    effects: {
      game: (gameId: number) => invoke<GameEffect[]>('effects:game', gameId),
      active: (playerId?: number) => invoke<ActiveEffect[]>('effects:active', playerId)
    },

    /** Each region is a league universe of its own; everything else reads the open one. */
    regions: {
      list: () => invoke<RegionSummary[]>('regions:list'),
      current: () => invoke<Region | null>('regions:current'),
      suggestName: () => invoke<string>('regions:suggestName'),
      create: (input: NewRegion) => invoke<RegionCreated>('regions:create', input),
      open: (id: string) => invoke<Region>('regions:open', id),
      rename: (id: string, name: string) => invoke<Region>('regions:rename', id, name),
      delete: (id: string) => invoke<void>('regions:delete', id)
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
      }) => invoke<Player[]>('players:generate', opts),
      /** Add every stock trainer not already in the league. See engine/trainers.ts. */
      seedTrainers: () => invoke<{ added: number; total: number }>('players:seedTrainers'),
      ratingChanges: (playerId: number) => invoke<RatingChange[]>('players:ratingChanges', playerId)
    },

    teams: {
      list: () => invoke<Team[]>('teams:list'),
      get: (id: number) => invoke<Team | undefined>('teams:get', id),
      create: (
        name: string,
        color: string,
        element?: TeamElement,
        pokemon?: string | null,
        league?: League
      ) => invoke<Team>('teams:create', name, color, element, pokemon, league),
      update: (id: number, name: string, color: string, element?: TeamElement, pokemon?: string | null) =>
        invoke<Team>('teams:update', id, name, color, element, pokemon),
      remove: (id: number) => invoke<void>('teams:delete', id),
      roster: (teamId: number) => invoke<Player[]>('teams:roster', teamId),
      setRoster: (teamId: number, playerIds: number[]) =>
        invoke<Player[]>('teams:setRoster', teamId, playerIds),
      playerTeamMap: () => invoke<Record<number, number>>('teams:playerTeamMap'),
      /** The ticked players plus free agents at random up to a full roster. Not saved. */
      suggestRoster: (teamId: number, keepIds: number[]) => invoke<number[]>('teams:suggestRoster', teamId, keepIds),
      /** Top up every short roster from the free agents, and save. */
      autoCompleteRosters: () => invoke<RosterFillResult>('teams:autoCompleteRosters'),
      /** Move a team to the other league, from next season on. */
      setLeague: (teamId: number, league: League) => invoke<Team>('teams:setLeague', teamId, league),
      /** Stronger half of the teams to the majors, the rest to the minors. */
      autoSplitLeagues: () => invoke<Team[]>('teams:autoSplitLeagues')
    },

    leagues: {
      /** Where the major/minor cutoff line sits and how the player base is graded around it. */
      pools: () => invoke<PoolSummary>('leagues:pools'),
      /** Re-grade every player into the major or minor pool, with fresh scouting noise. */
      sortPlayers: () => invoke<PoolSummary>('leagues:sortPlayers'),
      /** Promotion and relegation for a two-league season; null for a one-league season. */
      promotion: (seasonId: number) => invoke<PromotionPlan | null>('leagues:promotion', seasonId)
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
      bracket: (seasonId: number) => invoke<BracketEntry[]>('seasons:bracket', seasonId),
      /** Pick the club to run from the My Team hub; null to stop managing one. */
      setMyTeam: (seasonId: number, teamId: number | null) =>
        invoke<Season>('seasons:setMyTeam', seasonId, teamId)
    },

    myTeam: {
      hub: (seasonId: number) => invoke<MyTeamHub>('myTeam:hub', seasonId),
      lineup: (seasonId: number) => invoke<LineupInput[] | null>('myTeam:lineup', seasonId),
      setLineup: (seasonId: number, slots: LineupInput[]) =>
        invoke<LineupInput[]>('myTeam:setLineup', seasonId, slots),
      resetLineup: (seasonId: number) => invoke<void>('myTeam:resetLineup', seasonId),
      /** Set both lineups so the game opens ready to play. */
      prepareGame: (gameId: number) => invoke<GameWithTeams>('myTeam:prepareGame', gameId),
      /**
       * Finish the current round: the team's own game (simulated, or already played by hand as
       * playedGameId), then everyone else's. Returns the tables before and after.
       */
      playRound: (seasonId: number, simulateMine: boolean, playedGameId?: number) =>
        invoke<RoundResult>('myTeam:playRound', seasonId, simulateMine, playedGameId)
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
      /** Simulate and save one plate appearance — the autoplay broadcast's step. */
      simPA: (gameId: number, seed?: number) => invoke<SimStep>('games:simPA', gameId, seed),
      simRemaining: (seasonId: number) => invoke<number>('games:simRemaining', seasonId),
      box: (gameId: number) => invoke<BoxScore>('games:box', gameId),
      playByPlay: (gameId: number) => invoke<PlayByPlayEntry[]>('games:playByPlay', gameId),
      /** Who developed, and why, when this game went final. */
      ratingChanges: (gameId: number) => invoke<RatingChange[]>('games:ratingChanges', gameId)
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
      batting: (seasonId: number | null, phase: StatPhase = 'all') =>
        invoke<BattingStats[]>('stats:batting', seasonId, phase),
      pitching: (seasonId: number | null, phase: StatPhase = 'all') =>
        invoke<PitchingStats[]>('stats:pitching', seasonId, phase),
      fielding: (seasonId: number | null, phase: StatPhase = 'all') =>
        invoke<FieldingStats[]>('stats:fielding', seasonId, phase),
      teamRecords: () => invoke<TeamRecord[]>('stats:teamRecords'),
      /** One player's lines for a season, or career when seasonId is null. */
      player: (playerId: number, seasonId: number | null) =>
        invoke<PlayerStatLines>('stats:player', playerId, seasonId)
    },

    history: {
      /** A player's whole career, told in order: games, seasons, moves and honours. */
      story: (playerId: number) => invoke<PlayerStory | null>('players:story', playerId),
      /** A club's whole history in the open region: every season, every turn, every star. */
      teamStory: (teamId: number) => invoke<TeamStory | null>('teams:story', teamId)
    },

    awards: {
      /** A completed season's awards; empty until the season is complete. */
      season: (seasonId: number) => invoke<SeasonAward[]>('awards:season', seasonId),
      /** Every completed season's awards, newest season first. */
      all: () => invoke<SeasonAward[]>('awards:all')
    },

    allstar: {
      game: (seasonId: number) => invoke<AllStarGame | null>('allstar:game', seasonId)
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
    // JSON turns an undefined argument into null, and a null skips the handler's default —
    // a left-out seed would arrive as seed 0 and roll the same dice every time. So drop the
    // trailing left-out arguments rather than send them.
    let n = args.length
    while (n > 0 && args[n - 1] === undefined) n--
    const res = await fetch(`${baseUrl}/api/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args: args.slice(0, n) })
    })

    const payload = (await res.json()) as { ok: boolean; data?: T; error?: string }
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error ?? `${channel} failed (${res.status})`)
    }
    return payload.data as T
  }
}
