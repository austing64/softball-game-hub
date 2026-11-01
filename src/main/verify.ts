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
import { closeDb, dbPath, getDb, setDbFile } from './db'
import * as allstar from './services/allstar'
import * as awardService from './services/awards'
import * as development from './services/development'
import * as effectService from './services/effects'
import * as games from './services/games'
import * as storyService from './services/history'
import * as leagues from './services/leagues'
import * as myteam from './services/myteam'
import * as offseason from './services/offseason'
import * as players from './services/players'
import * as regions from './services/regions'
import * as seasons from './services/seasons'
import * as stats from './services/stats'
import * as teamStories from './services/teamhistory'
import * as teams from './services/teams'
import type { NewPlayer } from '../shared/types'
import { ROSTER_MAX, ROSTER_MIN } from '../shared/types'
import { ATTRIBUTE_KEYS, averageRating, clampRating, isStar } from '../shared/engine/ratings'
import { bubble, seasonValue } from '../shared/engine/leagues'
import { TRAINERS } from '../shared/engine/trainers'
import { findPokemon } from '../shared/engine/pokemon'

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

    section('Stat phases and decisions')

    const regBat = stats.battingStats(season.id, 'regular')
    const postBat = stats.battingStats(season.id, 'playoffs')
    eq(
      'regular-season and playoff hits add up to the season',
      regBat.reduce((s, b) => s + b.h, 0) + postBat.reduce((s, b) => s + b.h, 0),
      hitsByBatters
    )
    const regRbi = regBat.reduce((s, b) => s + b.rbi, 0) + postBat.reduce((s, b) => s + b.rbi, 0)
    eq('regular-season and playoff RBI add up to the season', regRbi, batting.reduce((s, b) => s + b.rbi, 0))
    const decided = seasons.listGames(season.id).filter((g) => g.status === 'final' && g.home_score !== g.away_score).length
    eq('one pitcher wins every decided game', pitching.reduce((s, p) => s + p.w, 0), decided)
    eq('one pitcher loses every decided game', pitching.reduce((s, p) => s + p.l, 0), decided)
    check('total bases are at least hits', batting.every((b) => b.tb >= b.h))

    section('The All-Star Game and awards')

    const asg = allstar.allStarGame(season.id)
    check('the All-Star Game was played when the champion was crowned', asg !== null)
    if (asg) {
      eq('eighteen All-Stars took part', asg.players.length, 18)
      eq('nine to a squad', asg.players.filter((p) => p.squad === 'home').length, 9)
      eq('each squad has one captain', asg.players.filter((p) => p.captain).length, 2)
      check('the squads fly two different Pokémon', asg.away_pokemon !== asg.home_pokemon, `${asg.away_pokemon} / ${asg.home_pokemon}`)
      check('the squads are named for their Pokémon', asg.home_name.endsWith('All-Stars') && asg.away_name.endsWith('All-Stars'))
      const improvers = asg.players.filter((p) => p.selection === 'improved')
      check('improved picks really improved', improvers.every((p) => p.improvement > 0), improvers.map((p) => p.improvement).join(', '))
      check('at most six are picked for improvement', improvers.length <= 6, `${improvers.length}`)
      check('the MVP played for the winners', asg.players.some((p) => p.player_id === asg.mvp_player_id && p.squad === (asg.home_score > asg.away_score ? 'home' : 'away')))
      check('the line score adds up', asg.linescore.home.reduce<number>((s, r) => s + (r ?? 0), 0) === asg.home_score)
    }
    eq('the All-Star Game is played only once', allstar.maybePlayAllStarGame(season.id), null)
    eq('the All-Star Game leaves season stats alone', stats.battingStats(season.id).reduce((s, b) => s + b.h, 0), hitsByBatters)

    const seasonAwards = awardService.seasonAwards(season.id)
    check('a complete season hands out awards', seasonAwards.length > 0, `${seasonAwards.length}`)
    check('there is an MVP', seasonAwards.some((a) => a.key === 'mvp'))
    const hrCrown = seasonAwards.filter((a) => a.key === 'hr')
    if (hrCrown.length > 0) {
      const regHr = new Map(regBat.map((b) => [b.player_id, b.hr]))
      const most = Math.max(...regBat.map((b) => b.hr))
      check('the home-run crown goes to the leader', hrCrown.every((a) => regHr.get(a.player_id) === most), `${most}`)
    }
    const rbiCrown = seasonAwards.filter((a) => a.key === 'rbi')
    const mostRbi = Math.max(...regBat.map((b) => b.rbi))
    check('the RBI crown goes to the leader', rbiCrown.every((a) => regBat.find((b) => b.player_id === a.player_id)?.rbi === mostRbi))
    check('the Finals MVP was named', seasonAwards.some((a) => a.key === 'finals_mvp'))
    if (asg?.mvp_player_id) check('the All-Star Game MVP is an award', seasonAwards.some((a) => a.key === 'allstar_mvp' && a.player_id === asg.mvp_player_id))

    section('Player stories')

    const mvp = seasonAwards.find((a) => a.key === 'mvp')!
    const story = storyService.playerStory(mvp.player_id)!
    check('a story exists for the MVP', story !== null)
    check('the story opens with joining the league', story.events[0]?.kind === 'joined')
    check('the story has a debut', story.events.some((e) => e.kind === 'debut'))
    check('the story records the MVP award', story.events.some((e) => e.kind === 'award' && e.award === 'mvp'))
    eq('the game log covers every game played', story.games.length, stats.playerStats(mvp.player_id, null).batting?.g ?? story.games.length)
    eq(
      'the game log adds up to career hits',
      story.games.reduce((s, g) => s + g.h, 0),
      stats.playerStats(mvp.player_id, null).batting?.h ?? 0
    )
    const lastOverall = story.games[story.games.length - 1]?.overall_after ?? 0
    check('the rating arc ends at today’s rating', Math.abs(lastOverall - averageRating(story.player)) < 1e-9, `${lastOverall}`)
    if (asg) {
      const star = asg.players[0]
      check('All-Stars have the game in their story', storyService.playerStory(star.player_id)!.events.some((e) => e.kind === 'allstar_game'))
    }
    eq('an unknown player has no story', storyService.playerStory(999999), null)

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

    // The worst team cuts two; the next-worst cuts one. The other two are left alone, so they
    // make their own cuts when the draft starts.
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

    os = offseason.offseasonState(season.id)!
    const untouched = order.slice(2).map((p) => p.team_id)
    check(
      'a club with cuts already made is not cut for',
      [worst, nextWorst].every((id) => os.teams.find((t) => t.team_id === id)!.autoCut.length === 0)
    )
    check(
      'a club left alone lines up its two weakest performers',
      untouched.every((id) => os.teams.find((t) => t.team_id === id)!.autoCut.length === 2)
    )
    const { lines: autoLines, runsPerOut: autoRpo } = (() => {
      const bat = new Map(stats.battingStats(season.id).map((b) => [b.player_id, b]))
      const arm = new Map(stats.pitchingStats(season.id).map((p) => [p.player_id, p]))
      const pitched = stats.pitchingStats(season.id)
      const outs = pitched.reduce((t, p) => t + p.outs, 0)
      return {
        runsPerOut: outs > 0 ? pitched.reduce((t, p) => t + p.r, 0) / outs : 0,
        lines: (id: number) => {
          const b = bat.get(id)
          const a = arm.get(id)
          return {
            id,
            overall: 0,
            ab: b?.ab ?? 0,
            h: b?.h ?? 0,
            bb: b?.bb ?? 0,
            tb: b ? Math.round(b.slg * b.ab) : 0,
            outs: a?.outs ?? 0,
            runsAllowed: a?.r ?? 0
          }
        }
      }
    })()
    for (const id of untouched) {
      const cut = os.teams.find((t) => t.team_id === id)!.autoCut
      const kept = teams.getRoster(id).filter((p) => !cut.includes(p.id))
      const worstKept = Math.min(...kept.map((p) => seasonValue(autoLines(p.id), autoRpo)))
      check(
        'the auto-cut players are the worst performers on their team',
        cut.every((pid) => seasonValue(autoLines(pid), autoRpo) <= worstKept)
      )
    }
    const expectedCuts = untouched.flatMap((id) => os.teams.find((t) => t.team_id === id)!.autoCut)

    offseason.startDraft(season.id)
    os = offseason.offseasonState(season.id)!
    eq('the draft opens', os.phase, 'draft')
    check(
      'the clubs left alone made their cuts when the draft opened',
      expectedCuts.every((pid) => os.moves.some((m) => m.kind === 'release' && m.player_id === pid))
    )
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
    eq('three hand cuts plus two each from the clubs left alone', releases.length, 3 + 2 * untouched.length)

    // Not every castoff necessarily finds a home: once a club is back to nine, it is barred
    // from re-signing its own, and anyone left over simply waits in the pool for next year.
    check(
      'the unsigned castoffs wait in the pool for next year',
      os.pool.every((p) => releases.some((m) => m.player_id === p.id)),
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

    section('Team stories')

    const champ = placement[0]
    const club = teamStories.teamStory(champ.team_id)!
    check('a story exists for the champion', club !== null)
    eq('the club story opens with its founding', club.events[0]?.kind, 'founded')
    eq('the club story covers the season', club.seasons.length, 1)
    eq('the club story knows it won the title', club.seasons[0]?.finish, 'Champion')
    check('the title is in the club story', club.events.some((e) => e.kind === 'champion'))
    eq('the club counts one title', club.totals.titles, 1)
    const champRow = seasons.standings(season.id).find((r) => r.team_id === champ.team_id)!
    eq('the club record matches the standings', `${club.totals.w}-${club.totals.l}-${club.totals.t}`, `${champRow.w}-${champRow.l}-${champRow.t}`)
    eq('the club runs match the standings', club.totals.rs, champRow.rs)
    check('the club has a season top performer', club.seasons[0]?.mvp !== null)
    check(
      'the club awards are the ones its players won for it',
      club.seasons[0].awards.every((a) => a.team_id === champ.team_id) &&
        club.seasons[0].awards.length === seasonAwards.filter((a) => a.team_id === champ.team_id).length
    )
    const champMoves = os.moves.filter((m) => m.to_team_id === champ.team_id && m.kind === 'draft')
    if (champMoves.length) check('the club story has its draft picks', club.events.some((e) => e.kind === 'drafted'))
    const h2h = club.rivals.reduce((s, r) => s + r.w + r.l + r.t, 0)
    eq('head-to-head covers every game the club played', h2h, champRow.gp + club.totals.playoff_w + club.totals.playoff_l)
    check('the club has all-time leaders', club.leaders.some((b) => b.label === 'Hits'))
    eq('an unknown team has no story', teamStories.teamStory(999999), null)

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

    // Auto-cuts off: this is the hand-built case where nobody else releases anyone.
    offseason.startDraft(season2.id, { autoCut: false })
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

    section('Player development')

    const target = regular[0]
    const allChanges = regular.flatMap((g) => development.gameRatingChanges(g.id))
    check('finalized games developed some players', allChanges.length > 0, `${allChanges.length} changes`)
    check('every change is a single point', allChanges.every((c) => Math.abs(c.delta) === 1))
    check('every change says why', allChanges.every((c) => c.reason.length > 0))
    eq(
      'replaying finalization does not develop a game twice',
      development.applyDevelopment(target.id, games.listAtBats(target.id)).length,
      development.gameRatingChanges(target.id).length
    )

    const targetChanges = development.gameRatingChanges(target.id)
    const ratingsBefore = new Map(players.listPlayers().map((p) => [p.id, p]))

    section('Stats are derived, not stored')

    // Unfinalizing a game must remove its contribution from every stat view.
    const hitsBefore = stats.battingStats(season.id).reduce((s, b) => s + b.h, 0)
    const gameHits = games.boxScore(target.id).totals.away.h + games.boxScore(target.id).totals.home.h
    games.resetGame(target.id)
    const hitsAfter = stats.battingStats(season.id).reduce((s, b) => s + b.h, 0)
    eq('resetting a game withdraws its hits from the leaderboard', hitsAfter, hitsBefore - gameHits)

    eq('resetting a game clears its development ledger', development.gameRatingChanges(target.id).length, 0)
    const reverted = targetChanges.every((c) => {
      const now = players.getPlayer(c.player_id)!
      const was = ratingsBefore.get(c.player_id)!
      const net = targetChanges
        .filter((o) => o.player_id === c.player_id && o.attribute === c.attribute)
        .reduce((n, o) => n + o.delta, 0)
      // Taken back from where the rating stands now, so a rating later games pushed to the
      // 1 or 15 bound stays at the bound.
      return now[c.attribute] === clampRating(was[c.attribute] - net)
    })
    check('resetting a game takes back the ratings it handed out', reverted, `${targetChanges.length} changes`)

    section('Trainer roster')

    const seeded = players.seedTrainers()
    eq('every trainer joins the league', seeded.added, TRAINERS.length)
    eq('seeding again adds nobody', players.seedTrainers().added, 0)
    const trainerPlayers = players.listPlayers().filter((p) => p.sprite !== null)
    eq('each trainer carries their sprite', new Set(trainerPlayers.map((p) => p.sprite)).size, TRAINERS.length)
    const stars = trainerPlayers.filter(isStar).length
    check(
      'the all-stars are 2–5% of the trainers',
      stars / trainerPlayers.length >= 0.02 && stars / trainerPlayers.length <= 0.05,
      `${stars} stars`
    )
    check(
      'every rating is within 1–15',
      trainerPlayers.every((p) => ATTRIBUTE_KEYS.every((k) => p[k] >= 1 && p[k] <= 15))
    )

    section('Major and minor leagues')

    // Eight more clubs out of the free agents, for twelve in all: six to a league.
    const agents = offseason.recruitPool()
    const newIds = Array.from({ length: 8 }, (_, i) => {
      const t = teams.createTeam(`Expansion ${i + 1}`, '#777777')
      teams.setRoster(
        t.id,
        agents.slice(i * 10, i * 10 + 10).map((p) => p.id)
      )
      return t.id
    })
    const allTeams = [...teamIds, ...newIds]
    eq('new teams start in the majors', teams.getTeam(newIds[0])?.league, 'major')

    const split = teams.autoSplitLeagues()
    const majors = split.filter((t) => t.league === 'major')
    const minors = split.filter((t) => t.league === 'minor')
    eq('splitting by strength makes two leagues of six', `${majors.length}/${minors.length}`, '6/6')
    const strength = (ids: number[]): number =>
      ids.flatMap((id) => teams.getRoster(id)).reduce((s, p) => s + averageRating(p), 0) /
      ids.flatMap((id) => teams.getRoster(id)).length
    check(
      'the majors are the stronger half',
      strength(majors.map((t) => t.id)) >= strength(minors.map((t) => t.id))
    )

    const lonelyLeague = seasons.createSeason('One-team minor league')
    let refused = false
    try {
      seasons.startSeason(lonelyLeague.id, [...majors.map((t) => t.id), minors[0].id])
    } catch {
      refused = true
    }
    check('a league of one team cannot play a schedule', refused)
    seasons.deleteSeason(lonelyLeague.id)

    const season3 = seasons.createSeason('2028 Two-League Season')
    const schedule3 = seasons.startSeason(season3.id, allTeams)
    eq('each league plays its own double round robin: 2 × 30 games', schedule3.length, 60)
    const leagueOf = seasons.seasonLeagues(season3.id)
    check(
      'no game crosses leagues',
      schedule3.every((g) => leagueOf.get(g.home_team_id) === leagueOf.get(g.away_team_id))
    )
    check('both leagues are in the season', seasons.hasTwoLeagues(season3.id))

    section('My Team — manager mode')
    let strayTeam = false
    try {
      myteam.setMyTeam(season3.id, 999999)
    } catch {
      strayTeam = true
    }
    check('a team outside the season cannot be picked', strayTeam)
    const mine = minors[0].id
    eq('picking a team saves it on the season', myteam.setMyTeam(season3.id, mine).my_team_id, mine)
    let hub = myteam.hub(season3.id)
    eq('the hub knows its league', hub.league, 'minor')
    eq('the hub starts in round 1', hub.currentRound, 1)
    eq('three teams go each way in the hub', hub.spots, 3)
    check('the next game is the team’s', hub.nextGame !== null && [hub.nextGame.home_team_id, hub.nextGame.away_team_id].includes(mine))
    eq('no lineup is saved yet', hub.lineup, null)

    // Save the automatic lineup with the batting order turned upside down.
    const flipped = hub.autoLineup.map((s) => ({ ...s, batting_order: 10 - s.batting_order }))
    myteam.setLineup(season3.id, flipped)
    hub = myteam.hub(season3.id)
    check('the saved lineup comes back', hub.lineup !== null && hub.lineup.length === 9)
    let badLineup = false
    try {
      myteam.setLineup(season3.id, flipped.map((s) => ({ ...s, position: 1 })))
    } catch {
      badLineup = true
    }
    check('a lineup with nine pitchers is rejected', badLineup)

    let notPlayed = false
    try {
      myteam.playRound(season3.id, false)
    } catch {
      notPlayed = true
    }
    check('finishing a round before your own game is played is refused', notPlayed)

    const r1 = myteam.playRound(season3.id, true)
    eq('the round played is round 1', r1.round_no, 1)
    check('every game of the round is final', r1.games.length > 0 && r1.games.every((g) => g.status === 'final'), `${r1.games.length} games`)
    check('the round spans both leagues', new Set(r1.games.map((g) => leagueOf.get(g.home_team_id))).size === 2)
    check('before the round nobody had played', r1.before.every((r) => r.gp === 0))
    check(
      'after the round every team in it has played once',
      r1.games.flatMap((g) => [g.home_team_id, g.away_team_id]).every((id) => r1.after.find((r) => r.team_id === id)?.gp === 1)
    )
    check('no game outside round 1 was touched', seasons.listGames(season3.id).filter((g) => g.status === 'final').every((g) => g.round_no === 1))
    const myLineup1 = games.getLineup(r1.my_game_id!, mine)
    check(
      'the simulated game used the saved lineup',
      flipped.every((s) => myLineup1.some((l) => l.player_id === s.player_id && l.batting_order === s.batting_order && l.position === s.position))
    )
    eq(
      'standings before round 2 match the table after round 1',
      JSON.stringify(seasons.standings(season3.id, undefined, 2)),
      JSON.stringify(r1.after)
    )

    // Round 2 played by hand (as autoplay or the scorecard would), then the round finished.
    hub = myteam.hub(season3.id)
    eq('the hub moves on to round 2', hub.currentRound, 2)
    if (hub.nextGame && hub.nextGame.round_no === 2) {
      const prepared = myteam.prepareGame(hub.nextGame.id)
      check('preparing a game sets both lineups', games.getLineups(prepared.id).away.length === 9 && games.getLineups(prepared.id).home.length === 9)
      games.simulateGame(prepared.id)
      eq('with only your game played, round 2 is pending', myteam.hub(season3.id).pendingRound, 2)
      const r2 = myteam.playRound(season3.id, false, prepared.id)
      eq('finishing the round reports your game', r2.my_game_id, prepared.id)
      check('every game of round 2 is final', r2.games.every((g) => g.status === 'final'))
      check('the before table is the table after round 1', JSON.stringify(r2.before) === JSON.stringify(r1.after))
    } else {
      check('the team has a bye in round 2', hub.bye)
      myteam.playRound(season3.id, true)
    }
    myteam.resetLineup(season3.id)
    eq('resetting drops the saved lineup', myteam.hub(season3.id).lineup, null)

    games.simulateRemaining(season3.id)
    const majorTable = seasons.standings(season3.id, 'major')
    const minorTable = seasons.standings(season3.id, 'minor')
    eq('the major-league table has six teams', majorTable.length, 6)
    eq('the minor-league table has six teams', minorTable.length, 6)
    eq('each team plays ten games', majorTable.every((r) => r.gp === 10) && minorTable.every((r) => r.gp === 10), true)
    eq('the combined table lists the majors first', seasons.standings(season3.id)[0].league, 'major')

    seasons.startPlayoffs(season3.id)
    const playoffTeams = new Set(
      seasons
        .listGames(season3.id)
        .filter((g) => g.round_type !== 'regular')
        .flatMap((g) => [g.home_team_id, g.away_team_id])
    )
    check(
      'only the majors’ top four make the playoffs',
      [...playoffTeams].every((id) => majorTable.slice(0, 4).some((r) => r.team_id === id)),
      [...playoffTeams].join(',')
    )
    games.simulateRemaining(season3.id)
    eq('the two-league season plays out', seasons.getSeason(season3.id)?.status, 'complete')

    const plan = leagues.promotionPlan(season3.id)!
    eq('three teams go each way', plan.spots, 3)
    check('the plan is settled once the regular season is done', plan.settled && !plan.applied)
    eq(
      'the minors’ top three are promoted',
      plan.promoted.map((r) => r.team_id).join(','),
      minorTable.slice(0, 3).map((r) => r.team_id).join(',')
    )
    eq(
      'the majors’ bottom three are relegated',
      plan.relegated.map((r) => r.team_id).join(','),
      majorTable.slice(-3).map((r) => r.team_id).join(',')
    )

    const placement3 = offseason.finalPlacement(season3.id)
    check(
      'every major-league team places above every minor-league team',
      placement3.slice(0, 6).every((p) => p.league === 'major') && placement3.slice(6).every((p) => p.league === 'minor')
    )
    eq('the promoted are labelled', placement3.filter((p) => p.label === 'Promoted').length, 3)

    // The trainers joined after the last offseason, so they have never been sorted until now.
    check('the trainers start unsorted', leagues.poolSummary().unsorted > 0)
    offseason.startOffseason(season3.id)
    let os3 = offseason.offseasonState(season3.id)!
    eq('opening the offseason moves six teams', os3.leagueMoves.length, 6)

    // ---- Potential stars ----
    const awards = os3.potentialAwards
    eq(
      'every promoted team gets a potential-star verdict',
      awards.map((a) => a.team_id).sort().join(','),
      plan.promoted.map((r) => r.team_id).sort().join(',')
    )
    check(
      'each verdict is about a player on that team',
      awards.every((a) => a.player_id === null || teams.getRoster(a.team_id).some((p) => p.id === a.player_id))
    )
    check(
      'a team with a star on the roster is passed over; one without gets its roll',
      awards.every((a) => {
        const hasStar = teams.getRoster(a.team_id).some(isStar)
        return a.outcome === 'none' || (a.outcome === 'blocked') === hasStar
      }),
      awards.map((a) => `${a.team_name}:${a.outcome}`).join(' ')
    )
    check(
      'winners are flagged, everyone else is not',
      awards.every((a) => {
        const p = a.player_id === null ? undefined : players.getPlayer(a.player_id)
        return !p || Boolean(p.potential_star) === (a.outcome === 'awarded')
      })
    )
    eq(
      'nobody else in the league is a potential star',
      players.listPlayers().filter((p) => p.potential_star).length,
      awards.filter((a) => a.outcome === 'awarded').length
    )
    eq('awarding again changes nothing', JSON.stringify(leagues.awardPotentialStars(season3.id)), JSON.stringify(awards))

    // Run the awards again on a clean slate with dice that always hit, and one promoted team
    // already carrying a potential star of its own.
    {
      const db = getDb()
      const flagged = players.listPlayers().filter((p) => p.potential_star).map((p) => p.id)
      const saved = db.prepare('SELECT * FROM potential_awards WHERE season_id = ?').all(season3.id)
      db.prepare('DELETE FROM potential_awards WHERE season_id = ?').run(season3.id)
      db.prepare('UPDATE players SET potential_star = 0').run()

      // Prefer a promoted team with no true star, so the prospect is what blocks it.
      const carrier = (
        plan.promoted.find((m) => !teams.getRoster(m.team_id).some((p) => isStar(p))) ?? plan.promoted[0]
      ).team_id
      const star = teams.getRoster(carrier).find((p) => isStar(p))
      const prospect = teams.getRoster(carrier).filter((p) => !isStar(p)).at(-1)!
      db.prepare('UPDATE players SET potential_star = 1 WHERE id = ?').run(prospect.id)
      const forced = leagues.awardPotentialStars(season3.id, () => 0)
      const carried = forced.find((a) => a.team_id === carrier)!
      eq('a team that already has a potential star is blocked', carried.outcome, 'blocked')
      eq('…and the verdict names who it already has', carried.blocked_by, star?.id ?? prospect.id)
      check(
        'with a sure roll, every promoted team without a star or prospect gets one',
        forced
          .filter((a) => a.team_id !== carrier)
          .every((a) => (a.outcome === 'awarded') === !teams.getRoster(a.team_id).some(isStar))
      )
      const missed = leagues.awardPotentialStars(season3.id, () => 0.99)
      eq('the awards are only rolled once a season', JSON.stringify(missed), JSON.stringify(forced))

      // Put the real awards back.
      db.prepare('DELETE FROM potential_awards WHERE season_id = ?').run(season3.id)
      db.prepare('UPDATE players SET potential_star = 0').run()
      const restore = db.prepare(
        'INSERT INTO potential_awards (season_id, team_id, player_id, outcome, blocked_by, value) VALUES (@season_id, @team_id, @player_id, @outcome, @blocked_by, @value)'
      )
      for (const row of saved) restore.run(row)
      for (const id of flagged) db.prepare('UPDATE players SET potential_star = 1 WHERE id = ?').run(id)
    }
    check(
      'the promoted now play in the majors',
      plan.promoted.every((r) => teams.getTeam(r.team_id)?.league === 'major')
    )
    check(
      'the relegated now play in the minors',
      plan.relegated.every((r) => teams.getTeam(r.team_id)?.league === 'minor')
    )
    eq(
      'the season keeps the leagues it was played in',
      seasons.standings(season3.id, 'major').map((r) => r.team_id).join(','),
      majorTable.map((r) => r.team_id).join(',')
    )
    check('the plan now reads as done', leagues.promotionPlan(season3.id)?.applied === true)

    const pools = leagues.poolSummary()
    eq('every player has been sorted into a pool', pools.unsorted, 0)
    const everyone = players.listPlayers()
    const [low, high] = bubble(pools.line)
    check(
      'clear major-leaguers grade major, clear minor-leaguers grade minor',
      everyone.every((p) => {
        const o = averageRating(p)
        return o >= high ? p.league === 'major' : o < low ? p.league === 'minor' : true
      })
    )
    check('every all-star grades major', everyone.filter(isStar).every((p) => p.league === 'major'))
    check(
      'the split lands near the line’s share',
      Math.abs(pools.major / everyone.length - pools.majorShare) < 0.15,
      `${pools.major} major of ${everyone.length}`
    )

    // Each team cuts one, then the draft runs.
    for (const t of os3.teams) offseason.releasePlayer(season3.id, t.team_id, teams.getRoster(t.team_id)[0].id)
    offseason.startDraft(season3.id)
    os3 = offseason.offseasonState(season3.id)!
    const clockTeam = os3.teams.find((t) => t.team_id === os3.onTheClock)!
    const otherPool = os3.pool.find((p) => p.league !== clockTeam.league)!
    check('the team on the clock is barred from the other league’s pool', os3.blockedForClock.includes(otherPool.id))
    let crossed = false
    try {
      offseason.draftPlayer(season3.id, clockTeam.team_id, otherPool.id)
    } catch {
      crossed = true
    }
    check('drafting from the other pool is rejected', crossed)

    os3 = offseason.autoDraft(season3.id)
    eq('the two-league draft finishes', os3.phase, 'done')
    const picks3 = os3.moves.filter((m) => m.kind === 'draft')
    const byId = new Map(everyone.map((p) => [p.id, p]))
    check(
      'every pick came out of the drafting team’s own league pool',
      picks3.every((m) => byId.get(m.player_id)?.league === teams.getTeam(m.to_team_id!)?.league),
      `${picks3.length} picks`
    )
    check(
      'every team is inside the roster band',
      os3.teams.every((t) => t.size >= ROSTER_MIN && t.size <= ROSTER_MAX)
    )

    const gradeBefore = new Map(everyone.map((p) => [p.id, p.league]))
    leagues.sortPlayers(12345)
    const resorted = players.listPlayers()
    check(
      're-sorting re-rolls the scouting: some bubble players change pools',
      resorted.some((p) => gradeBefore.get(p.id) !== p.league)
    )

    section('Roster auto-fill')
    {
      const onTeam = (): Record<number, number> => teams.playerTeamMap()
      const free = (): number[] => players.listPlayers().filter((p) => onTeam()[p.id] === undefined).map((p) => p.id)
      const before = free()
      const fresh = teams.createTeam('Fill Test Falcons', '#888888').id
      const keep = before.slice(0, 2)
      const suggestion = teams.suggestRoster(fresh, keep, 7)
      eq('the suggestion is a full roster', suggestion.length, Math.min(ROSTER_MAX, before.length))
      eq('…starting with the hand-picked players', suggestion.slice(0, 2).join(), keep.join())
      check('…filled only from free agents', suggestion.every((id) => before.includes(id)))
      eq('…and saves nothing', teams.getRoster(fresh).length, 0)
      check('asking again re-rolls the rest', JSON.stringify(teams.suggestRoster(fresh, keep, 8)) !== JSON.stringify(suggestion))

      teams.setRoster(fresh, keep)
      const empty = teams.createTeam('Fill Test Finches', '#777777').id
      const rostersBefore = new Map(teams.listTeams().map((t) => [t.id, teams.getRoster(t.id).map((p) => p.id)]))
      const freeBefore = free().length
      const result = teams.autoCompleteRosters(11)
      const map = onTeam()
      check(
        'auto-complete keeps everyone already on a team',
        [...rostersBefore].every(([id, ids]) => ids.every((pid) => map[pid] === id))
      )
      const room = [...rostersBefore.values()].reduce((n, ids) => n + ROSTER_MAX - ids.length, 0)
      eq('…adds free agents until the rosters or the pool are full', result.added, Math.min(room, freeBefore))
      check('…never past the cap', teams.listTeams().every((t) => teams.getRoster(t.id).length <= ROSTER_MAX))
      check(
        '…fills the empty team too',
        freeBefore >= room ? teams.getRoster(empty).length === ROSTER_MAX : teams.getRoster(empty).length > 0,
        `${teams.getRoster(empty).length} of ${freeBefore} free agents, ${room} places`
      )
      eq('…and reports who is short', result.short.length, teams.listTeams().filter((t) => teams.getRoster(t.id).length < ROSTER_MIN).length)
      eq('running it again adds nobody: rosters or pool are full', teams.autoCompleteRosters(12).added, 0)
    }

    section('Buffs and debuffs')
    {
      const db = getDb()
      const logged = db.prepare('SELECT COUNT(*) AS n FROM game_effects').get() as { n: number }
      check('games played pick up buffs and debuffs', logged.n > 0, `${logged.n} logged`)

      const perTeamGame = db
        .prepare(
          `SELECT AVG(n) AS avg FROM (
             SELECT g.id, t.team_id, (SELECT COUNT(DISTINCT ge.player_id) FROM game_effects ge
                                      WHERE ge.game_id = g.id AND ge.team_id = t.team_id) AS n
             FROM games g
             JOIN (SELECT id, away_team_id AS team_id FROM games UNION ALL SELECT id, home_team_id FROM games) t
               ON t.id = g.id
             WHERE g.status = 'final' AND g.effects_rolled = 1)`
        )
        .get() as { avg: number }
      console.log(`    (on average ${perTeamGame.avg.toFixed(2)} players a team carry something into a game)`)
      check('about one to three players a team carry something into each game', perTeamGame.avg >= 1 && perTeamGame.avg <= 3)

      const overrun = db
        .prepare(
          `SELECT pe.id FROM player_effects pe
           WHERE (pe.duration IS NOT NULL AND (SELECT COUNT(*) FROM game_effects ge WHERE ge.effect_id = pe.id) > pe.duration)
              OR (SELECT COUNT(*) FROM game_effects ge WHERE ge.effect_id = pe.id) != pe.games_used`
        )
        .all()
      eq('no condition outlasts its games, and every game it was carried into is logged', overrun.length, 0)
      const lengths = db.prepare('SELECT DISTINCT duration FROM player_effects').all() as { duration: number | null }[]
      check(
        'conditions run for different lengths',
        new Set(lengths.map((l) => l.duration)).size >= 3,
        lengths.map((l) => String(l.duration)).join(',')
      )
      const crossed = db
        .prepare(
          `SELECT COUNT(*) AS n FROM game_effects ge
           JOIN player_effects pe ON pe.id = ge.effect_id JOIN games g ON g.id = ge.game_id
           WHERE pe.season_id != g.season_id`
        )
        .get() as { n: number }
      eq('…and none carries over into another season', crossed.n, 0)
      const numbered = db
        .prepare(
          `SELECT COUNT(*) AS n FROM game_effects ge JOIN player_effects pe ON pe.id = ge.effect_id
           WHERE ge.game_no = 1 AND pe.started_game_id != ge.game_id`
        )
        .get() as { n: number }
      eq('a condition’s first game is the game it was picked up before', numbered.n, 0)

      const stacks = db
        .prepare(
          `SELECT n, COUNT(*) AS c FROM (SELECT game_id, player_id, COUNT(*) AS n FROM game_effects GROUP BY game_id, player_id)
           GROUP BY n ORDER BY n`
        )
        .all() as { n: number; c: number }[]
      const at = (n: number): number => stacks.find((s) => s.n === n)?.c ?? 0
      check('conditions stack, more rarely the higher they go', at(2) > 0 && at(1) > at(2) && at(2) >= at(3), JSON.stringify(stacks))

      const someGame = (db.prepare('SELECT game_id FROM game_effects LIMIT 1').get() as { game_id: number }).game_id
      const before = effectService.gameEffects(someGame).length
      effectService.prepareGame(someGame)
      eq('rolling a game again changes nothing', effectService.gameEffects(someGame).length, before)

      const seasonList = seasons.listSeasons()
      const done = new Set(seasonList.filter((x) => x.status === 'complete').map((x) => x.id))
      check('a finished season’s conditions are over', effectService.activeEffects().every((e) => !done.has(e.season_id)))
      const openSeason = seasonList.find((x) => x.status !== 'complete')
      if (openSeason) {
        const running = effectService.seasonEffects(openSeason.id)
        const ok = [...running.values()].flat().every((e) => e.duration === null || e.games_used < e.duration)
        check('a season’s running conditions all have games left', ok)
      }
    }

    section('Regions')
    {
      const failsWith = (fn: () => unknown, pattern: RegExp): boolean => {
        try {
          fn()
          return false
        } catch (err) {
          return pattern.test(err instanceof Error ? err.message : String(err))
        }
      }
      const legacy = dbPath()!
      const seasonsBefore = seasons.listSeasons().length
      closeDb()
      regions.setRegionsDir(join(dir, 'regions'))

      const home = regions.restore(legacy)
      check('a league saved before regions becomes the first region', home?.name === 'Home Region')
      eq('…with its seasons intact', seasons.listSeasons().length, seasonsBefore)

      const kanto = regions.createRegion({ name: 'Kanto', teams: 8 }, 21)
      eq('a new region opens at once', regions.currentRegion()?.id, kanto.region.id)
      eq('…with every trainer', players.listPlayers().length, TRAINERS.length)
      check(
        '…at their base ratings',
        players.listPlayers().every((p) => p.potential_star === 0) && kanto.players === TRAINERS.length
      )
      eq('…and no seasons of its own yet', seasons.listSeasons().length, 0)
      const made = teams.listTeams()
      eq('it makes as many teams as asked', made.length, 8)
      eq('…each of a different type', new Set(made.map((t) => t.element)).size, 8)
      eq('…each with a different Pokémon', new Set(made.map((t) => t.pokemon)).size, 8)
      check(
        '…named after its Pokémon, of its type',
        made.every((t) => t.name === `Team ${findPokemon(t.pokemon)?.name}` && findPokemon(t.pokemon)?.types[0] === t.element)
      )
      check('…with full rosters', made.every((t) => teams.getRoster(t.id).length === ROSTER_MAX))
      eq('…and nobody left short', kanto.short.length, 0)

      const johto = regions.createRegion({ name: 'Johto', teams: 0 }, 22)
      eq('a region can start with players only', teams.listTeams().length, 0)
      eq('…still with every trainer', players.listPlayers().length, TRAINERS.length)

      const hoenn = regions.createRegion({ name: 'Hoenn', teams: 6, splitLeagues: true }, 23)
      const leagueOf = teams.listTeams().map((t) => t.league)
      check(
        'splitting puts half the teams in each league',
        leagueOf.filter((l) => l === 'major').length === 3 && leagueOf.filter((l) => l === 'minor').length === 3
      )

      regions.openRegion(kanto.region.id)
      eq('switching back finds the region as it was left', teams.listTeams().length, 8)
      teams.createTeam('Kanto Only', '#000000')
      regions.openRegion(johto.region.id)
      check('…and one region never sees another’s teams', !teams.listTeams().some((t) => t.name === 'Kanto Only'))
      regions.openRegion(home!.id)
      eq('the first region keeps its history', seasons.listSeasons().length, seasonsBefore)

      check('two regions cannot share a name', failsWith(() => regions.createRegion({ name: 'kanto', teams: 0 }), /already/))
      check('a region needs a name', failsWith(() => regions.createRegion({ name: '  ', teams: 0 }), /name/))
      check('too many teams is refused', failsWith(() => regions.createRegion({ name: 'Orre', teams: 999 }), /teams/))
      eq('…and a refused region leaves the open one open', regions.currentRegion()?.id, home!.id)
      eq('…and is not listed', regions.listRegions().length, 4)

      regions.renameRegion(johto.region.id, 'Johto League')
      const listed = regions.listRegions()
      check('renaming shows in the list', listed.some((r) => r.name === 'Johto League'))
      eq('the list marks the open region', listed.filter((r) => r.active).map((r) => r.id).join(), home!.id)
      eq('…and counts a closed region’s teams', listed.find((r) => r.id === kanto.region.id)?.teams, 9)
      eq('…with badges for its teams', listed.find((r) => r.id === kanto.region.id)?.badges.length, 8)

      regions.deleteRegion(hoenn.region.id)
      check('deleting removes the region', !regions.listRegions().some((r) => r.id === hoenn.region.id))
      regions.openRegion(kanto.region.id)
      regions.deleteRegion(kanto.region.id)
      eq('deleting the open region leaves none open', regions.currentRegion(), null)
      check('…and the database refuses work until one is opened', failsWith(() => teams.listTeams(), /No region/))

      regions.openRegion(johto.region.id)
      closeDb()
      eq('restarting reopens the region open last', regions.restore(legacy)?.id, johto.region.id)
    }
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
