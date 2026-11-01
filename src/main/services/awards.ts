import type {
  AwardKey,
  BattingStats,
  League,
  PitchingStats,
  SeasonAward,
  StatPhase,
  TeamElement
} from '../../shared/types'
import { LEAGUES } from '../../shared/types'
import {
  AWARD_ORDER,
  QUALIFY_OUTS_PER_GAME,
  QUALIFY_PA_PER_GAME,
  best,
  crown,
  gameScore
} from '../../shared/engine/awards'
import { seasonValue } from '../../shared/engine/leagues'
import { getDb } from '../db'
import { allStarGame } from './allstar'
import { bracket, getSeason, seasonLeagues, standings } from './seasons'
import { battingStats, fieldingStats, pitchingStats } from './stats'

/**
 * Season awards, worked out from the regular season's stats once a season is complete. Nothing
 * is stored: the stats behind them never change once the season is over, so neither do they.
 */

const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')
const innings = (outs: number): string => `${Math.floor(outs / 3)}.${outs % 3}`

/** The club each player played the most games for in a season. */
export function seasonClubs(seasonId: number, phase: StatPhase = 'regular'): Map<number, number> {
  const rows = getDb()
    .prepare(
      `SELECT gl.player_id, gl.team_id, COUNT(*) AS n
       FROM game_lineups gl JOIN games g ON g.id = gl.game_id
       WHERE g.season_id = @season AND g.status = 'final'
         AND (@phase = 'all' OR (@phase = 'regular') = (g.round_type = 'regular'))
       GROUP BY gl.player_id, gl.team_id
       ORDER BY n DESC, gl.team_id`
    )
    .all({ season: seasonId, phase }) as { player_id: number; team_id: number; n: number }[]
  const out = new Map<number, number>()
  for (const r of rows) if (!out.has(r.player_id)) out.set(r.player_id, r.team_id)
  return out
}

interface TeamInfo {
  name: string
  color: string
  element: TeamElement
  pokemon: string | null
}

function teamInfo(): Map<number, TeamInfo> {
  const rows = getDb().prepare('SELECT id, name, color, element, pokemon FROM teams').all() as (TeamInfo & {
    id: number
  })[]
  return new Map(rows.map((r) => [r.id, r]))
}

function playerInfo(): Map<number, { name: string; sprite: string | null }> {
  const rows = getDb().prepare('SELECT id, name, sprite FROM players').all() as {
    id: number
    name: string
    sprite: string | null
  }[]
  return new Map(rows.map((r) => [r.id, r]))
}

/** Each player's first season with a finished game. */
function debutSeasons(): Map<number, number> {
  const rows = getDb()
    .prepare(
      `SELECT gl.player_id, MIN(g.season_id) AS first
       FROM game_lineups gl JOIN games g ON g.id = gl.game_id
       WHERE g.status = 'final'
       GROUP BY gl.player_id`
    )
    .all() as { player_id: number; first: number }[]
  return new Map(rows.map((r) => [r.player_id, r.first]))
}

/** How much each player's overall moved over a season's games. */
export function overallGain(seasonId: number): Map<number, number> {
  const rows = getDb()
    .prepare(
      `SELECT rc.player_id, SUM(rc.delta) AS delta
       FROM rating_changes rc JOIN games g ON g.id = rc.game_id
       WHERE g.season_id = ?
       GROUP BY rc.player_id`
    )
    .all(seasonId) as { player_id: number; delta: number }[]
  return new Map(rows.map((r) => [r.player_id, r.delta / 8]))
}

