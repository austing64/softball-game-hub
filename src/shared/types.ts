import type { SimPA } from './engine/simulate'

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
  /** Trainer sprite key (see engine/trainers.ts), or null for a player with no portrait. */
  sprite: string | null
  /**
   * Which talent pool the pre-season sort put them in (see engine/leagues.ts), or null if they
   * haven't been sorted yet. It is a scouting grade, not a roster: a minor-league-grade player
   * can still be on a major-league team.
   */
  league?: League | null
  /** 1 if named a potential star on promotion (see engine/leagues.ts). */
  potential_star?: number
  created_at: string
}

export type NewPlayer = Omit<Player, 'id' | 'created_at' | 'sprite' | 'league' | 'potential_star'> & {
  sprite?: string | null
}

// ---------------------------------------------------------------------------
// Leagues
// ---------------------------------------------------------------------------

/** Two tiers. Every team plays in one; every player is graded into one for the draft pools. */
export type League = 'major' | 'minor'

export const LEAGUES: readonly League[] = ['major', 'minor']

export const LEAGUE_LABEL: Record<League, string> = { major: 'Major League', minor: 'Minor League' }

/** Where the pre-season sort currently draws its line, and how the player base falls around it. */
export interface PoolSummary {
  /** The overall rating the cutoff sits at. */
  line: number
  /** How far either way scouting can misjudge a player, as a fraction (0.12 = ±12%). */
  variance: number
  /** Share of the player base the line aims to put in the majors. */
  majorShare: number
  /** The overall range in which a player could be sorted either way. */
  bubble: [number, number]
  major: number
  minor: number
  unsorted: number
}

/** A team moving between leagues at the end of a season. */
export interface LeagueMove {
  season_id: number
  team_id: number
  team_name: string
  color: string
  element: TeamElement
  pokemon: string | null
  from_league: League
  to_league: League
}

/** Who goes up and who comes down after a two-league season. */
export interface PromotionPlan {
  /** How many teams swap each way. */
  spots: number
  /** Top of the minor league, best first. */
  promoted: TeamStanding[]
  /** Bottom of the major league, worst last. */
  relegated: TeamStanding[]
  /** True once every regular-season game is final, so the plan can no longer change. */
  settled: boolean
  /** True once the offseason has started and the teams have actually moved. */
  applied: boolean
}

/** The eighteen Pokémon types. A team's element themes its badge and its autoplay effects. */
export type TeamElement =
  | 'normal'
  | 'fire'
  | 'water'
  | 'grass'
  | 'electric'
  | 'ice'
  | 'fighting'
  | 'poison'
  | 'ground'
  | 'flying'
  | 'psychic'
  | 'bug'
  | 'rock'
  | 'ghost'
  | 'dragon'
  | 'dark'
  | 'steel'
  | 'fairy'

/** What a team badge needs to draw itself; every row that names a team carries these. */
export interface TeamIdentity {
  name: string
  color: string
  element: TeamElement
  /** Showdown sprite id of the team's Pokémon (see engine/pokemon.ts), or null for none. */
  pokemon: string | null
}

export interface Team extends TeamIdentity {
  id: number
  /** The league the team plays in next. A season keeps its own copy in season_teams. */
  league: League
  created_at: string
}

export type SeasonStatus = 'setup' | 'regular' | 'playoffs' | 'complete'

export interface Season {
  id: number
  name: string
  status: SeasonStatus
  created_at: string
  /** The club the user manages this season from the My Team hub, if they picked one. */
  my_team_id: number | null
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
  away_team_element: TeamElement
  home_team_element: TeamElement
  away_team_pokemon: string | null
  home_team_pokemon: string | null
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
  player_sprite?: string | null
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
  sf: number
  /** Total bases. */
  tb: number
  avg: number
  obp: number
  slg: number
  ops: number
}

