import type {
  League,
  Season,
  StoryPlayer,
  StoryTeam,
  Team,
  TeamLeaderBoard,
  TeamRecordMark,
  TeamRival,
  TeamStory,
  TeamStoryEvent,
  TeamStorySeason
} from '../../shared/types'
import { LEAGUE_LABEL } from '../../shared/types'
import { AWARD_INFO } from '../../shared/engine/awards'
import { seasonValue, topPerformer, type SeasonLine } from '../../shared/engine/leagues'
import { ELEMENT_INFO, pokemonName } from '../../shared/engine/pokemon'
import { getDb } from '../db'
import { seasonAwards } from './awards'
import { finalPlacement } from './offseason'
import { hasTwoLeagues, standings } from './seasons'
import { getRoster } from './teams'

/**
 * A team's story: every season it has played in the open region, how each one ended, who
 * starred for it, who came and went, and the games it will be remembered for. Like a player's
 * story, it is read back out of the records the rest of the app keeps — games, at-bats, league
 * moves, roster moves and awards — so it can never disagree with the box scores. Each region is
 * its own save, so a club's story is the story of its seasons in that region alone.
 */

const ORDINAL = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
const innings = (outs: number): string => `${Math.floor(outs / 3)}.${outs % 3}`
const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')
const record = (w: number, l: number, t: number): string => `${w}-${l}${t ? `-${t}` : ''}`
const list = (names: string[]): string =>
  names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** All-time wins worth a line in the story. */
const WIN_MARKS = [10, 25, 50, 100, 250, 500, 1000]
/** A run of results this long, either way, makes the story. */
const STREAK = 6
/** A game with this many runs scored makes the story. */
const BIG_GAME = 15

interface GameRow {
  game_id: number
  season_id: number
  round_type: string
  home_team_id: number
  away_team_id: number
  home_score: number
  away_score: number
}

interface TeamGame {
  game_id: number
  season_id: number
  playoff: boolean
  home: boolean
  opp_id: number
  us: number
  them: number
  result: 'W' | 'L' | 'T'
}

