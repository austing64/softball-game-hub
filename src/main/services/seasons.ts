import type { Game, GameWithTeams, League, Season, SeriesState, Team, TeamStanding } from '../../shared/types'
import { LEAGUE_LABEL, LEAGUES } from '../../shared/types'
import { getDb, tx } from '../db'
import { doubleRoundRobin } from '../../shared/engine/schedule'

export function listSeasons(): Season[] {
  return getDb().prepare('SELECT * FROM seasons ORDER BY id DESC').all() as Season[]
}

export function getSeason(id: number): Season | undefined {
  return getDb().prepare('SELECT * FROM seasons WHERE id = ?').get(id) as Season | undefined
}

export function createSeason(name: string): Season {
  const info = getDb().prepare("INSERT INTO seasons (name, status) VALUES (?, 'setup')").run(name.trim())
  return getSeason(Number(info.lastInsertRowid))!
}

export function deleteSeason(id: number): void {
  getDb().prepare('DELETE FROM seasons WHERE id = ?').run(id)
}

export function seasonTeamIds(seasonId: number): number[] {
  const rows = getDb().prepare('SELECT team_id FROM season_teams WHERE season_id = ?').all(seasonId) as {
    team_id: number
  }[]
  return rows.map((r) => r.team_id)
}

/** Which league each team in the season played in. */
export function seasonLeagues(seasonId: number): Map<number, League> {
  const rows = getDb()
    .prepare('SELECT team_id, league FROM season_teams WHERE season_id = ?')
    .all(seasonId) as { team_id: number; league: League }[]
  return new Map(rows.map((r) => [r.team_id, r.league]))
}

/** True when the season has teams in both leagues. */
export function hasTwoLeagues(seasonId: number): boolean {
  return new Set(seasonLeagues(seasonId).values()).size === 2
}

/**
 * The league whose title the playoffs decide: the majors, unless the season is a minor-league
 * season only. The minors' regular-season table decides promotion; they have no bracket.
 */
export function playoffLeague(seasonId: number): League {
  return [...seasonLeagues(seasonId).values()].includes('major') ? 'major' : 'minor'
}

/**
 * Lock in the teams and build the schedule. Each league plays its own double round-robin, where
 * every pair meets twice, once at each team's home. Uses the circle method, so with an odd number
 * of teams exactly one team sits out each round. Both leagues share round numbers, so a round is
 * one slate across the whole league.
 */
export function startSeason(seasonId: number, teamIds: number[]): GameWithTeams[] {
  if (teamIds.length < 2) throw new Error('A season needs at least 2 teams.')

  const leagueOf = new Map(
    (getDb().prepare('SELECT id, league FROM teams').all() as { id: number; league: League }[]).map((t) => [
      t.id,
      t.league
    ])
  )
  const byLeague = LEAGUES.map((league) => ({
    league,
    ids: teamIds.filter((id) => (leagueOf.get(id) ?? 'major') === league)
  })).filter((l) => l.ids.length > 0)
  for (const l of byLeague) {
    if (l.ids.length < 2) {
      throw new Error(`The ${LEAGUE_LABEL[l.league]} needs at least 2 teams to play a schedule — add another or move this one.`)
    }
  }

  return tx(() => {
    const db = getDb()
    db.prepare('DELETE FROM season_teams WHERE season_id = ?').run(seasonId)
    db.prepare("DELETE FROM games WHERE season_id = ? AND status = 'scheduled'").run(seasonId)

    const insTeam = db.prepare('INSERT INTO season_teams (season_id, team_id, league) VALUES (?, ?, ?)')
    for (const l of byLeague) for (const t of l.ids) insTeam.run(seasonId, t, l.league)

    const insGame = db.prepare(
      `INSERT INTO games (season_id, away_team_id, home_team_id, round_type, round_no, status)
       VALUES (?, ?, ?, 'regular', ?, 'scheduled')`
    )
    for (const l of byLeague) {
      for (const g of doubleRoundRobin(l.ids)) {
        insGame.run(seasonId, g.away, g.home, g.round)
      }
    }

    db.prepare("UPDATE seasons SET status = 'regular' WHERE id = ?").run(seasonId)
    return listGames(seasonId)
  })
}