/** Which games a stat line counts: the whole season, the regular season, or the playoffs. */
export type StatPhase = 'all' | 'regular' | 'playoffs'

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
  /**
   * Decisions. Each side's pitcher of record is whoever got the most outs for it; the winners'
   * takes the win and the losers' the loss. A tie decides nothing.
   */
  w: number
  l: number
  /** Complete games: every out their side recorded. */
  cg: number
  /** Complete games without allowing a run. */
  sho: number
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

/** One autoplay step: the plate appearance just simulated and saved, and the state either side. */
export interface SimStep {
  pa: SimPA
  before: GameState
  after: GameState
  game: GameWithTeams
}

/** One player's stat lines for a single scope (a season, or career). */
export interface PlayerStatLines {
  batting: BattingStats | null
  pitching: PitchingStats | null
  fielding: FieldingStats | null
}

export interface TeamStanding {
  team_id: number
  team_name: string
  color: string
  element: TeamElement
  pokemon: string | null
  /** The league the team played this season in. */
  league: League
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
  color: string
  element: TeamElement
  pokemon: string | null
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
  batter_sprite: string | null
}

/** One rating nudged by how a player performed in a finalized game. See engine/development.ts. */
export interface RatingChange {
  game_id: number
  player_id: number
  attribute: AttributeKey
  delta: number
  /** Why it moved, in a few words: "2 extra-base hits", "4 walks allowed". */
  reason: string
  player_name?: string
  player_sprite?: string | null
}

// ---------------------------------------------------------------------------
// Buffs and debuffs (engine/effects.ts)
// ---------------------------------------------------------------------------

export type EffectKind = 'buff' | 'debuff' | 'mixed'

/** A condition a player carried into one game. */
export interface GameEffect {
  game_id: number
  player_id: number
  player_name: string
  player_sprite: string | null
  team_id: number
  /** Key into EFFECTS. */
  effect: string
  /** Games it lasts in all, or null for the rest of the season. */
  duration: number | null
  /** Which of those games this one was: 1 for the game it was picked up in. */
  game_no: number
}

/** A condition a player is carrying now. */
export interface ActiveEffect {
  player_id: number
  effect: string
  duration: number | null
  /** Games it has been carried into so far. */
  games_used: number
  season_id: number
}

// ---------------------------------------------------------------------------
// The offseason
// ---------------------------------------------------------------------------

/** Nine to field a lineup, ten on the roster at most. */
export const ROSTER_MIN = 9
export const ROSTER_MAX = 10

/** What auto-completing every roster did: how many free agents went out, and who is still short. */
export interface RosterFillResult {
  added: number
  /** Teams still under ROSTER_MIN because the free agents ran out. */
  short: { team_id: number; team_name: string; size: number }[]
}

/** A region: a league universe of its own, kept in its own save file. */
export interface Region {
  id: string
  name: string
  created_at: string
}

/** A region as the region picker shows it. Counts are null if its save couldn't be read. */
export interface RegionSummary extends Region {
  active: boolean
  teams: number | null
  players: number | null
  seasons: number | null
  /** A few of its teams, for the picker's badges. */
  badges: TeamIdentity[]
}

export interface NewRegion {
  name: string
  /** Teams to make and fill from the trainers. 0 leaves the region with players only. */
  teams: number
  /** Split the teams into the Major and Minor leagues by roster strength. */
  splitLeagues?: boolean
}

export interface RegionCreated {
  region: Region
  players: number
  teams: number
  /** Teams left under the roster minimum, should the trainers run out. */
  short: RosterFillResult['short']
}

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
  element: TeamElement
  pokemon: string | null
  /** 1 = champion. */
  place: number
  /** How they got there: 'Champion', 'Runner-up', 'Lost semifinal', 'Missed playoffs', ... */
  label: string
  /** The league they played the season in. */
  league: League
}

