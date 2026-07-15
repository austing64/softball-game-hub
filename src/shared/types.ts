export type Gender = 'M' | 'F' | 'X'

export type AttributeKey =
  | 'contact'
  | 'power'
  | 'eye'
  | 'speed'
  | 'fielding'
  | 'arm'
  | 'control'
  | 'velocity'

export type Ratings = Record<AttributeKey, number>

export interface Player extends Ratings {
  id: number
  name: string
  gender: Gender
  created_at: string
}

export type NewPlayer = Omit<Player, 'id' | 'created_at'>

export interface Team {
  id: number
  name: string
  color: string
  created_at: string
}

export type SeasonStatus = 'setup' | 'regular' | 'playoffs' | 'complete'

export interface Season {
  id: number
  name: string
  status: SeasonStatus
  created_at: string
}

export type RoundType = 'regular' | 'semifinal' | 'championship'
export type GameStatus = 'scheduled' | 'in_progress' | 'final'

export interface Game {
  id: number
  season_id: number
  away_team_id: number
  home_team_id: number
  round_type: RoundType
  series_id: string | null
  series_game_no: number | null
  round_no: number
  status: GameStatus
  away_score: number
  home_score: number
  innings_played: number
  played_at: string | null
}

/** A game row joined with the two team names, for list views. */
export interface GameWithTeams extends Game {
  away_team_name: string
  home_team_name: string
  away_team_color: string
  home_team_color: string
}

export type Half = 'top' | 'bottom'

/** The nine fielding positions, by their traditional scorekeeping numbers. */
export const POSITIONS = [
  { num: 1, code: 'P', label: 'Pitcher' },
  { num: 2, code: 'C', label: 'Catcher' },
  { num: 3, code: '1B', label: 'First Base' },
  { num: 4, code: '2B', label: 'Second Base' },
  { num: 5, code: '3B', label: 'Third Base' },
  { num: 6, code: 'SS', label: 'Shortstop' },
  { num: 7, code: 'LF', label: 'Left Field' },
  { num: 8, code: 'CF', label: 'Center Field' },
  { num: 9, code: 'RF', label: 'Right Field' }
] as const

export interface LineupSlot {
  game_id: number
  team_id: number
  player_id: number
  batting_order: number // 1-9
  position: number // 1-9, see POSITIONS
  player_name?: string
}

/**
 * Every way a plate appearance can end. `advance.ts` maps each of these to a
 * default baserunner advancement, and `outcomes.ts` maps them to scorecard
 * notation and to how they count in the box score.
 */
export type OutcomeKind =
  | 'single'
  | 'double'
  | 'triple'
  | 'homerun'
  | 'walk'
  | 'strikeout'
  | 'groundout'
  | 'flyout'
  | 'lineout'
  | 'popout'
  | 'sacfly'
  | 'error'
  | 'fielders_choice'

export type PitchKind = 'ball' | 'strike' | 'foul' | 'in_play'

export interface Pitch {
  seq: number
  kind: PitchKind
}

export interface RunnerEvent {
  runner_id: number
  from_base: number // 0 = batter at the plate, 1-3 = on base
  to_base: number // 1-3 = safe on base, 4 = scored, -1 = put out
  scored: boolean
  out_on_play: boolean
}

export interface AtBat {
  id: number
  game_id: number
  inning: number
  half: Half
  batting_team_id: number
  batter_id: number
  pitcher_id: number | null
  order_slot: number
  seq: number
  balls: number
  strikes: number
  outcome: OutcomeKind
  /** Traditional fielder notation for the play, e.g. "6-3" or "F8". */
  fielders: string | null
  rbi: number
  outs_before: number
  outs_recorded: number
  runs_scored: number
}

/** An at-bat plus its pitch sequence and runner movement, as the scorecard needs it. */
export interface AtBatFull extends AtBat {
  pitches: Pitch[]
  runners: RunnerEvent[]
}

/** A runner standing on a base: which player, and which lineup slot they occupy. */
export interface Runner {
  player_id: number
  order_slot: number
}

/** The complete live state of a game in progress. Pure data — see engine/state.ts. */
export interface GameState {
  inning: number
  half: Half
  outs: number
  balls: number
  strikes: number
  /** bases[0] = first, bases[1] = second, bases[2] = third. */
  bases: [Runner | null, Runner | null, Runner | null]
  awayScore: number
  homeScore: number
  /** Index into each team's batting order, 0-8. */
  lineupIdx: { away: number; home: number }
  isOver: boolean
}