/** The champions' best player across the championship series. */
function finalsMvp(seasonId: number, runsPerOut: number): { player_id: number; team_id: number; stat: string } | null {
  const final = bracket(seasonId).find((s) => s.series_id === 'FINAL')?.state
  if (!final?.decided || final.winner == null) return null
  const champ = final.winner
  const db = getDb()
  const bat = db
    .prepare(
      `SELECT batter_id AS id, SUM(is_ab) AS ab, SUM(is_hit) AS h, SUM(is_bb) AS bb, SUM(rbi) AS rbi, SUM(is_hr) AS hr,
              SUM(is_1b + 2*is_2b + 3*is_3b + 4*is_hr) AS tb
       FROM v_final_ab WHERE season_id = ? AND round_type = 'championship' AND batting_team_id = ?
       GROUP BY batter_id`
    )
    .all(seasonId, champ) as { id: number; ab: number; h: number; bb: number; rbi: number; hr: number; tb: number }[]
  const runs = db
    .prepare(
      `SELECT re.runner_id AS id, COUNT(*) AS r FROM runner_events re JOIN v_final_ab ab ON ab.id = re.at_bat_id
       WHERE ab.season_id = ? AND ab.round_type = 'championship' AND ab.batting_team_id = ? AND re.scored = 1
       GROUP BY re.runner_id`
    )
    .all(seasonId, champ) as { id: number; r: number }[]
  const arm = db
    .prepare(
      `SELECT pitcher_id AS id, SUM(outs_recorded) AS outs, SUM(runs_scored) AS runs_allowed, SUM(is_k) AS pitch_k
       FROM v_final_ab WHERE season_id = ? AND round_type = 'championship' AND batting_team_id != ? AND pitcher_id IS NOT NULL
       GROUP BY pitcher_id`
    )
    .all(seasonId, champ) as { id: number; outs: number; runs_allowed: number; pitch_k: number }[]

  const ids = new Set([...bat.map((b) => b.id), ...arm.map((a) => a.id)])
  const lines = [...ids].map((id) => {
    const b = bat.find((x) => x.id === id)
    const a = arm.find((x) => x.id === id)
    const line = {
      ab: b?.ab ?? 0,
      h: b?.h ?? 0,
      bb: b?.bb ?? 0,
      tb: b?.tb ?? 0,
      rbi: b?.rbi ?? 0,
      r: runs.find((x) => x.id === id)?.r ?? 0,
      outs: a?.outs ?? 0,
      runs_allowed: a?.runs_allowed ?? 0,
      pitch_k: a?.pitch_k ?? 0
    }
    const parts: string[] = []
    if (b) parts.push(`${line.h}-for-${line.ab}${b.hr ? `, ${b.hr} HR` : ''}${line.rbi ? `, ${line.rbi} RBI` : ''}`)
    if (a && a.outs > 0) parts.push(`${innings(a.outs)} IP, ${a.runs_allowed} R, ${a.pitch_k} K`)
    return { id, score: gameScore(line, runsPerOut), stat: parts.join(' · ') }
  })
  const top = best(lines, (l) => l.score, (l) => -l.id)
  return top ? { player_id: top.id, team_id: champ, stat: top.stat } : null
}

/**
 * Every award for a completed season, in AWARD_ORDER, majors before minors. Empty until the
 * season is complete.
 */
