import type {
  AttributeKey,
  CareerHigh,
  League,
  Player,
  PlayerStory,
  Ratings,
  Season,
  StoryEvent,
  StoryGame,
  StorySeason,
  StoryTeam
} from '../../shared/types'
import { AWARD_INFO } from '../../shared/engine/awards'
import { ATTRIBUTE_KEYS, STAR_OVERALL, averageRating } from '../../shared/engine/ratings'
import { LEAGUE_LABEL } from '../../shared/types'
import { getDb } from '../db'
import { allStarGame } from './allstar'
import { seasonAwards, seasonClubs } from './awards'
import { finalPlacement } from './offseason'
import { getSeason, seasonLeagues } from './seasons'
import { playerStats } from './stats'

/**
 * A player's story: every game they played, every season, every move, every honour, told in
 * order. Everything here is read back out of records the rest of the app already keeps (the
 * at-bat ledger, the development ledger, roster moves, league moves, awards), so the story can
 * never disagree with the box scores.
 */

const ORDINAL = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
const innings = (outs: number): string => `${Math.floor(outs / 3)}.${outs % 3}`

/** Career milestones worth a line in the story, by stat. */
const MILESTONES: { key: 'h' | 'hr' | 'rbi' | 'r' | 'g' | 'pitch_k' | 'w'; label: string; marks: number[] }[] = [
  { key: 'g', label: 'career games', marks: [50, 100, 250, 500, 1000] },
  { key: 'h', label: 'career hits', marks: [50, 100, 250, 500, 1000] },
  { key: 'hr', label: 'career home runs', marks: [10, 25, 50, 100, 200] },
  { key: 'rbi', label: 'career RBI', marks: [50, 100, 250, 500, 1000] },
  { key: 'r', label: 'career runs', marks: [50, 100, 250, 500, 1000] },
  { key: 'pitch_k', label: 'career strikeouts', marks: [50, 100, 250, 500, 1000] },
  { key: 'w', label: 'career wins', marks: [10, 25, 50, 100] }
]

interface GameRow {
  game_id: number
  season_id: number
  round_type: string
  round_no: number
  played_at: string | null
  home_team_id: number
  home_score: number
  away_score: number
  team_id: number
  position: number
  batting_order: number
  opp_id: number
  opp_name: string
  opp_color: string
  opp_element: StoryTeam['element']
  opp_pokemon: string | null
}

const teamCache = new Map<number, StoryTeam | null>()

function team(id: number | null | undefined): StoryTeam | null {
  if (id == null) return null
  if (!teamCache.has(id)) teamCache.set(id, loadTeam(id))
  return teamCache.get(id)!
}

function loadTeam(id: number): StoryTeam | null {
  const t = getDb().prepare('SELECT id, name, color, element, pokemon FROM teams WHERE id = ?').get(id) as
    | { id: number; name: string; color: string; element: StoryTeam['element']; pokemon: string | null }
    | undefined
  return t ? { team_id: t.id, team_name: t.name, color: t.color, element: t.element, pokemon: t.pokemon } : null
}