export interface DraftTeam {
  team_id: number
  team_name: string
  color: string
  element: TeamElement
  pokemon: string | null
  /** Where they finished last season. */
  place: number
  /** The league they play in now — after promotion and relegation — which is the pool they draft from. */
  league: League
  /** Roster size right now, during the offseason. */
  size: number
  released: Player[]
  drafted: Player[]
  /**
   * The players this team cuts on its own when the draft starts — its weakest performers of the
   * season — because nobody has made its cuts. Empty once it has released anyone, for the team
   * you manage, and outside the release phase.
   */
  autoCut: number[]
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
  /** Teams promoted or relegated when this offseason opened. */
  leagueMoves: LeagueMove[]
  /** What each promoted team's top performer got out of it. */
  potentialAwards: PotentialAward[]
}

/**
 * How a promoted team's potential-star pick went: awarded (won the 70% roll), missed (lost it),
 * blocked (the roster already had a star or potential star), or none (nobody had played).
 */
export type PotentialOutcome = 'awarded' | 'missed' | 'blocked' | 'none'

export interface PotentialAward {
  season_id: number
  team_id: number
  team_name: string
  color: string
  element: TeamElement
  pokemon: string | null
  outcome: PotentialOutcome
  /** The team's top performer, or null when nobody played. */
  player_id: number | null
  player_name: string | null
  player_sprite: string | null
  /** Runs the top performer was worth over the season. */
  value: number | null
  /** The star or potential star already on the roster, for a blocked team. */
  blocked_by: number | null
  blocked_by_name: string | null
}

// ---------------------------------------------------------------------------
// Season awards
// ---------------------------------------------------------------------------

export type AwardKey =
  | 'mvp'
  | 'pitcher'
  | 'batting_title'
  | 'hr'
  | 'rbi'
  | 'hits'
  | 'runs'
  | 'strikeouts'
  | 'wins'
  | 'gold_glove'
  | 'rookie'
  | 'improved'
  | 'finals_mvp'
  | 'allstar_mvp'

/** One award handed out at the end of a season. Stat crowns can be shared on a tie. */
export interface SeasonAward {
  season_id: number
  season_name: string
  key: AwardKey
  /** The league it was given in, or null for awards across both (Finals MVP, All-Star MVP). */
  league: League | null
  player_id: number
  player_name: string
  player_sprite: string | null
  team_id: number | null
  team_name: string | null
  color: string | null
  element: TeamElement | null
  pokemon: string | null
  /** The line that won it, e.g. "14 HR" or ".412 AVG". */
  stat: string
}

// ---------------------------------------------------------------------------
// The All-Star Game
// ---------------------------------------------------------------------------

export interface AllStarPlayer {
  season_id: number
  player_id: number
  player_name: string
  player_sprite: string | null
  team_id: number | null
  team_name: string | null
  color: string | null
  element: TeamElement | null
  pokemon: string | null
  squad: 'away' | 'home'
  captain: boolean
  batting_order: number
  position: number
  /** Why they were picked: a top performer, or one of the season's most improved. */
  selection: 'performance' | 'improved'
  /** Regular-season runs worth. */
  value: number
  /** Overall rating gained over the season. */
  improvement: number
  ab: number
  h: number
  hr: number
  rbi: number
  bb: number
  k: number
  r: number
  tb: number
  outs: number
  runs_allowed: number
  hits_allowed: number
  pitch_k: number
}

export interface AllStarGame {
  season_id: number
  away_name: string
  home_name: string
  away_score: number
  home_score: number
  innings: number
  linescore: { away: (number | null)[]; home: (number | null)[] }
  highlights: string[]
  mvp_player_id: number | null
  mvp_name: string | null
  away_pokemon: string
  away_element: TeamElement
  home_pokemon: string
  home_element: TeamElement
  played_at: string
  players: AllStarPlayer[]
}

// ---------------------------------------------------------------------------
// A player's story
// ---------------------------------------------------------------------------

export interface StoryTeam {
  team_id: number
  team_name: string
  color: string
  element: TeamElement
  pokemon: string | null
}