export function listGames(seasonId: number): GameWithTeams[] {
  return getDb()
    .prepare(
      `SELECT g.*,
              a.name AS away_team_name, a.color AS away_team_color,
              h.name AS home_team_name, h.color AS home_team_color,
              a.element AS away_team_element, h.element AS home_team_element,
              a.pokemon AS away_team_pokemon, h.pokemon AS home_team_pokemon
       FROM games g
       JOIN teams a ON a.id = g.away_team_id
       JOIN teams h ON h.id = g.home_team_id
       WHERE g.season_id = ?
       ORDER BY
         CASE g.round_type WHEN 'regular' THEN 0 WHEN 'semifinal' THEN 1 ELSE 2 END,
         g.round_no, g.series_id, g.series_game_no, g.id`
    )
    .all(seasonId) as GameWithTeams[]
}

/**
 * Standings from finalized games only. Ties are real: a regular-season game that's level
 * after seven innings stays level, so the table is W-L-T.
 * Tiebreakers, in order: win pct, head-to-head record, run differential, runs scored.
 *
 * Pass a league for that league's table alone. Without one, every team comes back, the majors'
 * table first and then the minors', each ranked and measured for games-back on its own.
 *
 * Pass `beforeRound` for the table as it stood before that round was played — the My Team hub
 * animates from that table to the current one after each round.
 */
export function standings(seasonId: number, league?: League, beforeRound?: number): TeamStanding[] {
  if (league === undefined) {
    return LEAGUES.flatMap((l) => standings(seasonId, l, beforeRound))
  }

  const db = getDb()
  const teams = db
    .prepare(
      `SELECT t.id, t.name, t.color, t.element, t.pokemon, st.league FROM teams t
       JOIN season_teams st ON st.team_id = t.id
       WHERE st.season_id = ? AND st.league = ?`
    )
    .all(seasonId, league) as Pick<Team, 'id' | 'name' | 'color' | 'element' | 'pokemon' | 'league'>[]

  const games = db
    .prepare(
      `SELECT * FROM games
       WHERE season_id = ? AND status = 'final' AND round_type = 'regular' AND round_no < ?
       ORDER BY id`
    )
    .all(seasonId, beforeRound ?? Number.MAX_SAFE_INTEGER) as Game[]

  const rows: TeamStanding[] = teams.map((t) => ({
    team_id: t.id,
    team_name: t.name,
    color: t.color,
    element: t.element,
    pokemon: t.pokemon,
    league: t.league,
    w: 0,
    l: 0,
    t: 0,
    pct: 0,
    gp: 0,
    rs: 0,
    ra: 0,
    diff: 0,
    gb: 0,
    streak: ''
  }))
  const byId = new Map(rows.map((r) => [r.team_id, r]))
  const results = new Map<number, ('W' | 'L' | 'T')[]>()

  for (const g of games) {
    const home = byId.get(g.home_team_id)
    const away = byId.get(g.away_team_id)
    if (!home || !away) continue

    home.gp++
    away.gp++
    home.rs += g.home_score
    home.ra += g.away_score
    away.rs += g.away_score
    away.ra += g.home_score

    const push = (id: number, r: 'W' | 'L' | 'T'): void => {
      if (!results.has(id)) results.set(id, [])
      results.get(id)!.push(r)
    }

    if (g.home_score > g.away_score) {
      home.w++
      away.l++
      push(home.team_id, 'W')
      push(away.team_id, 'L')
    } else if (g.away_score > g.home_score) {
      away.w++
      home.l++
      push(away.team_id, 'W')
      push(home.team_id, 'L')
    } else {
      home.t++
      away.t++
      push(home.team_id, 'T')
      push(away.team_id, 'T')
    }
  }

  for (const r of rows) {
    r.diff = r.rs - r.ra
    // A tie counts as half a win, the usual convention.
    r.pct = r.gp === 0 ? 0 : (r.w + r.t * 0.5) / r.gp
    const seq = results.get(r.team_id) ?? []
    r.streak = streakOf(seq)
  }

  const h2h = headToHead(games)
  rows.sort((a, b) => {
    if (b.pct !== a.pct) return b.pct - a.pct
    const ab = h2h.get(`${a.team_id}:${b.team_id}`) ?? 0
    const ba = h2h.get(`${b.team_id}:${a.team_id}`) ?? 0
    if (ab !== ba) return ba - ab
    if (b.diff !== a.diff) return b.diff - a.diff
    if (b.rs !== a.rs) return b.rs - a.rs
    return a.team_name.localeCompare(b.team_name)
  })

  // Games back, measured against the leader.
  const leader = rows[0]
  if (leader) {
    for (const r of rows) {
      r.gb = (leader.w - leader.l - (r.w - r.l)) / 2
    }
  }

  return rows
}