export function seasonAwards(seasonId: number): SeasonAward[] {
  const season = getSeason(seasonId)
  if (!season || season.status !== 'complete') return []

  const clubs = seasonClubs(seasonId)
  const leagues = seasonLeagues(seasonId)
  const teams = teamInfo()
  const people = playerInfo()
  const leagueOf = (playerId: number): League | null => {
    const team = clubs.get(playerId)
    return team === undefined ? null : (leagues.get(team) ?? null)
  }

  const batting = battingStats(seasonId, 'regular')
  const pitching = pitchingStats(seasonId, 'regular')
  const fielding = fieldingStats(seasonId, 'regular')
  const debuts = debutSeasons()
  const gains = overallGain(seasonId)

  const awards: SeasonAward[] = []
  const give = (key: AwardKey, league: League | null, playerId: number, stat: string, teamId?: number): void => {
    const team = teamId ?? clubs.get(playerId) ?? null
    const t = team === null ? undefined : teams.get(team)
    const p = people.get(playerId)
    awards.push({
      season_id: seasonId,
      season_name: season.name,
      key,
      league,
      player_id: playerId,
      player_name: p?.name ?? `#${playerId}`,
      player_sprite: p?.sprite ?? null,
      team_id: team,
      team_name: t?.name ?? null,
      color: t?.color ?? null,
      element: t?.element ?? null,
      pokemon: t?.pokemon ?? null,
      stat
    })
  }

  const allOuts = pitching.reduce((s, p) => s + p.outs, 0)
  const seasonRunsPerOut = allOuts > 0 ? pitching.reduce((s, p) => s + p.r, 0) / allOuts : 0
  const inUse = new Set(leagues.values())
  const presentLeagues = LEAGUES.filter((l) => inUse.has(l))
  for (const league of presentLeagues) {
    const bat = batting.filter((b) => leagueOf(b.player_id) === league)
    const arm = pitching.filter((p) => leagueOf(p.player_id) === league)
    const glove = fielding.filter((f) => leagueOf(f.player_id) === league)
    const gp = Math.max(0, ...standings(seasonId, league).map((r) => r.gp))
    const outs = arm.reduce((s, p) => s + p.outs, 0)
    const runsPerOut = outs > 0 ? arm.reduce((s, p) => s + p.r, 0) / outs : 0

    const qualifiedBat = bat.filter((b) => b.pa >= gp * QUALIFY_PA_PER_GAME)
    const qualifiedArm = arm.filter((p) => p.outs >= gp * QUALIFY_OUTS_PER_GAME)
    const batOf = new Map(bat.map((b) => [b.player_id, b]))
    const armOf = new Map(arm.map((p) => [p.player_id, p]))

    // Runs worth, both ways, for MVP and Rookie of the Year.
    const ids = new Set([...bat.map((b) => b.player_id), ...arm.map((p) => p.player_id)])
    const worth = [...ids].map((id) => {
      const b = batOf.get(id)
      const p = armOf.get(id)
      return {
        id,
        b,
        p,
        value: seasonValue(
          { id, overall: 0, ab: b?.ab ?? 0, h: b?.h ?? 0, bb: b?.bb ?? 0, tb: b?.tb ?? 0, outs: p?.outs ?? 0, runsAllowed: p?.r ?? 0 },
          runsPerOut
        )
      }
    })
    const describe = (w: { b?: BattingStats; p?: PitchingStats; value: number }): string => {
      const parts: string[] = []
      if (w.b && w.b.pa > 0) parts.push(`${rate(w.b.avg)} · ${w.b.hr} HR · ${w.b.rbi} RBI`)
      if (w.p && w.p.outs >= gp * QUALIFY_OUTS_PER_GAME) parts.push(`${w.p.w}-${w.p.l} · ${w.p.era.toFixed(2)} ERA`)
      return `${parts.join(' · ')} · ${w.value.toFixed(1)} runs`
    }

    const mvp = best(worth, (w) => w.value, (w) => -w.id)
    if (mvp && mvp.value > 0) give('mvp', league, mvp.id, describe(mvp))

    const ace = best(qualifiedArm, (p) => -p.era, (p) => p.outs, (p) => p.k)
    if (ace) give('pitcher', league, ace.player_id, `${ace.era.toFixed(2)} ERA · ${ace.w}-${ace.l} · ${ace.k} K · ${innings(ace.outs)} IP`)

    const rookies = worth.filter((w) => debuts.get(w.id) === seasonId && ((w.b?.pa ?? 0) >= gp || (w.p?.outs ?? 0) >= gp * QUALIFY_OUTS_PER_GAME))
    const roy = best(rookies, (w) => w.value, (w) => -w.id)
    if (roy && roy.value > 0) give('rookie', league, roy.id, describe(roy))

    const climbers = [...gains].filter(([id, g]) => g > 0 && leagueOf(id) === league)
    const climber = best(climbers, ([, g]) => g, ([id]) => -id)
    if (climber) give('improved', league, climber[0], `+${climber[1].toFixed(2)} overall`)

    const regulars = glove.filter((f) => f.po + f.a + f.e >= gp)
    const gold = best(regulars, (f) => f.fpct, (f) => f.po + f.a, (f) => -f.player_id)
    if (gold) give('gold_glove', league, gold.player_id, `${rate(gold.fpct)} FPCT · ${gold.po + gold.a} chances, ${gold.e} E`)

    const titlist = best(qualifiedBat, (b) => b.avg, (b) => b.h, (b) => -b.player_id)
    if (titlist && titlist.avg > 0) give('batting_title', league, titlist.player_id, `${rate(titlist.avg)} AVG · ${titlist.h}-for-${titlist.ab}`)

    for (const b of crown(bat, (r) => r.hr)) give('hr', league, b.player_id, `${b.hr} HR`)
    for (const b of crown(bat, (r) => r.rbi)) give('rbi', league, b.player_id, `${b.rbi} RBI`)
    for (const b of crown(bat, (r) => r.h)) give('hits', league, b.player_id, `${b.h} H`)
    for (const b of crown(bat, (r) => r.r)) give('runs', league, b.player_id, `${b.r} R`)
    for (const p of crown(arm, (r) => r.k)) give('strikeouts', league, p.player_id, `${p.k} K`)
    for (const p of crown(arm, (r) => r.w)) give('wins', league, p.player_id, `${p.w} W`)
  }

  const fmvp = finalsMvp(seasonId, seasonRunsPerOut)
  if (fmvp) give('finals_mvp', null, fmvp.player_id, fmvp.stat, fmvp.team_id)

  const asg = allStarGame(seasonId)
  if (asg?.mvp_player_id != null) {
    const mvp = asg.players.find((p) => p.player_id === asg.mvp_player_id)
    if (mvp) {
      const parts: string[] = []
      if (mvp.ab + mvp.bb > 0) parts.push(`${mvp.h}-for-${mvp.ab}${mvp.hr ? `, ${mvp.hr} HR` : ''}${mvp.rbi ? `, ${mvp.rbi} RBI` : ''}`)
      if (mvp.outs > 0) parts.push(`${innings(mvp.outs)} IP, ${mvp.runs_allowed} R, ${mvp.pitch_k} K`)
      give('allstar_mvp', null, mvp.player_id, parts.join(' · '), mvp.team_id ?? undefined)
    }
  }

  const rank = (a: SeasonAward): number => AWARD_ORDER.indexOf(a.key) * 10 + (a.league === 'minor' ? 1 : 0)
  return awards.sort((a, b) => rank(a) - rank(b))
}

/** Every completed season's awards, newest season first. */
export function allAwards(): SeasonAward[] {
  const ids = getDb().prepare("SELECT id FROM seasons WHERE status = 'complete' ORDER BY id DESC").all() as { id: number }[]
  return ids.flatMap((s) => seasonAwards(s.id))
}

/** Every award a player has won, oldest season first. */
export function playerAwards(playerId: number, seasonIds: number[]): SeasonAward[] {
  return seasonIds.flatMap((id) => seasonAwards(id).filter((a) => a.player_id === playerId))
}