export interface BattingStats {
  player_id: number
  player_name: string
  g: number
  pa: number
  ab: number
  r: number
  h: number
  singles: number
  doubles: number
  triples: number
  hr: number
  rbi: number
  bb: number
  k: number
  avg: number
  obp: number
  slg: number
  ops: number
}

export interface PitchingStats {
  player_id: number
  player_name: string
  g: number
  outs: number
  ip: number
  r: number
  h: number
  k: number
  bb: number
  hr: number
  era: number
  whip: number
}

export interface FieldingStats {
  player_id: number
  player_name: string
  g: number
  po: number
  a: number
  e: number
  fpct: number
}

export interface TeamStanding {
  team_id: number
  team_name: string
  color: string
  w: number
  l: number
  t: number
  pct: number
  gp: number
  rs: number
  ra: number
  diff: number
  gb: number
  streak: string
}

export interface TeamRecord {
  team_id: number
  team_name: string
  w: number
  l: number
  t: number
  rs: number
  ra: number
  titles: number
}

/** One team's assignment for a game: who bats where, and who plays which position. */
export interface LineupInput {
  player_id: number
  batting_order: number
  position: number
}

/** Where a best-of-three playoff series stands. */
export interface SeriesState {
  series_id: string
  wins: Record<number, number>
  decided: boolean
  winner: number | null
  loser: number | null
  gamesPlayed: number
}

export interface BracketEntry {
  series_id: string
  label: string
  state: SeriesState | null
}

export interface BoxBattingLine {
  player_id: number
  player_name: string
  order_slot: number
  position: number
  ab: number
  r: number
  h: number
  rbi: number
  bb: number
  k: number
}

export interface BoxPitchingLine {
  player_id: number
  player_name: string
  outs: number
  h: number
  r: number
  bb: number
  k: number
  hr: number
}

export interface BoxScore {
  game: GameWithTeams
  /** Runs per inning; null where a half-inning was never played. */
  line: { away: (number | null)[]; home: (number | null)[] }
  totals: {
    away: { r: number; h: number; e: number }
    home: { r: number; h: number; e: number }
  }
  batting: { away: BoxBattingLine[]; home: BoxBattingLine[] }
  pitching: { away: BoxPitchingLine[]; home: BoxPitchingLine[] }
}

/** An at-bat with the batter's name attached, for the play-by-play feed. */
export interface PlayByPlayEntry extends AtBatFull {
  batter_name: string
}

// ---------------------------------------------------------------------------
// The offseason
// ---------------------------------------------------------------------------

/** Nine to field a lineup, ten on the roster at most. */
export const ROSTER_MIN = 9
export const ROSTER_MAX = 10

/** The most players a team may cut in one offseason. */
export const MAX_RELEASES = 2

export type OffseasonPhase = 'release' | 'draft' | 'done'

export interface RosterMove {
  id: number
  season_id: number
  player_id: number
  kind: 'release' | 'draft'
  from_team_id: number | null
  to_team_id: number | null
  pick_no: number | null
  created_at: string
  player_name: string
  from_team_name: string | null
  to_team_name: string | null
}

/** Where a team finished the season, which is what sets the draft order. */
export interface Placement {
  team_id: number
  team_name: string
  color: string
  /** 1 = champion. */
  place: number
  /** How they got there: 'Champion', 'Runner-up', 'Lost semifinal', 'Missed playoffs'. */
  label: string
}

export interface DraftTeam {
  team_id: number
  team_name: string
  color: string
  /** Where they finished last season. */
  place: number
  /** Roster size right now, during the offseason. */
  size: number
  released: Player[]
  drafted: Player[]
  /** True when they must still take a player to get back to ROSTER_MIN. */
  mustDraft: boolean
  /** True when they may still take a player (under ROSTER_MAX). */
  canDraft: boolean
}

export interface OffseasonState {
  season_id: number
  season_name: string
  phase: OffseasonPhase
  /** Everyone not currently on a team — the recruit pool. */
  pool: Player[]
  /** Teams in draft order: worst finisher picks first. */
  teams: DraftTeam[]
  /** Whose turn it is, or null when the draft is over or hasn't started. */
  onTheClock: number | null
  /**
   * Players the team on the clock may not take, because it released them this offseason.
   * Empty when the escape hatch is open — see offseason.ts.
   */
  blockedForClock: number[]
  /** The next overall pick number. */
  nextPick: number
  moves: RosterMove[]
}