function headToHead(games: Game[]): Map<string, number> {
  const m = new Map<string, number>()
  const bump = (winner: number, loser: number): void => {
    const key = `${winner}:${loser}`
    m.set(key, (m.get(key) ?? 0) + 1)
  }
  for (const g of games) {
    if (g.home_score > g.away_score) bump(g.home_team_id, g.away_team_id)
    else if (g.away_score > g.home_score) bump(g.away_team_id, g.home_team_id)
  }
  return m
}

function streakOf(seq: ('W' | 'L' | 'T')[]): string {
  if (seq.length === 0) return '—'
  const last = seq[seq.length - 1]
  let n = 0
  for (let i = seq.length - 1; i >= 0 && seq[i] === last; i--) n++
  return `${last}${n}`
}

export function regularSeasonComplete(seasonId: number): boolean {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS remaining FROM games
       WHERE season_id = ? AND round_type = 'regular' AND status != 'final'`
    )
    .get(seasonId) as { remaining: number }
  return row.remaining === 0
}

const SERIES = { SF1: 'SF1', SF2: 'SF2', FINAL: 'FINAL' } as const

/** Higher seed hosts games 1 and 3 of a best-of-3; the lower seed hosts game 2. */
function seriesHome(gameNo: number, high: number, low: number): { home: number; away: number } {
  return gameNo === 2 ? { home: low, away: high } : { home: high, away: low }
}

function createSeriesGame(
  seasonId: number,
  seriesId: string,
  gameNo: number,
  roundType: 'semifinal' | 'championship',
  high: number,
  low: number
): void {
  const { home, away } = seriesHome(gameNo, high, low)
  getDb()
    .prepare(
      `INSERT INTO games (season_id, away_team_id, home_team_id, round_type, series_id, series_game_no, round_no, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')`
    )
    .run(seasonId, away, home, roundType, seriesId, gameNo, roundType === 'semifinal' ? 100 : 200)
}

/** Cut to the top 4 and open both best-of-3 semifinals: seed 1 vs 4, seed 2 vs 3. */
export function startPlayoffs(seasonId: number): GameWithTeams[] {
  if (!regularSeasonComplete(seasonId)) {
    throw new Error('Every regular-season game has to be final before the playoffs can start.')
  }
  const table = standings(seasonId, playoffLeague(seasonId))
  if (table.length < 4) {
    throw new Error(
      hasTwoLeagues(seasonId)
        ? 'A top-4 playoff needs at least 4 teams in the Major League.'
        : 'A top-4 playoff needs at least 4 teams in the season.'
    )
  }

  return tx(() => {
    const db = getDb()
    db.prepare("DELETE FROM games WHERE season_id = ? AND round_type != 'regular'").run(seasonId)

    const [s1, s2, s3, s4] = table
    createSeriesGame(seasonId, SERIES.SF1, 1, 'semifinal', s1.team_id, s4.team_id)
    createSeriesGame(seasonId, SERIES.SF2, 1, 'semifinal', s2.team_id, s3.team_id)

    db.prepare("UPDATE seasons SET status = 'playoffs' WHERE id = ?").run(seasonId)
    return listGames(seasonId)
  })
}