/** One game from a player's log. */
export interface StoryGame {
  game_id: number
  season_id: number
  round_type: string
  played_at: string | null
  team_id: number
  opponent: StoryTeam
  home: boolean
  team_score: number
  opp_score: number
  result: 'W' | 'L' | 'T'
  position: number
  batting_order: number
  pa: number
  ab: number
  h: number
  doubles: number
  triples: number
  hr: number
  rbi: number
  bb: number
  k: number
  r: number
  outs: number
  hits_allowed: number
  runs_allowed: number
  pitch_k: number
  pitch_bb: number
  decision: 'W' | 'L' | null
  /** Overall rating after this game's development. */
  overall_after: number
}

export interface StorySeason {
  season_id: number
  season_name: string
  status: SeasonStatus
  team: StoryTeam | null
  league: League | null
  /** Where the team finished, once the season is done. */
  place: number | null
  finish: string | null
  batting: BattingStats | null
  pitching: PitchingStats | null
  fielding: FieldingStats | null
  overall_start: number
  overall_end: number
  allstar: boolean
  awards: SeasonAward[]
}

export type StoryEventKind =
  | 'joined'
  | 'debut'
  | 'released'
  | 'drafted'
  | 'promoted'
  | 'relegated'
  | 'champion'
  | 'runner_up'
  | 'playoffs'
  | 'potential'
  | 'all_star'
  | 'star_lost'
  | 'allstar_game'
  | 'award'
  | 'milestone'
  | 'feat'

export interface StoryEvent {
  kind: StoryEventKind
  season_id: number | null
  season_name: string | null
  game_id: number | null
  title: string
  detail: string
  team: StoryTeam | null
  award?: AwardKey
}

export interface CareerHigh {
  label: string
  value: number
  game_id: number
  season_name: string
}

export interface PlayerStory {
  player: Player
  team: (StoryTeam & { league: League }) | null
  /** Ratings at their first game, worked back from the development ledger. */
  debutRatings: Ratings
  peakOverall: number
  career: PlayerStatLines
  seasons: StorySeason[]
  /** Everything that happened to them, oldest first. */
  events: StoryEvent[]
  awards: SeasonAward[]
  allstarSelections: number
  titles: number
  careerHighs: CareerHigh[]
  games: StoryGame[]
}

// ---------------------------------------------------------------------------
// A team's story
// ---------------------------------------------------------------------------

export interface StoryPlayer {
  player_id: number
  player_name: string
  player_sprite: string | null
}

/** One season of a club's history. */
export interface TeamStorySeason {
  season_id: number
  season_name: string
  status: SeasonStatus
  /** The league the club played this season in. */
  league: League
  twoLeagues: boolean
  w: number
  l: number
  t: number
  gp: number
  rs: number
  ra: number
  pct: number
  /** 1-based place in its league's regular-season table, and how many teams were in it. */
  rank: number
  leagueSize: number
  /** Where it finished overall once the season is done (1 = champion), and how. */
  place: number | null
  finish: string | null
  moved: 'promoted' | 'relegated' | null
  playoff_w: number
  playoff_l: number
  /** The club's top performer of the regular season. */
  mvp: (StoryPlayer & { value: number; line: string }) | null
  awards: SeasonAward[]
  allstars: StoryPlayer[]
}

export type TeamStoryEventKind =
  | 'founded'
  | 'first_game'
  | 'first_win'
  | 'champion'
  | 'runner_up'
  | 'playoffs'
  | 'season'
  | 'promoted'
  | 'relegated'
  | 'award'
  | 'mvp'
  | 'allstar'
  | 'potential'
  | 'drafted'
  | 'released'
  | 'milestone'
  | 'feat'

export interface TeamStoryEvent {
  kind: TeamStoryEventKind
  season_id: number | null
  season_name: string | null
  game_id: number | null
  title: string
  detail: string
  opponent: StoryTeam | null
  player: StoryPlayer | null
  award?: AwardKey
}

/** A franchise record: the best (or worst) the club has ever done at something. */
export interface TeamRecordMark {
  label: string
  value: string
  detail: string
  game_id: number | null
  season_id: number | null
}

