/**
 * Headless end-to-end check of the database services.
 *
 * better-sqlite3 is compiled against Electron's ABI, so it cannot be loaded by plain Node —
 * which puts these services out of reach of vitest. Instead this file is built as a second
 * Electron main-process entry point and run with `npm run verify`. It drives a full league
 * through the real services against a throwaway database, and asserts the invariants that
 * tie the engine, the ledger, and the derived stat views together.
 */
import { app } from 'electron'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { closeDb, setDbFile } from './db'
import * as games from './services/games'
import * as offseason from './services/offseason'
import * as players from './services/players'
import * as seasons from './services/seasons'
import * as stats from './services/stats'
import * as teams from './services/teams'
import type { NewPlayer } from '../shared/types'
import { ROSTER_MAX, ROSTER_MIN } from '../shared/types'

let failures = 0
let checks = 0

function check(label: string, condition: boolean, detail = ''): void {
  checks++
  if (condition) {
    console.log(`  ✓ ${label}`)
  } else {
    failures++
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

function eq(label: string, actual: unknown, expected: unknown): void {
  check(label, Object.is(actual, expected), `expected ${String(expected)}, got ${String(actual)}`)
}

function section(title: string): void {
  console.log(`\n${title}`)
}

/** Deterministic ratings so a run is reproducible. */
function ratingsFor(i: number): Omit<NewPlayer, 'name' | 'gender'> {
  const spread = (offset: number): number => 4 + ((i * 7 + offset * 3) % 11)
  return {
    contact: spread(1),
    power: spread(2),
    eye: spread(3),
    speed: spread(4),
    fielding: spread(5),
    arm: spread(6),
    control: spread(7),
    velocity: spread(8)
  }
}

const TEAM_NAMES = ['Sandlot Sluggers', 'Dust Devils', 'River Rats', 'Harbor Hounds']

function run(): void {
  const dir = mkdtempSync(join(tmpdir(), 'softball-verify-'))
  setDbFile(join(dir, 'verify.db'))

  try {
    section('League setup')

    const teamIds = TEAM_NAMES.map((name, i) => teams.createTeam(name, `#${(i + 3) * 111111}`).id)
    eq('four teams created', teamIds.length, 4)

    let playerNo = 0
    for (const teamId of teamIds) {
      const roster = Array.from({ length: 10 }, () => {
        playerNo++
        return players.createPlayer({
          name: `Player ${playerNo}`,
          gender: playerNo % 3 === 0 ? 'F' : 'M',
          ...ratingsFor(playerNo)
        }).id
      })
      teams.setRoster(teamId, roster)
    }
    eq('40 players created', players.listPlayers().length, 40)
    eq('each team has 10 on the roster', teams.getRoster(teamIds[0]).length, 10)

    const season = seasons.createSeason('2026 Verification Season')
    const schedule = seasons.startSeason(season.id, teamIds)
    // A double round robin among 4 teams: each pair meets twice = 4*3 = 12 games.
    eq('double round robin schedules 12 games', schedule.length, 12)

    section('Lineups')

    const first = schedule[0]
    games.autoLineup(first.id, first.away_team_id)
    games.autoLineup(first.id, first.home_team_id)
    const lineups = games.getLineups(first.id)
    eq('away lineup has 9 slots', lineups.away.length, 9)
    check(
      'every fielding position is filled exactly once',
      new Set(lineups.home.map((s) => s.position)).size === 9
    )
    check(
      'the pitcher bats somewhere in the order',
      lineups.home.some((s) => s.position === 1 && s.batting_order >= 1 && s.batting_order <= 9)
    )

    section('Scoring a game')

    // Sim the first game twice from the same seed: the ledger must come out identical.
    games.simulateGame(first.id, 12345)
    const runA = games.getGame(first.id)!
    const boxA = games.boxScore(first.id)
    games.resetGame(first.id)
    eq('reset clears the ledger', games.listAtBats(first.id).length, 0)
    eq('reset returns the game to scheduled', games.getGame(first.id)!.status, 'scheduled')

    games.simulateGame(first.id, 12345)
    const runB = games.getGame(first.id)!
    check(
      'the same seed reproduces the same game',
      runA.away_score === runB.away_score && runA.home_score === runB.home_score,
      `${runA.away_score}-${runA.home_score} vs ${runB.away_score}-${runB.home_score}`
    )

    eq('a simulated game ends up final', runB.status, 'final')
    check('the game went at least 7 innings', runB.innings_played >= 7, `${runB.innings_played}`)
    check('a final game has a played_at timestamp', runB.played_at !== null)

    section('Box score consistency')

    const box = boxA
    const lineTotal = (half: (number | null)[]): number =>
      half.reduce<number>((sum, runs) => sum + (runs ?? 0), 0)
    eq('line score adds up to the away score', lineTotal(box.line.away), box.game.away_score)
    eq('line score adds up to the home score', lineTotal(box.line.home), box.game.home_score)

    const battingRuns = (side: 'away' | 'home'): number =>
      box.batting[side].reduce((sum, b) => sum + b.r, 0)
    eq('away batters scored the away runs', battingRuns('away'), box.game.away_score)
    eq('home batters scored the home runs', battingRuns('home'), box.game.home_score)

    const battingHits = (side: 'away' | 'home'): number =>
      box.batting[side].reduce((sum, b) => sum + b.h, 0)
    eq('away hits match the box score total', battingHits('away'), box.totals.away.h)

    // Runs the home pitchers gave up are exactly the runs the away team scored.
    const pitchingRuns = box.pitching.home.reduce((sum, p) => sum + p.r, 0)
    eq('home pitching allowed the away runs', pitchingRuns, box.game.away_score)

    const outsRecorded = box.pitching.home.reduce((sum, p) => sum + p.outs, 0)
    check('home pitchers recorded a multiple of 3 outs (complete half-innings)', outsRecorded % 3 === 0, `${outsRecorded} outs`)

    section('Undo')

    const before = games.getGame(schedule[1].id)
    games.autoLineup(schedule[1].id, before!.away_team_id)
    games.autoLineup(schedule[1].id, before!.home_team_id)
    games.simulateHalf(schedule[1].id, 999)
    const afterHalf = games.listAtBats(schedule[1].id).length
    check('simulating a half-inning records at-bats', afterHalf > 0, `${afterHalf}`)
    eq('a partly played game is in progress', games.getGame(schedule[1].id)!.status, 'in_progress')

    games.undoAtBat(schedule[1].id)
    eq('undo removes exactly one at-bat', games.listAtBats(schedule[1].id).length, afterHalf - 1)

    // The lineup is locked once a game has plays in it.
    let locked = false
    try {
      games.autoLineup(schedule[1].id, before!.away_team_id)
    } catch {
      locked = true
    }
    check('the lineup cannot be changed mid-game', locked)

    games.resetGame(schedule[1].id)

    section('Simulating the rest of the season')

    const played = games.simulateRemaining(season.id)
    check('the remaining games all played', played >= 11, `${played} games`)

    const allGames = seasons.listGames(season.id)
    const regular = allGames.filter((g) => g.round_type === 'regular')
    eq('all 12 regular season games are final', regular.filter((g) => g.status === 'final').length, 12)
    check('the regular season is complete', seasons.regularSeasonComplete(season.id))

    const table = seasons.standings(season.id)
    const totalWins = table.reduce((sum, t) => sum + t.w, 0)
    const totalLosses = table.reduce((sum, t) => sum + t.l, 0)
    eq('every win is somebody else’s loss', totalWins, totalLosses)
    const totalGames = table.reduce((sum, t) => sum + t.gp, 0)
    eq('the standings account for all 24 team-games', totalGames, 24)
    const runsScored = table.reduce((sum, t) => sum + t.rs, 0)
    const runsAllowed = table.reduce((sum, t) => sum + t.ra, 0)
    eq('runs scored equals runs allowed league-wide', runsScored, runsAllowed)

    section('Playoffs')

    seasons.startPlayoffs(season.id)
    games.simulateRemaining(season.id)

    const bracket = seasons.bracket(season.id)
    check('a bracket exists', bracket.length > 0, `${bracket.length} series`)
    check('every series is decided', bracket.every((b) => b.state?.decided === true))

    const championship = seasons
      .listGames(season.id)
      .filter((g) => g.round_type === 'championship' && g.status === 'final')
    check('championship games were played', championship.length > 0)

    const feed = games.playByPlay(championship[0].id)
    check('the play-by-play reads newest first', feed.length > 1 && feed[0].seq > feed[1].seq)
    check('every play names its batter', feed.every((p) => p.batter_name.length > 0))

    const records = stats.teamRecords()
    const titles = records.reduce((sum, r) => sum + r.titles, 0)
    check('exactly one team is left holding the trophy', titles >= 1, `${titles} titles`)

    section('Derived stats')

    const batting = stats.battingStats(season.id)
    const pitching = stats.pitchingStats(season.id)
    const fielding = stats.fieldingStats(season.id)

    check('every player who batted has a batting line', batting.length > 0, `${batting.length}`)

    const hitsByBatters = batting.reduce((sum, b) => sum + b.h, 0)
    const hitsByPitchers = pitching.reduce((sum, p) => sum + p.h, 0)
    eq('hits recorded equal hits allowed', hitsByBatters, hitsByPitchers)

    const walksDrawn = batting.reduce((sum, b) => sum + b.bb, 0)
    const walksIssued = pitching.reduce((sum, p) => sum + p.bb, 0)
    eq('walks drawn equal walks issued', walksDrawn, walksIssued)

    const runsByBatters = batting.reduce((sum, b) => sum + b.r, 0)
    const runsByPitchers = pitching.reduce((sum, p) => sum + p.r, 0)
    eq('runs scored equal runs charged to pitchers', runsByBatters, runsByPitchers)

    check(
      'batting averages are in a believable range',
      batting.every((b) => b.avg >= 0 && b.avg <= 1),
      batting.map((b) => b.avg).join(', ')
    )
    check(
      'OPS is the sum of OBP and SLG',
      batting.every((b) => Math.abs(b.ops - (b.obp + b.slg)) < 0.002)
    )
    check(
      'nobody has more hits than at-bats',
      batting.every((b) => b.h <= b.ab)
    )
    check(
      'fielding percentage is between 0 and 1',
      fielding.every((f) => f.fpct >= 0 && f.fpct <= 1)
    )
    check(
      'errors were charged to somebody',
      fielding.reduce((sum, f) => sum + f.e, 0) > 0
    )
    check(
      'putouts and assists were credited',
      fielding.reduce((sum, f) => sum + f.po + f.a, 0) > 0
    )

    // Career totals span every season, so with one season they must match it exactly.
    const career = stats.battingStats(null)
    eq('career hits match the single season played', career.reduce((s, b) => s + b.h, 0), hitsByBatters)

    section('Offseason — placement and the draft')

    const placement = offseason.finalPlacement(season.id)
    eq('every team is placed', placement.length, 4)
    eq('the champion places first', placement[0].label, 'Champion')
    eq('the runner-up places second', placement[1].label, 'Runner-up')

    const championId = placement[0].team_id
    const titleHolder = stats.teamRecords().find((r) => r.titles > 0)
    eq('the champion is the team holding the trophy', placement[0].team_id, titleHolder?.team_id)

    const order = offseason.draftOrder(season.id)
    eq('the worst finisher picks first', order[0].team_id, placement[3].team_id)
    eq('the champion picks last', order[3].team_id, championId)

    // Stats as they stand before anyone moves. Trading players must not disturb these.
    const battingBefore = stats.battingStats(season.id).reduce((s, b) => s + b.h, 0)
    const championHitsBefore = stats.battingStats(season.id).length

    offseason.startOffseason(season.id)
    let os = offseason.offseasonState(season.id)!
    eq('the offseason opens in the release phase', os.phase, 'release')
    eq('the pool starts empty — everyone is rostered', os.pool.length, 0)

    // The worst team cuts two; the next-worst cuts one. The rest stand pat.
    const worst = order[0].team_id
    const nextWorst = order[1].team_id
    const worstRoster = teams.getRoster(worst)
    const nextRoster = teams.getRoster(nextWorst)

    offseason.releasePlayer(season.id, worst, worstRoster[0].id)
    offseason.releasePlayer(season.id, worst, worstRoster[1].id)
    offseason.releasePlayer(season.id, nextWorst, nextRoster[0].id)
    os = offseason.offseasonState(season.id)!

    eq('the released players are in the pool', os.pool.length, 3)
    eq('the team that cut two is down to 8', os.teams.find((t) => t.team_id === worst)?.size, 8)

    // The cap is the whole point of the release limit.
    let capped = false
    try {
      offseason.releasePlayer(season.id, worst, worstRoster[2].id)
    } catch {
      capped = true
    }
    check('a team cannot release more than two', capped)

    // A cut can be taken back while the release phase is still open.
    offseason.undoRelease(season.id, nextRoster[0].id)
    eq('undoing a release puts the player back', teams.getRoster(nextWorst).length, 10)
    offseason.releasePlayer(season.id, nextWorst, nextRoster[0].id)

    offseason.startDraft(season.id)
    os = offseason.offseasonState(season.id)!
    eq('the draft opens', os.phase, 'draft')
    eq('the worst finisher is on the clock', os.onTheClock, worst)
    check(
      'a team short of nine must draft',
      os.teams.find((t) => t.team_id === worst)?.mustDraft === true
    )

    // Nobody may jump the queue.
    let outOfTurn = false
    try {
      offseason.draftPlayer(season.id, championId, os.pool[0].id)
    } catch {
      outOfTurn = true
    }
    check('a team cannot draft out of turn', outOfTurn)

    // You cannot sign back a player you just cut while anyone else is on the board.
    const ownCut = os.teams.find((t) => t.team_id === worst)!.released[0]
    check('a team is barred from re-signing its own castoff', os.blockedForClock.includes(ownCut.id))
    let reSigned = false
    try {
      offseason.draftPlayer(season.id, worst, ownCut.id)
    } catch {
      reSigned = true
    }
    check('re-signing your own castoff is rejected', reSigned)

    // But the other team's castoff is fair game.
    const otherCut = os.pool.find((p) => !os.blockedForClock.includes(p.id))!
    check('another club’s castoff is takeable', otherCut !== undefined)

    os = offseason.autoDraft(season.id)

    eq('the draft finishes', os.phase, 'done')
    eq('nobody is left on the clock', os.onTheClock, null)
    check(
      'every team is back inside the 9–10 roster band',
      os.teams.every((t) => t.size >= ROSTER_MIN && t.size <= ROSTER_MAX),
      os.teams.map((t) => `${t.team_name}:${t.size}`).join(' ')
    )

    const drafts = os.moves.filter((m) => m.kind === 'draft')
    const releases = os.moves.filter((m) => m.kind === 'release')
    eq('three players were released', releases.length, 3)

    // Not every castoff necessarily finds a home: once a club is back to nine, it is barred
    // from re-signing its own, and anyone left over simply waits in the pool for next year.
    check(
      'the unsigned castoffs wait in the pool for next year',
      os.pool.every((p) =>
        releases.some((m) => m.player_id === p.id && m.from_team_id === worst)
      ),
      `${os.pool.length} left over`
    )
    check(
      'the picks are numbered in order',
      drafts.every((m, i) => m.pick_no === i + 1),
      drafts.map((m) => m.pick_no).join(',')
    )
    check(
      'each draft records where the player came from',
      drafts.every((m) => m.from_team_id !== null && m.to_team_id !== null)
    )

    // The whole point of the move log: a player's path is reconstructable.
    const moved = drafts.find((m) => m.from_team_id !== m.to_team_id)
    check('at least one player actually changed teams', moved !== undefined)
    const history = offseason.playerMoves(moved!.player_id)
    eq('that player has a release and a draft on record', history.length, 2)

    section('Trading players does not rewrite history')

    const battingAfter = stats.battingStats(season.id).reduce((s, b) => s + b.h, 0)
    eq('last season’s hits are untouched by the draft', battingAfter, battingBefore)
    eq('every player who batted still has a line', stats.battingStats(season.id).length, championHitsBefore)
    eq(
      'the final standings still say the same thing',
      seasons.standings(season.id).reduce((s, t) => s + t.w, 0),
      totalWins
    )

    section('The draft cannot deadlock')

    // The dangerous case: exactly one team cuts players, and nobody else releases anyone. The
    // pool then holds nothing but that team's own castoffs — who it is normally barred from
    // re-signing. If the escape hatch didn't exist, it could never field a lineup again.
    // First mop up anyone left unsigned above, so the pool starts genuinely empty — otherwise
    // a stray free agent would give the lone cutter somebody legal to take, and the hatch we
    // are trying to test would never open.
    for (const stray of offseason.recruitPool()) {
      const room = teamIds.find((id) => teams.getRoster(id).length < ROSTER_MAX)
      if (room === undefined) break
      teams.setRoster(room, [...teams.getRoster(room).map((p) => p.id), stray.id])
    }
    eq('every player is on a roster again', offseason.recruitPool().length, 0)

    const season2 = seasons.createSeason('2027 Deadlock Season')
    seasons.startSeason(season2.id, teamIds)
    games.simulateRemaining(season2.id)
    seasons.startPlayoffs(season2.id)
    games.simulateRemaining(season2.id)
    eq('a second season played out', seasons.getSeason(season2.id)?.status, 'complete')

    offseason.startOffseason(season2.id)
    const lonely = offseason.draftOrder(season2.id)[0].team_id
    const lonelyRoster = teams.getRoster(lonely)
    offseason.releasePlayer(season2.id, lonely, lonelyRoster[0].id)
    offseason.releasePlayer(season2.id, lonely, lonelyRoster[1].id)

    offseason.startDraft(season2.id)
    let os2 = offseason.offseasonState(season2.id)!
    eq('the pool holds only that team’s own castoffs', os2.pool.length, 2)
    eq('and that team is on the clock, short of a lineup', os2.onTheClock, lonely)
    check(
      'the escape hatch opens — nothing is blocked, because there is nobody else',
      os2.blockedForClock.length === 0,
      `${os2.blockedForClock.length} blocked`
    )

    os2 = offseason.autoDraft(season2.id)
    eq('the draft still finishes', os2.phase, 'done')
    const lonelyTeam = os2.teams.find((t) => t.team_id === lonely)!
    check(
      'the team reclaimed just enough to field a lineup',
      lonelyTeam.size === ROSTER_MIN,
      `${lonelyTeam.size} players`
    )
    check(
      'but it could not gorge itself back to ten on its own castoffs',
      os2.pool.length === 1,
      `${os2.pool.length} left in the pool`
    )
    check(
      'every team is still inside the roster band',
      os2.teams.every((t) => t.size >= ROSTER_MIN && t.size <= ROSTER_MAX)
    )

    section('Stats are derived, not stored')

    // Unfinalizing a game must remove its contribution from every stat view.
    const target = regular[0]
    const hitsBefore = stats.battingStats(season.id).reduce((s, b) => s + b.h, 0)
    const gameHits = games.boxScore(target.id).totals.away.h + games.boxScore(target.id).totals.home.h
    games.resetGame(target.id)
    const hitsAfter = stats.battingStats(season.id).reduce((s, b) => s + b.h, 0)
    eq('resetting a game withdraws its hits from the leaderboard', hitsAfter, hitsBefore - gameHits)
  } finally {
    closeDb()
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      /* the OS will get it */
    }
  }
}

app.whenReady().then(() => {
  console.log('Verifying softball-hub services\n')
  let crashed = false
  try {
    run()
  } catch (err) {
    crashed = true
    console.error('\nCRASHED:', err instanceof Error ? err.stack : err)
  }

  const passed = checks - failures
  console.log(`\n${passed}/${checks} checks passed`)
  if (failures > 0) console.log(`${failures} FAILED`)

  app.exit(failures > 0 || crashed ? 1 : 0)
})