export function seriesState(seasonId: number, seriesId: string): SeriesState | null {
  const games = getDb()
    .prepare('SELECT * FROM games WHERE season_id = ? AND series_id = ? ORDER BY series_game_no')
    .all(seasonId, seriesId) as Game[]
  if (games.length === 0) return null

  const wins: Record<number, number> = {}
  const teams = new Set<number>()
  for (const g of games) {
    teams.add(g.home_team_id)
    teams.add(g.away_team_id)
  }
  for (const t of teams) wins[t] = 0

  let played = 0
  for (const g of games) {
    if (g.status !== 'final') continue
    played++
    if (g.home_score > g.away_score) wins[g.home_team_id]++
    else if (g.away_score > g.home_score) wins[g.away_team_id]++
  }

  const winner = Object.entries(wins).find(([, w]) => w >= 2)?.[0]
  const winnerId = winner ? Number(winner) : null
  const loserId = winnerId ? [...teams].find((t) => t !== winnerId) ?? null : null

  return {
    series_id: seriesId,
    wins,
    decided: winnerId !== null,
    winner: winnerId,
    loser: loserId,
    gamesPlayed: played
  }
}

/**
 * Called after any playoff game is finalized. Best-of-3 games are created as they become
 * necessary: a series that ends 2-0 never generates a game 3. When both semifinals are
 * settled, the championship series opens with the better seed at home.
 */
export function advancePlayoffs(seasonId: number): void {
  const table = standings(seasonId, playoffLeague(seasonId))
  const seedOf = (teamId: number): number => table.findIndex((t) => t.team_id === teamId) + 1

  const sf1 = seriesState(seasonId, SERIES.SF1)
  const sf2 = seriesState(seasonId, SERIES.SF2)
  if (!sf1 || !sf2) return

  for (const [sid, s] of [
    [SERIES.SF1, sf1],
    [SERIES.SF2, sf2]
  ] as const) {
    if (s.decided || s.gamesPlayed === 0) continue
    const scheduled = getDb()
      .prepare("SELECT COUNT(*) AS n FROM games WHERE season_id = ? AND series_id = ? AND status != 'final'")
      .get(seasonId, sid) as { n: number }
    if (scheduled.n > 0) continue // the next game already exists and hasn't been played

    const teams = Object.keys(s.wins).map(Number)
    const high = teams.reduce((a, b) => (seedOf(a) < seedOf(b) ? a : b))
    const low = teams.find((t) => t !== high)!
    createSeriesGame(seasonId, sid, s.gamesPlayed + 1, 'semifinal', high, low)
  }

  if (!sf1.decided || !sf2.decided) return

  const final = seriesState(seasonId, SERIES.FINAL)
  if (!final) {
    const a = sf1.winner!
    const b = sf2.winner!
    const high = seedOf(a) < seedOf(b) ? a : b
    const low = high === a ? b : a
    createSeriesGame(seasonId, SERIES.FINAL, 1, 'championship', high, low)
    return
  }

  if (final.decided) {
    getDb().prepare("UPDATE seasons SET status = 'complete' WHERE id = ?").run(seasonId)
    return
  }

  const scheduled = getDb()
    .prepare("SELECT COUNT(*) AS n FROM games WHERE season_id = ? AND series_id = ? AND status != 'final'")
    .get(seasonId, SERIES.FINAL) as { n: number }
  if (scheduled.n === 0 && final.gamesPlayed > 0) {
    const teams = Object.keys(final.wins).map(Number)
    const high = teams.reduce((a, b) => (seedOf(a) < seedOf(b) ? a : b))
    const low = teams.find((t) => t !== high)!
    createSeriesGame(seasonId, SERIES.FINAL, final.gamesPlayed + 1, 'championship', high, low)
  }
}

/** The bracket, for the Seasons page: both semifinals and the final, with series scores. */
export function bracket(seasonId: number): { series_id: string; label: string; state: SeriesState | null }[] {
  return [
    { series_id: SERIES.SF1, label: 'Semifinal — 1 vs 4', state: seriesState(seasonId, SERIES.SF1) },
    { series_id: SERIES.SF2, label: 'Semifinal — 2 vs 3', state: seriesState(seasonId, SERIES.SF2) },
    { series_id: SERIES.FINAL, label: 'Championship', state: seriesState(seasonId, SERIES.FINAL) }
  ]
}