export function playerStory(playerId: number): PlayerStory | null {
  const db = getDb()
  const player = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId) as Player | undefined
  if (!player) return null
  teamCache.clear()

  const seasonsById = new Map(
    (db.prepare('SELECT * FROM seasons ORDER BY id').all() as Season[]).map((s) => [s.id, s])
  )
  const seasonName = (id: number | null): string | null => (id === null ? null : (seasonsById.get(id)?.name ?? null))

  // ---- The game log -------------------------------------------------------------------
  const rows = db
    .prepare(
      `SELECT g.id AS game_id, g.season_id, g.round_type, g.round_no, g.played_at, g.home_team_id,
              g.home_score, g.away_score, gl.team_id, gl.position, gl.batting_order,
              o.id AS opp_id, o.name AS opp_name, o.color AS opp_color, o.element AS opp_element, o.pokemon AS opp_pokemon
       FROM game_lineups gl
       JOIN games g ON g.id = gl.game_id
       JOIN teams o ON o.id = CASE WHEN gl.team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END
       WHERE gl.player_id = ? AND g.status = 'final'
       ORDER BY g.season_id, COALESCE(g.played_at, ''), g.round_no, g.id`
    )
    .all(playerId) as GameRow[]

  type Bat = { pa: number; ab: number; h: number; s1: number; d: number; t: number; hr: number; rbi: number; bb: number; k: number; slams: number }
  const bat = new Map(
    (
      db
        .prepare(
          `SELECT game_id, COUNT(*) AS pa, SUM(is_ab) AS ab, SUM(is_hit) AS h, SUM(is_1b) AS s1, SUM(is_2b) AS d,
                  SUM(is_3b) AS t, SUM(is_hr) AS hr, SUM(rbi) AS rbi, SUM(is_bb) AS bb, SUM(is_k) AS k,
                  SUM(CASE WHEN is_hr = 1 AND rbi = 4 THEN 1 ELSE 0 END) AS slams
           FROM v_final_ab WHERE batter_id = ? GROUP BY game_id`
        )
        .all(playerId) as (Bat & { game_id: number })[]
    ).map((r) => [r.game_id, r])
  )
  const runs = new Map(
    (
      db
        .prepare(
          `SELECT ab.game_id, COUNT(*) AS r FROM runner_events re JOIN v_final_ab ab ON ab.id = re.at_bat_id
           WHERE re.runner_id = ? AND re.scored = 1 GROUP BY ab.game_id`
        )
        .all(playerId) as { game_id: number; r: number }[]
    ).map((r) => [r.game_id, r.r])
  )
  type Arm = { outs: number; h: number; r: number; k: number; bb: number }
  const arm = new Map(
    (
      db
        .prepare(
          `SELECT game_id, SUM(outs_recorded) AS outs, SUM(is_hit) AS h, SUM(runs_scored) AS r, SUM(is_k) AS k, SUM(is_bb) AS bb
           FROM v_final_ab WHERE pitcher_id = ? GROUP BY game_id`
        )
        .all(playerId) as (Arm & { game_id: number })[]
    ).map((r) => [r.game_id, r])
  )
  // Everyone who pitched for this player's side in the games they pitched, for decisions.
  const sidePitchers = db
    .prepare(
      `SELECT ab.game_id, ab.pitcher_id, SUM(ab.outs_recorded) AS outs, MIN(ab.seq) AS first
       FROM v_final_ab ab
       JOIN game_lineups gl ON gl.game_id = ab.game_id AND gl.player_id = @p
       WHERE ab.pitcher_id IS NOT NULL AND ab.batting_team_id != gl.team_id
         AND ab.game_id IN (SELECT DISTINCT game_id FROM v_final_ab WHERE pitcher_id = @p)
       GROUP BY ab.game_id, ab.pitcher_id`
    )
    .all({ p: playerId }) as { game_id: number; pitcher_id: number; outs: number; first: number }[]
  const walkOffs = new Set(
    (
      db
        .prepare(
          `SELECT ab.game_id FROM at_bats ab JOIN games g ON g.id = ab.game_id
           WHERE g.status = 'final' AND ab.batter_id = ? AND ab.runs_scored > 0
             AND ab.seq = (SELECT MAX(seq) FROM at_bats WHERE game_id = ab.game_id)
             AND ab.batting_team_id = g.home_team_id AND g.home_score > g.away_score
             AND g.home_score - ab.runs_scored <= g.away_score`
        )
        .all(playerId) as { game_id: number }[]
    ).map((r) => r.game_id)
  )

  // ---- Ratings, worked back from the development ledger --------------------------------
  const changes = db
    .prepare('SELECT game_id, attribute, delta FROM rating_changes WHERE player_id = ? ORDER BY id')
    .all(playerId) as { game_id: number; attribute: AttributeKey; delta: number }[]
  const current: Ratings = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, player[k]])) as Ratings
  const debutRatings: Ratings = { ...current }
  for (const c of changes) if (c.attribute in debutRatings) debutRatings[c.attribute] -= c.delta
  const byGame = new Map<number, typeof changes>()
  for (const c of changes) byGame.set(c.game_id, [...(byGame.get(c.game_id) ?? []), c])

  const running: Ratings = { ...debutRatings }
  const games: StoryGame[] = []
  const singles = new Map<number, number>()
  const slams = new Map<number, number>()
  const complete = new Set<number>()

  for (const g of rows) {
    for (const c of byGame.get(g.game_id) ?? []) if (c.attribute in running) running[c.attribute] += c.delta
    const b = bat.get(g.game_id)
    const a = arm.get(g.game_id)
    const home = g.team_id === g.home_team_id
    const mine = home ? g.home_score : g.away_score
    const theirs = home ? g.away_score : g.home_score

    let decision: 'W' | 'L' | null = null
    if (a) {
      const side = sidePitchers.filter((s) => s.game_id === g.game_id)
      const ofRecord = [...side].sort((x, y) => y.outs - x.outs || x.first - y.first)[0]
      if (ofRecord?.pitcher_id === playerId && mine !== theirs) decision = mine > theirs ? 'W' : 'L'
      if (side.length === 1) complete.add(g.game_id)
    }
    singles.set(g.game_id, b?.s1 ?? 0)
    slams.set(g.game_id, b?.slams ?? 0)

    games.push({
      game_id: g.game_id,
      season_id: g.season_id,
      round_type: g.round_type,
      played_at: g.played_at,
      team_id: g.team_id,
      opponent: { team_id: g.opp_id, team_name: g.opp_name, color: g.opp_color, element: g.opp_element, pokemon: g.opp_pokemon },
      home,
      team_score: mine,
      opp_score: theirs,
      result: mine > theirs ? 'W' : mine < theirs ? 'L' : 'T',
      position: g.position,
      batting_order: g.batting_order,
      pa: b?.pa ?? 0,
      ab: b?.ab ?? 0,
      h: b?.h ?? 0,
      doubles: b?.d ?? 0,
      triples: b?.t ?? 0,
      hr: b?.hr ?? 0,
      rbi: b?.rbi ?? 0,
      bb: b?.bb ?? 0,
      k: b?.k ?? 0,
      r: runs.get(g.game_id) ?? 0,
      outs: a?.outs ?? 0,
      hits_allowed: a?.h ?? 0,
      runs_allowed: a?.r ?? 0,
      pitch_k: a?.k ?? 0,
      pitch_bb: a?.bb ?? 0,
      decision,
      overall_after: averageRating(running)
    })
  }

  const debutOverall = averageRating(debutRatings)
  const peakOverall = Math.max(debutOverall, averageRating(current), ...games.map((g) => g.overall_after))

  // ---- Seasons ------------------------------------------------------------------------
  const seasonIds = [...new Set(games.map((g) => g.season_id))]
  const allstarRows = db
    .prepare(
      `SELECT ap.season_id, ap.captain, ap.squad, ap.selection, ap.value, ap.improvement, ap.ab, ap.h, ap.hr, ap.rbi, ap.outs, ap.runs_allowed, ap.pitch_k, ap.team_id
       FROM allstar_players ap WHERE ap.player_id = ? ORDER BY ap.season_id`
    )
    .all(playerId) as {
    season_id: number
    captain: number
    squad: 'away' | 'home'
    selection: 'performance' | 'improved'
    value: number
    improvement: number
    ab: number
    h: number
    hr: number
    rbi: number
    outs: number
    runs_allowed: number
    pitch_k: number
    team_id: number | null
  }[]
  const allstarSeasons = new Set(allstarRows.map((r) => r.season_id))
  for (const r of allstarRows) if (!seasonIds.includes(r.season_id)) seasonIds.push(r.season_id)
  seasonIds.sort((a, b) => a - b)

  const placements = new Map<number, ReturnType<typeof finalPlacement>>()
  const placementOf = (seasonId: number): ReturnType<typeof finalPlacement> => {
    if (!placements.has(seasonId)) {
      placements.set(seasonId, getSeason(seasonId)?.status === 'complete' ? finalPlacement(seasonId) : [])
    }
    return placements.get(seasonId)!
  }

  const seasons: StorySeason[] = seasonIds.map((sid) => {
    const s = seasonsById.get(sid)!
    const club = seasonClubs(sid, 'all').get(playerId) ?? null
    const league: League | null = club === null ? null : (seasonLeagues(sid).get(club) ?? null)
    const place = club === null ? undefined : placementOf(sid).find((p) => p.team_id === club)
    const lines = playerStats(playerId, sid)
    const mine = games.filter((g) => g.season_id === sid)
    const before = games.filter((g) => g.season_id < sid)
    const start = before.length ? before[before.length - 1].overall_after : debutOverall
    return {
      season_id: sid,
      season_name: s.name,
      status: s.status,
      team: team(club),
      league,
      place: place?.place ?? null,
      finish: place?.label ?? null,
      batting: lines.batting,
      pitching: lines.pitching,
      fielding: lines.fielding,
      overall_start: start,
      overall_end: mine.length ? mine[mine.length - 1].overall_after : start,
      allstar: allstarSeasons.has(sid),
      awards: seasonAwards(sid).filter((a) => a.player_id === playerId)
    }
  })

  // ---- The story ----------------------------------------------------------------------
  // Events sort on [season, stage, n]: stage 0 is the season's games (n = place in the log),
  // 1 the season's end, 2 the offseason that follows it.
  const keyed: { key: [number, number, number]; e: StoryEvent }[] = []
  const add = (key: [number, number, number], e: Omit<StoryEvent, 'season_name'>): void => {
    keyed.push({ key, e: { ...e, season_name: seasonName(e.season_id) } })
  }
  const teamOfGame = (g: StoryGame): StoryTeam | null => team(g.team_id)
  const vs = (g: StoryGame): string => `${g.home ? 'vs' : 'at'} ${g.opponent.team_name}`

  add([-1, 0, 0], {
    kind: 'joined',
    season_id: null,
    game_id: null,
    title: 'Entered the league',
    detail: `${debutOverall.toFixed(2)} overall${debutOverall >= STAR_OVERALL ? ' — an all-star from day one' : ''}`,
    team: null
  })

  const totals = { g: 0, h: 0, hr: 0, rbi: 0, r: 0, pitch_k: 0, w: 0 }
  let firstHit = false
  let firstHr = false
  let firstWin = false
  let star = debutOverall >= STAR_OVERALL
  games.forEach((g, i) => {
    const key: [number, number, number] = [g.season_id, 0, i]
    const base = { season_id: g.season_id, game_id: g.game_id, team: teamOfGame(g) }
    if (i === 0) {
      add(key, {
        ...base,
        kind: 'debut',
        title: `Debut for the ${teamOfGame(g)?.team_name ?? 'club'}`,
        detail: `${vs(g)} — ${g.result} ${g.team_score}-${g.opp_score}${g.pa ? `, ${g.h}-for-${g.ab}` : ''}`
      })
    }
    const feat = (title: string, detail: string): void => add(key, { ...base, kind: 'feat', title, detail })
    const line = `${g.h}-for-${g.ab}${g.hr ? `, ${plural(g.hr, 'HR')}` : ''}${g.rbi ? `, ${g.rbi} RBI` : ''} ${vs(g)}`

    if (!firstHit && g.h > 0) {
      firstHit = true
      feat('First career hit', `${vs(g)}`)
    }
    if (!firstHr && g.hr > 0) {
      firstHr = true
      feat('First career home run', `${vs(g)}`)
    }
    if (g.decision === 'W' && !firstWin) {
      firstWin = true
      feat('First career win', `${innings(g.outs)} IP, ${g.runs_allowed} R ${vs(g)}`)
    }
    if (singles.get(g.game_id)! > 0 && g.doubles > 0 && g.triples > 0 && g.hr > 0) feat('Hit for the cycle', line)
    if (g.h >= 4) feat(`${g.h}-hit game`, line)
    if (g.hr >= 2) feat(`${g.hr}-homer game`, line)
    if ((slams.get(g.game_id) ?? 0) > 0) feat('Grand slam', vs(g))
    if (g.rbi >= 5) feat(`${g.rbi}-RBI game`, line)
    if (walkOffs.has(g.game_id)) feat('Walk-off winner', `${vs(g)} — won ${g.team_score}-${g.opp_score}`)
    if (complete.has(g.game_id) && g.opp_score === 0) {
      feat(g.hits_allowed === 0 ? 'No-hitter' : 'Shutout', `${g.hits_allowed} H, ${g.pitch_k} K ${vs(g)}`)
    } else if (complete.has(g.game_id) && g.hits_allowed === 0) {
      feat('No-hitter', `${g.runs_allowed} R, ${g.pitch_k} K ${vs(g)}`)
    }
    if (g.pitch_k >= 10) feat(`${g.pitch_k}-strikeout game`, `${innings(g.outs)} IP ${vs(g)}`)

    // Milestones crossed in this game.
    const next = {
      g: totals.g + 1,
      h: totals.h + g.h,
      hr: totals.hr + g.hr,
      rbi: totals.rbi + g.rbi,
      r: totals.r + g.r,
      pitch_k: totals.pitch_k + g.pitch_k,
      w: totals.w + (g.decision === 'W' ? 1 : 0)
    }
    for (const m of MILESTONES) {
      for (const mark of m.marks) {
        if (totals[m.key] < mark && next[m.key] >= mark) {
          add(key, { ...base, kind: 'milestone', title: `${mark} ${m.label}`, detail: vs(g) })
        }
      }
    }
    Object.assign(totals, next)

    // Crossing the all-star line, either way.
    const nowStar = g.overall_after >= STAR_OVERALL
    if (nowStar && !star) {
      add(key, { ...base, kind: 'all_star', title: 'Reached all-star level', detail: `${g.overall_after.toFixed(2)} overall after the game ${vs(g)}` })
    } else if (!nowStar && star && i > 0) {
      add(key, { ...base, kind: 'star_lost', title: 'Slipped below all-star level', detail: `${g.overall_after.toFixed(2)} overall` })
    }
    star = nowStar
  })

  // The All-Star Game, played once the season's champion is crowned.
  for (const r of allstarRows) {
    const asg = allStarGame(r.season_id)
    if (!asg) continue
    const won = (r.squad === 'home') === asg.home_score > asg.away_score
    const squadName = r.squad === 'home' ? asg.home_name : asg.away_name
    const parts: string[] = []
    if (r.ab > 0) parts.push(`${r.h}-for-${r.ab}${r.hr ? `, ${plural(r.hr, 'HR')}` : ''}${r.rbi ? `, ${r.rbi} RBI` : ''}`)
    if (r.outs > 0) parts.push(`${innings(r.outs)} IP, ${r.runs_allowed} R, ${r.pitch_k} K`)
    const why =
      r.selection === 'improved'
        ? `one of the season's most improved (+${r.improvement.toFixed(2)} overall)`
        : `a top performer (${r.value.toFixed(1)} runs of value)`
    add([r.season_id, 1, 0.5], {
      kind: 'allstar_game',
      season_id: r.season_id,
      game_id: null,
      team: team(r.team_id),
      title: r.captain ? `All-Star captain — ${squadName}` : `Named an All-Star — ${squadName}`,
      detail: `Picked as ${why}. ${won ? 'Won' : 'Lost'} ${Math.max(asg.home_score, asg.away_score)}-${Math.min(asg.home_score, asg.away_score)}${parts.length ? ` · ${parts.join(' · ')}` : ''}`
    })
  }

  for (const s of seasons) {
    if (s.status !== 'complete' || !s.team) continue
    const base = { season_id: s.season_id, game_id: null, team: s.team }
    if (s.finish === 'Champion') add([s.season_id, 1, 0], { ...base, kind: 'champion', title: `Won the championship with the ${s.team.team_name}`, detail: `${s.season_name} champions` })
    else if (s.finish === 'Runner-up') add([s.season_id, 1, 0], { ...base, kind: 'runner_up', title: `Reached the final with the ${s.team.team_name}`, detail: 'Runner-up' })
    else if (s.finish?.startsWith('Lost semifinal')) add([s.season_id, 1, 0], { ...base, kind: 'playoffs', title: `Made the playoffs with the ${s.team.team_name}`, detail: 'Lost in the semifinals' })
    else if (s.place !== null) {
      add([s.season_id, 1, 0], {
        ...base,
        kind: 'playoffs',
        title: `Finished ${ORDINAL(s.place)} with the ${s.team.team_name}`,
        detail: s.finish ?? ''
      })
    }
    s.awards.forEach((a, i) => {
      add([s.season_id, 1, 1 + i], {
        ...base,
        kind: 'award',
        award: a.key,
        title: `${a.league && hasTwo(s.season_id) ? `${LEAGUE_LABEL[a.league]} ` : ''}${AWARD_INFO[a.key].title}`,
        detail: a.stat
      })
    })
  }
  function hasTwo(seasonId: number): boolean {
    return new Set(seasonLeagues(seasonId).values()).size > 1
  }

  // Promotion and relegation, for the club they played the season for.
  for (const s of seasons) {
    if (!s.team) continue
    const move = db
      .prepare('SELECT from_league, to_league FROM league_moves WHERE season_id = ? AND team_id = ?')
      .get(s.season_id, s.team.team_id) as { from_league: League; to_league: League } | undefined
    if (!move) continue
    const up = move.to_league === 'major'
    add([s.season_id, 2, 0], {
      kind: up ? 'promoted' : 'relegated',
      season_id: s.season_id,
      game_id: null,
      team: s.team,
      title: `${up ? 'Promoted to' : 'Relegated to'} the ${LEAGUE_LABEL[move.to_league]} with the ${s.team.team_name}`,
      detail: ''
    })
  }

  const potential = db
    .prepare(
      `SELECT a.season_id, a.team_id, a.outcome, a.value, b.name AS blocked_by_name
       FROM potential_awards a LEFT JOIN players b ON b.id = a.blocked_by
       WHERE a.player_id = ?`
    )
    .all(playerId) as { season_id: number; team_id: number; outcome: string; value: number | null; blocked_by_name: string | null }[]
  for (const p of potential) {
    const t = team(p.team_id)
    const worth = p.value === null ? '' : ` (${p.value.toFixed(1)} runs)`
    const title =
      p.outcome === 'awarded'
        ? 'Named a potential star'
        : p.outcome === 'blocked'
          ? 'Promoted team’s top performer — passed over'
          : 'Promoted team’s top performer — missed out on potential star'
    const detail =
      p.outcome === 'awarded'
        ? `Top performer for the promoted ${t?.team_name ?? 'club'}${worth} — now develops at double speed`
        : p.outcome === 'blocked'
          ? `${t?.team_name ?? 'The club'} already had ${p.blocked_by_name ?? 'a star'}`
          : `Top performer for the promoted ${t?.team_name ?? 'club'}${worth}`
    add([p.season_id, 2, 1], { kind: 'potential', season_id: p.season_id, game_id: null, team: t, title, detail })
  }

  const moves = db
    .prepare(
      `SELECT m.id, m.season_id, m.kind, m.from_team_id, m.to_team_id, m.pick_no
       FROM roster_moves m WHERE m.player_id = ? ORDER BY m.id`
    )
    .all(playerId) as { id: number; season_id: number; kind: 'release' | 'draft'; from_team_id: number | null; to_team_id: number | null; pick_no: number | null }[]
  for (const m of moves) {
    if (m.kind === 'release') {
      const t = team(m.from_team_id)
      add([m.season_id, 2, 10 + m.id], {
        kind: 'released',
        season_id: m.season_id,
        game_id: null,
        team: t,
        title: `Released by the ${t?.team_name ?? 'club'}`,
        detail: 'Into the recruit pool'
      })
    } else {
      const t = team(m.to_team_id)
      add([m.season_id, 2, 10 + m.id], {
        kind: 'drafted',
        season_id: m.season_id,
        game_id: null,
        team: t,
        title: `Drafted by the ${t?.team_name ?? 'club'}`,
        detail: m.pick_no ? `Pick #${m.pick_no} overall` : ''
      })
    }
  }

  keyed.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2])
  const events = keyed.map((k) => k.e)

  // ---- Career highs -------------------------------------------------------------------
  const highs: CareerHigh[] = []
  const high = (label: string, value: (g: StoryGame) => number): void => {
    let top: StoryGame | null = null
    for (const g of games) if (value(g) > 0 && (!top || value(g) > value(top))) top = g
    if (top) highs.push({ label, value: value(top), game_id: top.game_id, season_name: seasonName(top.season_id) ?? '' })
  }
  high('Hits in a game', (g) => g.h)
  high('Home runs in a game', (g) => g.hr)
  high('RBI in a game', (g) => g.rbi)
  high('Runs in a game', (g) => g.r)
  high('Total bases in a game', (g) => g.h + g.doubles + 2 * g.triples + 3 * g.hr)
  high('Strikeouts in a game', (g) => g.pitch_k)
  high('Outs recorded in a game', (g) => g.outs)

  const rosterTeam = db
    .prepare('SELECT t.id, t.league FROM team_players tp JOIN teams t ON t.id = tp.team_id WHERE tp.player_id = ?')
    .get(playerId) as { id: number; league: League } | undefined
  const now = rosterTeam ? team(rosterTeam.id) : null

  return {
    player,
    team: now && rosterTeam ? { ...now, league: rosterTeam.league } : null,
    debutRatings,
    peakOverall,
    career: playerStats(playerId, null),
    seasons,
    events,
    awards: seasons.flatMap((s) => s.awards),
    allstarSelections: allstarRows.length,
    titles: seasons.filter((s) => s.finish === 'Champion').length,
    careerHighs: highs,
    games
  }
}