export function teamStory(teamId: number): TeamStory | null {
  const db = getDb()
  const team = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as Team | undefined
  if (!team) return null

  const seasonsById = new Map(
    (db.prepare('SELECT * FROM seasons ORDER BY id').all() as Season[]).map((s) => [s.id, s])
  )
  const seasonName = (id: number | null): string | null => (id === null ? null : (seasonsById.get(id)?.name ?? null))

  const clubs = new Map(
    (db.prepare('SELECT id, name, color, element, pokemon FROM teams').all() as {
      id: number
      name: string
      color: string
      element: StoryTeam['element']
      pokemon: string | null
    }[]).map((t) => [t.id, { team_id: t.id, team_name: t.name, color: t.color, element: t.element, pokemon: t.pokemon }])
  )
  const club = (id: number): StoryTeam =>
    clubs.get(id) ?? { team_id: id, team_name: `#${id}`, color: '#888888', element: 'normal', pokemon: null }

  const people = new Map(
    (db.prepare('SELECT id, name, sprite FROM players').all() as { id: number; name: string; sprite: string | null }[]).map(
      (p) => [p.id, p]
    )
  )
  const who = (id: number): StoryPlayer => ({
    player_id: id,
    player_name: people.get(id)?.name ?? `#${id}`,
    player_sprite: people.get(id)?.sprite ?? null
  })

  // ---- Every game the club has finished ---------------------------------------------------
  const games: TeamGame[] = (
    db
      .prepare(
        `SELECT id AS game_id, season_id, round_type, home_team_id, away_team_id, home_score, away_score
         FROM games
         WHERE status = 'final' AND (home_team_id = @t OR away_team_id = @t)
         ORDER BY season_id, COALESCE(played_at, ''), round_no, id`
      )
      .all({ t: teamId }) as GameRow[]
  ).map((g) => {
    const home = g.home_team_id === teamId
    const us = home ? g.home_score : g.away_score
    const them = home ? g.away_score : g.home_score
    return {
      game_id: g.game_id,
      season_id: g.season_id,
      playoff: g.round_type !== 'regular',
      home,
      opp_id: home ? g.away_team_id : g.home_team_id,
      us,
      them,
      result: us > them ? 'W' : us < them ? 'L' : 'T'
    }
  })

  // Hits the other side got in each game, for no-hitters. A game with no at-bats on record for
  // the other side (nothing scored for it) is left out rather than called a no-hitter.
  const oppHits = new Map(
    (
      db
        .prepare(
          `SELECT game_id, SUM(is_hit) AS h FROM v_final_ab
           WHERE batting_team_id != @t AND (home_team_id = @t OR away_team_id = @t)
           GROUP BY game_id`
        )
        .all({ t: teamId }) as { game_id: number; h: number }[]
    ).map((r) => [r.game_id, r.h])
  )
  const walkOffs = new Map(
    (
      db
        .prepare(
          `SELECT ab.game_id, ab.batter_id FROM at_bats ab JOIN games g ON g.id = ab.game_id
           WHERE g.status = 'final' AND g.home_team_id = @t AND ab.batting_team_id = @t AND ab.runs_scored > 0
             AND ab.seq = (SELECT MAX(seq) FROM at_bats WHERE game_id = ab.game_id)
             AND g.home_score > g.away_score AND g.home_score - ab.runs_scored <= g.away_score`
        )
        .all({ t: teamId }) as { game_id: number; batter_id: number }[]
    ).map((r) => [r.game_id, r.batter_id])
  )

  // ---- Season lines, for each season's top performer ----------------------------------------
  const batRows = db
    .prepare(
      `SELECT season_id, batter_id AS id, SUM(is_ab) AS ab, SUM(is_hit) AS h, SUM(is_bb) AS bb,
              SUM(is_1b + 2*is_2b + 3*is_3b + 4*is_hr) AS tb, SUM(is_hr) AS hr, SUM(rbi) AS rbi
       FROM v_final_ab WHERE batting_team_id = ? AND round_type = 'regular'
       GROUP BY season_id, batter_id`
    )
    .all(teamId) as { season_id: number; id: number; ab: number; h: number; bb: number; tb: number; hr: number; rbi: number }[]
  const armRows = db
    .prepare(
      `SELECT season_id, pitcher_id AS id, SUM(outs_recorded) AS outs, SUM(runs_scored) AS r, SUM(is_k) AS k
       FROM v_final_ab
       WHERE pitcher_id IS NOT NULL AND round_type = 'regular' AND batting_team_id != @t
         AND (home_team_id = @t OR away_team_id = @t)
       GROUP BY season_id, pitcher_id`
    )
    .all({ t: teamId }) as { season_id: number; id: number; outs: number; r: number; k: number }[]
  const runsPerOut = new Map(
    (
      db
        .prepare(
          `SELECT season_id, CAST(SUM(runs_scored) AS REAL) / MAX(SUM(outs_recorded), 1) AS rpo
           FROM v_final_ab WHERE round_type = 'regular' GROUP BY season_id`
        )
        .all() as { season_id: number; rpo: number }[]
    ).map((r) => [r.season_id, r.rpo])
  )

  function seasonMvp(seasonId: number): TeamStorySeason['mvp'] {
    const lines = new Map<number, SeasonLine>()
    const line = (id: number): SeasonLine => {
      if (!lines.has(id)) lines.set(id, { id, overall: 0, ab: 0, h: 0, bb: 0, tb: 0, outs: 0, runsAllowed: 0 })
      return lines.get(id)!
    }
    const bats = batRows.filter((r) => r.season_id === seasonId)
    const arms = armRows.filter((r) => r.season_id === seasonId)
    for (const b of bats) Object.assign(line(b.id), { ab: b.ab, h: b.h, bb: b.bb, tb: b.tb })
    for (const a of arms) Object.assign(line(a.id), { outs: a.outs, runsAllowed: a.r })
    const rpo = runsPerOut.get(seasonId) ?? 0
    const top = topPerformer([...lines.values()], rpo)
    if (!top) return null
    const b = bats.find((r) => r.id === top.id)
    const a = arms.find((r) => r.id === top.id)
    const parts: string[] = []
    if (b && b.ab + b.bb > 0) parts.push(`${b.ab ? rate(b.h / b.ab) : '.000'}, ${b.hr} HR, ${b.rbi} RBI`)
    if (a && a.outs > 0) parts.push(`${innings(a.outs)} IP, ${a.r} R, ${a.k} K`)
    return { ...who(top.id), value: Math.round(seasonValue(top, rpo) * 10) / 10, line: parts.join(' · ') }
  }

  // ---- Seasons ------------------------------------------------------------------------------
  const seasonRows = db
    .prepare('SELECT season_id, league FROM season_teams WHERE team_id = ? ORDER BY season_id')
    .all(teamId) as { season_id: number; league: League }[]
  const leagueMove = db.prepare('SELECT to_league FROM league_moves WHERE season_id = ? AND team_id = ?')
  const allstarsOf = db.prepare('SELECT player_id FROM allstar_players WHERE season_id = ? AND team_id = ? ORDER BY player_id')

  const seasons: TeamStorySeason[] = []
  for (const row of seasonRows) {
    const s = seasonsById.get(row.season_id)
    if (!s || s.status === 'setup') continue
    const table = standings(s.id, row.league)
    const index = table.findIndex((r) => r.team_id === teamId)
    const mine = table[index]
    const placed = s.status === 'complete' ? finalPlacement(s.id).find((p) => p.team_id === teamId) : undefined
    const move = leagueMove.get(s.id, teamId) as { to_league: League } | undefined
    const playoffGames = games.filter((g) => g.season_id === s.id && g.playoff)
    seasons.push({
      season_id: s.id,
      season_name: s.name,
      status: s.status,
      league: row.league,
      twoLeagues: hasTwoLeagues(s.id),
      w: mine?.w ?? 0,
      l: mine?.l ?? 0,
      t: mine?.t ?? 0,
      gp: mine?.gp ?? 0,
      rs: mine?.rs ?? 0,
      ra: mine?.ra ?? 0,
      pct: mine?.pct ?? 0,
      rank: index + 1,
      leagueSize: table.length,
      place: placed?.place ?? null,
      finish: placed?.label ?? null,
      moved: move ? (move.to_league === 'major' ? 'promoted' : 'relegated') : null,
      playoff_w: playoffGames.filter((g) => g.result === 'W').length,
      playoff_l: playoffGames.filter((g) => g.result === 'L').length,
      mvp: s.status === 'complete' || (mine?.gp ?? 0) > 0 ? seasonMvp(s.id) : null,
      awards: seasonAwards(s.id).filter((a) => a.team_id === teamId),
      allstars: (allstarsOf.all(s.id, teamId) as { player_id: number }[]).map((r) => who(r.player_id))
    })
  }

  // ---- The story ----------------------------------------------------------------------------
  // Events sort on [season, stage, n]: stage 0 is the season's games (n = place in the log),
  // 1 the season's end, 2 the offseason that follows it.
  const keyed: { key: [number, number, number]; e: TeamStoryEvent }[] = []
  const add = (
    key: [number, number, number],
    e: Omit<TeamStoryEvent, 'season_name' | 'opponent' | 'player'> & Partial<Pick<TeamStoryEvent, 'opponent' | 'player'>>
  ): void => {
    keyed.push({ key, e: { opponent: null, player: null, ...e, season_name: seasonName(e.season_id) } })
  }

  const identity = [team.pokemon ? pokemonName(team.pokemon) : null, `${ELEMENT_INFO[team.element]?.label ?? team.element} type`]
    .filter(Boolean)
    .join(' · ')
  add([-1, 0, 0], {
    kind: 'founded',
    season_id: null,
    game_id: null,
    title: `The ${team.name} are founded`,
    detail: identity
  })

  const vs = (g: TeamGame): string => `${g.home ? 'vs' : 'at'} ${club(g.opp_id).team_name}`
  const score = (g: TeamGame): string => `${g.us}-${g.them}`
  let wins = 0
  let firstWin = false
  let firstPlayoff = false
  let run: { result: 'W' | 'L'; n: number; end: TeamGame; index: number } | null = null
  const closeRun = (): void => {
    if (run && run.n >= STREAK) {
      add([run.end.season_id, 0, run.index], {
        kind: 'feat',
        season_id: run.end.season_id,
        game_id: run.end.game_id,
        title: run.result === 'W' ? `Won ${run.n} straight` : `Lost ${run.n} straight`,
        detail: run.end === games[games.length - 1] ? 'And counting' : `The last of them ${vs(run.end)}, ${score(run.end)}`,
        opponent: club(run.end.opp_id)
      })
    }
  }

  games.forEach((g, i) => {
    const key: [number, number, number] = [g.season_id, 0, i]
    const base = { season_id: g.season_id, game_id: g.game_id, opponent: club(g.opp_id) }
    if (i === 0) add(key, { ...base, kind: 'first_game', title: 'First game', detail: `${vs(g)} — ${g.result} ${score(g)}` })
    if (g.result === 'W' && !firstWin) {
      firstWin = true
      add(key, { ...base, kind: 'first_win', title: 'First win', detail: `${vs(g)}, ${score(g)}` })
    }
    if (g.playoff && !firstPlayoff) {
      firstPlayoff = true
      add(key, { ...base, kind: 'first_game', title: 'First playoff game', detail: `${vs(g)} — ${g.result} ${score(g)}` })
    }
    const feat = (title: string, detail: string, player: StoryPlayer | null = null): void =>
      add(key, { ...base, kind: 'feat', title, detail, player })
    if (oppHits.get(g.game_id) === 0) feat('Threw a no-hitter', `${vs(g)} — ${g.result} ${score(g)}`)
    if (g.us >= BIG_GAME) feat(`Put up ${g.us} runs`, `${vs(g)} — ${g.result} ${score(g)}`)
    const hero = walkOffs.get(g.game_id)
    if (hero !== undefined) feat('Walk-off win', `${who(hero).player_name} won it ${vs(g)}, ${score(g)}`, who(hero))

    if (g.result === 'W') {
      wins++
      if (WIN_MARKS.includes(wins)) add(key, { ...base, kind: 'milestone', title: `${wins} all-time wins`, detail: vs(g) })
    }

    // Streaks are told where they end; a tie ends either kind.
    if (g.result === 'T') {
      closeRun()
      run = null
    } else if (run && run.result === g.result) {
      run.n++
      run.end = g
      run.index = i
    } else {
      closeRun()
      run = { result: g.result, n: 1, end: g, index: i }
    }
  })
  closeRun()

  const titles = seasons.filter((s) => s.finish === 'Champion').length
  let titleNo = 0
  let playoffNo = 0
  for (const s of seasons) {
    if (s.status !== 'complete') continue
    const base = { season_id: s.season_id, game_id: null }
    const table = `${record(s.w, s.l, s.t)}, ${ORDINAL(s.rank)} of ${s.leagueSize}${s.twoLeagues ? ` in the ${LEAGUE_LABEL[s.league]}` : ''}`
    const playoffRecord = s.playoff_w + s.playoff_l > 0 ? ` · ${s.playoff_w}-${s.playoff_l} in the playoffs` : ''
    const inPlayoffs = s.finish === 'Champion' || s.finish === 'Runner-up' || s.finish?.startsWith('Lost semifinal')
    if (inPlayoffs) playoffNo++
    if (s.finish === 'Champion') {
      titleNo++
      add([s.season_id, 1, 0], {
        ...base,
        kind: 'champion',
        title: `Won the ${s.season_name} championship`,
        detail: `${titleNo === 1 ? 'The club’s first title' : `Title number ${titleNo}`} · ${table}${playoffRecord}`
      })
    } else if (s.finish === 'Runner-up') {
      add([s.season_id, 1, 0], { ...base, kind: 'runner_up', title: 'Lost in the final', detail: `${table}${playoffRecord}` })
    } else if (s.finish?.startsWith('Lost semifinal')) {
      add([s.season_id, 1, 0], {
        ...base,
        kind: 'playoffs',
        title: playoffNo === 1 ? 'First playoff trip — out in the semifinals' : 'Out in the semifinals',
        detail: `${table}${playoffRecord}`
      })
    } else {
      add([s.season_id, 1, 0], {
        ...base,
        kind: 'season',
        title: `Finished ${ORDINAL(s.rank)}${s.twoLeagues ? ` in the ${LEAGUE_LABEL[s.league]}` : ''}`,
        detail: `${record(s.w, s.l, s.t)} · ${s.rs} scored, ${s.ra} allowed`
      })
    }
    if (s.mvp) {
      add([s.season_id, 1, 1], {
        ...base,
        kind: 'mvp',
        title: `${s.mvp.player_name} led the club`,
        detail: `${s.mvp.value.toFixed(1)} runs of value${s.mvp.line ? ` · ${s.mvp.line}` : ''}`,
        player: { player_id: s.mvp.player_id, player_name: s.mvp.player_name, player_sprite: s.mvp.player_sprite }
      })
    }
    s.awards.forEach((a, i) => {
      add([s.season_id, 1, 2 + i], {
        ...base,
        kind: 'award',
        award: a.key,
        title: `${a.player_name}: ${a.league && s.twoLeagues ? `${LEAGUE_LABEL[a.league]} ` : ''}${AWARD_INFO[a.key].title}`,
        detail: a.stat,
        player: { player_id: a.player_id, player_name: a.player_name, player_sprite: a.player_sprite }
      })
    })
    if (s.allstars.length > 0) {
      add([s.season_id, 1, 50], {
        ...base,
        kind: 'allstar',
        title: s.allstars.length === 1 ? 'An All-Star' : `${s.allstars.length} All-Stars`,
        detail: list(s.allstars.map((p) => p.player_name)),
        player: s.allstars.length === 1 ? s.allstars[0] : null
      })
    }
    if (s.moved) {
      const up = s.moved === 'promoted'
      add([s.season_id, 2, 0], {
        ...base,
        kind: s.moved,
        title: up ? `Promoted to the ${LEAGUE_LABEL.major}` : `Relegated to the ${LEAGUE_LABEL.minor}`,
        detail: up ? `Finished ${ORDINAL(s.rank)} in the ${LEAGUE_LABEL.minor}` : `Finished ${ORDINAL(s.rank)} of ${s.leagueSize} in the ${LEAGUE_LABEL.major}`
      })
    }
  }

  const potential = db
    .prepare(
      `SELECT a.season_id, a.outcome, a.player_id, a.value, b.name AS blocked_by_name
       FROM potential_awards a LEFT JOIN players b ON b.id = a.blocked_by
       WHERE a.team_id = ?`
    )
    .all(teamId) as { season_id: number; outcome: string; player_id: number | null; value: number | null; blocked_by_name: string | null }[]
  for (const p of potential) {
    if (p.player_id === null) continue
    const name = who(p.player_id).player_name
    add([p.season_id, 2, 1], {
      kind: 'potential',
      season_id: p.season_id,
      game_id: null,
      player: who(p.player_id),
      title:
        p.outcome === 'awarded'
          ? `${name} named a potential star`
          : p.outcome === 'blocked'
            ? `${name} passed over for potential star`
            : `${name} missed out on potential star`,
      detail:
        p.outcome === 'awarded'
          ? 'Top performer of the promotion season — now develops at double speed'
          : p.outcome === 'blocked'
            ? `The club already had ${p.blocked_by_name ?? 'a star'}`
            : 'Top performer of the promotion season'
    })
  }

  // The offseason's comings and goings, one line each way.
  const moves = db
    .prepare(
      `SELECT season_id, kind, player_id, pick_no FROM roster_moves
       WHERE (kind = 'release' AND from_team_id = @t) OR (kind = 'draft' AND to_team_id = @t)
       ORDER BY id`
    )
    .all({ t: teamId }) as { season_id: number; kind: 'release' | 'draft'; player_id: number; pick_no: number | null }[]
  for (const sid of [...new Set(moves.map((m) => m.season_id))]) {
    const out = moves.filter((m) => m.season_id === sid && m.kind === 'release')
    const inn = moves.filter((m) => m.season_id === sid && m.kind === 'draft')
    if (out.length) {
      add([sid, 2, 2], {
        kind: 'released',
        season_id: sid,
        game_id: null,
        title: `Released ${list(out.map((m) => who(m.player_id).player_name))}`,
        detail: 'Into the recruit pool',
        player: out.length === 1 ? who(out[0].player_id) : null
      })
    }
    if (inn.length) {
      add([sid, 2, 3], {
        kind: 'drafted',
        season_id: sid,
        game_id: null,
        title: `Drafted ${list(inn.map((m) => who(m.player_id).player_name))}`,
        detail: inn.map((m) => (m.pick_no ? `#${m.pick_no} ${who(m.player_id).player_name}` : who(m.player_id).player_name)).join(' · '),
        player: inn.length === 1 ? who(inn[0].player_id) : null
      })
    }
  }

  keyed.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2])
  const events = keyed.map((k) => k.e)

  // ---- Franchise records --------------------------------------------------------------------
  const records: TeamRecordMark[] = []
  const finished = seasons.filter((s) => s.gp > 0)
  const bestSeason = [...finished].sort((a, b) => b.pct - a.pct || b.w - a.w)[0]
  const worstSeason = [...finished].sort((a, b) => a.pct - b.pct || a.w - b.w)[0]
  if (bestSeason) {
    records.push({
      label: 'Best season',
      value: record(bestSeason.w, bestSeason.l, bestSeason.t),
      detail: `${bestSeason.season_name} · ${rate(bestSeason.pct)}`,
      game_id: null,
      season_id: bestSeason.season_id
    })
  }
  if (worstSeason && finished.length > 1 && worstSeason !== bestSeason) {
    records.push({
      label: 'Worst season',
      value: record(worstSeason.w, worstSeason.l, worstSeason.t),
      detail: `${worstSeason.season_name} · ${rate(worstSeason.pct)}`,
      game_id: null,
      season_id: worstSeason.season_id
    })
  }
  const gameMark = (label: string, pick: (g: TeamGame) => number, show: (g: TeamGame) => string): void => {
    let top: TeamGame | null = null
    for (const g of games) if (pick(g) > 0 && (!top || pick(g) > pick(top))) top = g
    if (top) {
      records.push({ label, value: show(top), detail: `${vs(top)} · ${seasonName(top.season_id) ?? ''}`, game_id: top.game_id, season_id: top.season_id })
    }
  }
  gameMark('Biggest win', (g) => g.us - g.them, (g) => `${g.us}-${g.them}`)
  gameMark('Worst loss', (g) => g.them - g.us, (g) => `${g.us}-${g.them}`)
  gameMark('Most runs in a game', (g) => g.us, (g) => String(g.us))
  const longest = (result: 'W' | 'L'): { n: number; end: TeamGame } | null => {
    let best: { n: number; end: TeamGame } | null = null
    let n = 0
    for (const g of games) {
      n = g.result === result ? n + 1 : 0
      if (n > 0 && (!best || n > best.n)) best = { n, end: g }
    }
    return best
  }
  const winRun = longest('W')
  if (winRun && winRun.n > 1) {
    records.push({ label: 'Longest winning streak', value: String(winRun.n), detail: `Through ${seasonName(winRun.end.season_id) ?? ''}`, game_id: winRun.end.game_id, season_id: winRun.end.season_id })
  }
  const lossRun = longest('L')
  if (lossRun && lossRun.n > 1) {
    records.push({ label: 'Longest losing streak', value: String(lossRun.n), detail: `Through ${seasonName(lossRun.end.season_id) ?? ''}`, game_id: lossRun.end.game_id, season_id: lossRun.end.season_id })
  }

  // ---- All-time leaders, for this club only -------------------------------------------------
  const appearances = db
    .prepare(
      `SELECT gl.player_id AS id, COUNT(DISTINCT gl.game_id) AS n FROM game_lineups gl
       JOIN games g ON g.id = gl.game_id WHERE gl.team_id = ? AND g.status = 'final'
       GROUP BY gl.player_id`
    )
    .all(teamId) as { id: number; n: number }[]
  const batting = db
    .prepare(
      `SELECT batter_id AS id, SUM(is_hit) AS h, SUM(is_hr) AS hr, SUM(rbi) AS rbi
       FROM v_final_ab WHERE batting_team_id = ? GROUP BY batter_id`
    )
    .all(teamId) as { id: number; h: number; hr: number; rbi: number }[]
  const pitching = db
    .prepare(
      `SELECT pitcher_id AS id, SUM(outs_recorded) AS outs, SUM(is_k) AS k FROM v_final_ab
       WHERE pitcher_id IS NOT NULL AND batting_team_id != @t AND (home_team_id = @t OR away_team_id = @t)
       GROUP BY pitcher_id`
    )
    .all({ t: teamId }) as { id: number; outs: number; k: number }[]
  const board = <T extends { id: number }>(label: string, rows: T[], value: (r: T) => number, show = (n: number): string => String(n)): TeamLeaderBoard => ({
    label,
    leaders: rows
      .filter((r) => value(r) > 0)
      .sort((a, b) => value(b) - value(a) || a.id - b.id)
      .slice(0, 3)
      .map((r) => ({ ...who(r.id), value: show(value(r)) }))
  })
  const leaders = [
    board('Games', appearances, (r) => r.n),
    board('Hits', batting, (r) => r.h),
    board('Home runs', batting, (r) => r.hr),
    board('RBI', batting, (r) => r.rbi),
    board('Innings pitched', pitching, (r) => r.outs, innings),
    board('Strikeouts', pitching, (r) => r.k)
  ].filter((b) => b.leaders.length > 0)

  // ---- Rivals -------------------------------------------------------------------------------
  const byOpp = new Map<number, TeamRival>()
  for (const g of games) {
    if (!byOpp.has(g.opp_id)) byOpp.set(g.opp_id, { opponent: club(g.opp_id), w: 0, l: 0, t: 0, rs: 0, ra: 0, playoff_meetings: 0 })
    const r = byOpp.get(g.opp_id)!
    if (g.result === 'W') r.w++
    else if (g.result === 'L') r.l++
    else r.t++
    r.rs += g.us
    r.ra += g.them
    if (g.playoff) r.playoff_meetings++
  }
  const rivals = [...byOpp.values()].sort(
    (a, b) => b.w + b.l + b.t - (a.w + a.l + a.t) || b.playoff_meetings - a.playoff_meetings || a.opponent.team_name.localeCompare(b.opponent.team_name)
  )

  const regular = games.filter((g) => !g.playoff)
  const post = games.filter((g) => g.playoff)
  return {
    team,
    seasons,
    events,
    totals: {
      seasons: seasons.length,
      w: regular.filter((g) => g.result === 'W').length,
      l: regular.filter((g) => g.result === 'L').length,
      t: regular.filter((g) => g.result === 'T').length,
      rs: regular.reduce((n, g) => n + g.us, 0),
      ra: regular.reduce((n, g) => n + g.them, 0),
      playoff_w: post.filter((g) => g.result === 'W').length,
      playoff_l: post.filter((g) => g.result === 'L').length,
      titles,
      finals: seasons.filter((s) => s.finish === 'Champion' || s.finish === 'Runner-up').length,
      playoffs: seasons.filter((s) => s.playoff_w + s.playoff_l > 0).length,
      promotions: seasons.filter((s) => s.moved === 'promoted').length,
      relegations: seasons.filter((s) => s.moved === 'relegated').length,
      awards: seasons.reduce((n, s) => n + s.awards.length, 0),
      allstars: seasons.reduce((n, s) => n + s.allstars.length, 0)
    },
    records,
    leaders,
    rivals,
    roster: getRoster(teamId)
  }
}