export interface TeamLeaderBoard {
  label: string
  leaders: (StoryPlayer & { value: string })[]
}

/** The club's all-time record against one opponent. */
export interface TeamRival {
  opponent: StoryTeam
  w: number
  l: number
  t: number
  rs: number
  ra: number
  playoff_meetings: number
}

export interface TeamStory {
  team: Team
  seasons: TeamStorySeason[]
  /** Everything that happened to the club, oldest first. */
  events: TeamStoryEvent[]
  totals: {
    seasons: number
    w: number
    l: number
    t: number
    rs: number
    ra: number
    playoff_w: number
    playoff_l: number
    titles: number
    finals: number
    playoffs: number
    promotions: number
    relegations: number
    awards: number
    allstars: number
  }
  records: TeamRecordMark[]
  leaders: TeamLeaderBoard[]
  rivals: TeamRival[]
  roster: Player[]
}

// ---------------------------------------------------------------------------
// My Team hub
// ---------------------------------------------------------------------------

/** Where a team sits in its table: in line to go up, in danger of going down, or neither. */
export type StandingZone = 'promotion' | 'relegation' | 'playoff' | 'safe'

export type HighlightKind =
  | 'homer'
  | 'big_day'
  | 'rbi'
  | 'shutout'
  | 'strikeouts'
  | 'walkoff'
  | 'streak'
  | 'blowout'

/** Something worth remembering from one of the team's games. See engine/highlights.ts. */
export interface Highlight {
  game_id: number
  round_no: number
  round_type: RoundType
  kind: HighlightKind
  title: string
  detail: string
  player_id?: number
  sprite?: string | null
}

/** One of the team's finished games, from its own side. */
export interface TeamResult {
  game_id: number
  round_no: number
  round_type: RoundType
  result: 'W' | 'L' | 'T'
  runs_for: number
  runs_against: number
  home: boolean
  opponent: StoryTeam
}

/** A player on the managed team with this season's line attached, for the hub's roster. */
export interface HubPlayer extends Player {
  batting: BattingStats | null
  pitching: PitchingStats | null
  /** Buffs and debuffs they will carry into their next game. */
  effects: ActiveEffect[]
}

export interface HubLeader {
  label: string
  value: string
  player_id: number
  player_name: string
  sprite: string | null
}

export interface MyTeamHub {
  season: Season
  team: Team
  /** The league the team plays in this season. */
  league: League
  twoLeagues: boolean
  standing: TeamStanding | null
  /** 1-based place in its league's table. */
  rank: number
  leagueSize: number
  /** How many teams swap leagues (see engine/leagues.ts promotionSpots). */
  spots: number
  zone: StandingZone
  /** Most recent last, at most ten. */
  form: TeamResult[]
  /** The next game the team plays, regular season or playoffs; null when it has none left. */
  nextGame: GameWithTeams | null
  /** The round being played now: the lowest regular-season round with a game still to play. */
  currentRound: number | null
  totalRounds: number
  /** True when the current round has games but none of them is the team's. */
  bye: boolean
  /** A round whose games are part-played with the team's own game final — waiting to be finished. */
  pendingRound: number | null
  upcoming: GameWithTeams[]
  schedule: GameWithTeams[]
  leaders: HubLeader[]
  roster: HubPlayer[]
  highlights: Highlight[]
  /** The automatic lineup, which the hub offers until a lineup is saved. */
  autoLineup: LineupInput[]
  /** The saved lineup, or null when the team hasn't saved one (the automatic one is used). */
  lineup: LineupInput[] | null
  regularSeasonComplete: boolean
}

/** What one "next game" press played, and how the tables moved because of it. */
export interface RoundResult {
  round_no: number
  round_type: RoundType
  games: GameWithTeams[]
  /** The tables before the round, then after it. Equal for a playoff round. */
  before: TeamStanding[]
  after: TeamStanding[]
  my_game_id: number | null
}
