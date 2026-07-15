import type {
  DraftTeam,
  OffseasonPhase,
  OffseasonState,
  Placement,
  Player,
  Ratings,
  RosterMove
} from '../../shared/types'
import { MAX_RELEASES, ROSTER_MAX, ROSTER_MIN } from '../../shared/types'
import { getDb, tx } from '../db'
import { bracket, getSeason, seasonTeamIds, standings } from './seasons'

/**
 * The offseason. Teams cut up to two players into a recruit pool, then draft back out of it
 * in reverse order of how they finished — worst first, champion last.
 *
 * Rosters live in a 9–10 band, and that is what keeps the draft honest: every player a team
 * releases lands in the pool, so the pool always holds at least as many players as the teams
 * collectively need to climb back to nine. The draft can never deadlock for want of bodies.
 */

// ---------------------------------------------------------------------------
// Where everyone finished
// ---------------------------------------------------------------------------

/**
 * The final table, best to worst. Winning the title is what counts, not the regular season:
 * the champion places first even if they were the second seed. Teams knocked out in the
 * semifinals are separated by their regular-season finish, as are teams that missed out.
 */
export function finalPlacement(seasonId: number): Placement[] {
  const table = standings(seasonId)
  const seedOf = (teamId: number): number => table.findIndex((t) => t.team_id === teamId)

  const series = bracket(seasonId)
  const sf1 = series.find((s) => s.series_id === 'SF1')?.state
  const sf2 = series.find((s) => s.series_id === 'SF2')?.state
  const final = series.find((s) => s.series_id === 'FINAL')?.state

  const ordered: { team_id: number; label: string }[] = []
  const placed = new Set<number>()

  const add = (teamId: number | null | undefined, label: string): void => {
    if (teamId == null || placed.has(teamId)) return
    ordered.push({ team_id: teamId, label })
    placed.add(teamId)
  }

  if (final?.decided) {
    add(final.winner, 'Champion')
    add(final.loser, 'Runner-up')
  }

  // Both semifinal losers finished third; the better regular-season seed is listed first.
  const semiLosers = [sf1?.loser, sf2?.loser]
    .filter((id): id is number => id != null && !placed.has(id))
    .sort((a, b) => seedOf(a) - seedOf(b))
  for (const id of semiLosers) add(id, 'Lost semifinal')

  // Everyone who missed the playoffs, in regular-season order.
  for (const row of table) add(row.team_id, 'Missed playoffs')

  return ordered.map((entry, i) => {
    const row = table.find((t) => t.team_id === entry.team_id)
    return {
      team_id: entry.team_id,
      team_name: row?.team_name ?? `#${entry.team_id}`,
      color: row?.color ?? '#888888',
      place: i + 1,
      label: entry.label
    }
  })
}

/** Worst finisher picks first, champion picks last. */
export function draftOrder(seasonId: number): Placement[] {
  return [...finalPlacement(seasonId)].reverse()
}

// ---------------------------------------------------------------------------
// Reading the current state
// ---------------------------------------------------------------------------

function phaseOf(seasonId: number): OffseasonPhase | null {
  const row = getDb()
    .prepare('SELECT phase FROM offseasons WHERE season_id = ?')
    .get(seasonId) as { phase: OffseasonPhase } | undefined
  return row?.phase ?? null
}

function requirePhase(seasonId: number, expected: OffseasonPhase): void {
  const phase = phaseOf(seasonId)
  if (phase === null) throw new Error('The offseason has not started for this season.')
  if (phase !== expected) throw new Error(`The offseason is in the ${phase} phase, not ${expected}.`)
}

/** Everyone not currently on any team. */
export function recruitPool(): Player[] {
  return getDb()
    .prepare(
      `SELECT p.* FROM players p
       WHERE NOT EXISTS (SELECT 1 FROM team_players tp WHERE tp.player_id = p.id)
       ORDER BY p.name`
    )
    .all() as Player[]
}

export function listMoves(seasonId: number): RosterMove[] {
  return getDb()
    .prepare(
      `SELECT m.*,
              p.name  AS player_name,
              f.name  AS from_team_name,
              t.name  AS to_team_name
       FROM roster_moves m
       JOIN players p     ON p.id = m.player_id
       LEFT JOIN teams f  ON f.id = m.from_team_id
       LEFT JOIN teams t  ON t.id = m.to_team_id
       WHERE m.season_id = ?
       ORDER BY m.id`
    )
    .all(seasonId) as RosterMove[]
}

function rosterSizes(): Map<number, number> {
  const rows = getDb()
    .prepare('SELECT team_id, COUNT(*) AS n FROM team_players GROUP BY team_id')
    .all() as { team_id: number; n: number }[]
  return new Map(rows.map((r) => [r.team_id, r.n]))
}

/**
 * You cannot re-sign a player you just cut. A release is meant to put someone into circulation
 * for the *other* clubs, so taking your own castoff straight back would make the whole phase a
 * no-op — which is exactly what it was, before this rule existed.
 *
 * The one exception, and the reason this isn't a flat ban: if the pool holds nothing but your
 * own castoffs and you are still short of nine, you may take one back. Without that hatch a
 * lone team cutting two players — with nobody else releasing anyone — could never field a
 * lineup again, and the draft would deadlock.
 */
function ownCastoffs(seasonId: number, teamId: number): Set<number> {
  const rows = getDb()
    .prepare(
      `SELECT player_id FROM roster_moves
       WHERE season_id = ? AND from_team_id = ? AND kind = 'release'`
    )
    .all(seasonId, teamId) as { player_id: number }[]
  return new Set(rows.map((r) => r.player_id))
}

/** The players this team is actually allowed to take right now. */
function takeable(seasonId: number, teamId: number, pool: Player[], size: number): Player[] {
  const mine = ownCastoffs(seasonId, teamId)
  const others = pool.filter((p) => !mine.has(p.id))
  if (others.length > 0) return others

  // Nothing but our own castoffs left. Only a team that still can't field a lineup may reclaim.
  return size < ROSTER_MIN ? pool : []
}

/**
 * Whose turn it is.
 *
 * The draft runs in two stages. First every team is brought back up to nine — that stage is
 * mandatory, and taking it first is what guarantees a team that cut two players can't be left
 * short because a full team hoovered up the pool. Only then may teams that are still at nine
 * take a tenth. Within a stage, teams pick in draft order, one per round.
 *
 * A team with nothing it is allowed to take is simply skipped.
 */
function onTheClock(
  seasonId: number,
  order: Placement[],
  sizes: Map<number, number>,
  picks: Map<number, number>,
  pool: Player[]
): number | null {
  if (pool.length === 0) return null

  const sizeOf = (teamId: number): number => sizes.get(teamId) ?? 0
  const canPick = (teamId: number): boolean =>
    takeable(seasonId, teamId, pool, sizeOf(teamId)).length > 0

  const bestOf = (candidates: Placement[], rank: (teamId: number) => number): number | null => {
    let best: Placement | null = null
    let bestKey = [Infinity, Infinity]
    for (let i = 0; i < candidates.length; i++) {
      const key = [rank(candidates[i].team_id), i]
      if (key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
        best = candidates[i]
        bestKey = key
      }
    }
    return best?.team_id ?? null
  }

  // Stage one: anybody still short of a full lineup.
  const short = order.filter((p) => sizeOf(p.team_id) < ROSTER_MIN && canPick(p.team_id))
  if (short.length > 0) return bestOf(short, (id) => picks.get(id) ?? 0)

  // Stage two: one extra body each, for anyone with room and somebody they're allowed to take.
  const room = order.filter((p) => sizeOf(p.team_id) < ROSTER_MAX && canPick(p.team_id))
  return bestOf(room, () => 0)
}

export function offseasonState(seasonId: number): OffseasonState | null {
  const phase = phaseOf(seasonId)
  if (phase === null) return null

  const season = getSeason(seasonId)
  const order = draftOrder(seasonId)
  const sizes = rosterSizes()
  const pool = recruitPool()
  const moves = listMoves(seasonId)

  const picks = new Map<number, number>()
  for (const m of moves) {
    if (m.kind === 'draft' && m.to_team_id !== null) {
      picks.set(m.to_team_id, (picks.get(m.to_team_id) ?? 0) + 1)
    }
  }

  const byId = new Map(
    (getDb().prepare('SELECT * FROM players').all() as Player[]).map((p) => [p.id, p])
  )

  const teams: DraftTeam[] = order.map((p) => {
    const size = sizes.get(p.team_id) ?? 0
    return {
      team_id: p.team_id,
      team_name: p.team_name,
      color: p.color,
      place: p.place,
      size,
      released: moves
        .filter((m) => m.kind === 'release' && m.from_team_id === p.team_id)
        .map((m) => byId.get(m.player_id))
        .filter((x): x is Player => x !== undefined),
      drafted: moves
        .filter((m) => m.kind === 'draft' && m.to_team_id === p.team_id)
        .map((m) => byId.get(m.player_id))
        .filter((x): x is Player => x !== undefined),
      mustDraft: size < ROSTER_MIN,
      canDraft: size < ROSTER_MAX
    }
  })

  const clock = phase === 'draft' ? onTheClock(seasonId, order, sizes, picks, pool) : null

  // What the team on the clock is barred from taking — their own castoffs, unless the escape
  // hatch has opened because there is nobody else left.
  let blockedForClock: number[] = []
  if (clock !== null) {
    const allowed = new Set(
      takeable(seasonId, clock, pool, sizes.get(clock) ?? 0).map((p) => p.id)
    )
    blockedForClock = pool.filter((p) => !allowed.has(p.id)).map((p) => p.id)
  }

  return {
    season_id: seasonId,
    season_name: season?.name ?? '',
    phase,
    pool,
    teams,
    onTheClock: clock,
    blockedForClock,
    nextPick: moves.filter((m) => m.kind === 'draft').length + 1,
    moves
  }
}

// ---------------------------------------------------------------------------
// Driving it
// ---------------------------------------------------------------------------

export function startOffseason(seasonId: number): OffseasonState {
  const season = getSeason(seasonId)
  if (!season) throw new Error(`No such season: ${seasonId}`)
  if (season.status !== 'complete') {
    throw new Error('The season has to be finished — play out the playoffs first.')
  }
  if (phaseOf(seasonId) !== null) throw new Error('This offseason has already started.')

  getDb().prepare("INSERT INTO offseasons (season_id, phase) VALUES (?, 'release')").run(seasonId)
  return offseasonState(seasonId)!
}

export function releasePlayer(seasonId: number, teamId: number, playerId: number): OffseasonState {
  return tx(() => {
    requirePhase(seasonId, 'release')
    const db = getDb()

    const onTeam = db
      .prepare('SELECT 1 FROM team_players WHERE team_id = ? AND player_id = ?')
      .get(teamId, playerId)
    if (!onTeam) throw new Error('That player is not on this team.')

    const already = listMoves(seasonId).filter(
      (m) => m.kind === 'release' && m.from_team_id === teamId
    ).length
    if (already >= MAX_RELEASES) {
      throw new Error(`A team can release at most ${MAX_RELEASES} players in an offseason.`)
    }

    db.prepare('DELETE FROM team_players WHERE team_id = ? AND player_id = ?').run(teamId, playerId)
    db.prepare(
      `INSERT INTO roster_moves (season_id, player_id, kind, from_team_id, to_team_id)
       VALUES (?, ?, 'release', ?, NULL)`
    ).run(seasonId, playerId, teamId)

    return offseasonState(seasonId)!
  })
}

/** Take back a release, while the release phase is still open. */
export function undoRelease(seasonId: number, playerId: number): OffseasonState {
  return tx(() => {
    requirePhase(seasonId, 'release')
    const db = getDb()

    const move = db
      .prepare(
        `SELECT id, from_team_id FROM roster_moves
         WHERE season_id = ? AND player_id = ? AND kind = 'release'`
      )
      .get(seasonId, playerId) as { id: number; from_team_id: number } | undefined
    if (!move) throw new Error('That player was not released this offseason.')

    db.prepare('INSERT INTO team_players (team_id, player_id) VALUES (?, ?)').run(
      move.from_team_id,
      playerId
    )
    db.prepare('DELETE FROM roster_moves WHERE id = ?').run(move.id)

    return offseasonState(seasonId)!
  })
}

export function startDraft(seasonId: number): OffseasonState {
  return tx(() => {
    requirePhase(seasonId, 'release')

    const sizes = rosterSizes()
    const need = seasonTeamIds(seasonId).reduce(
      (sum, teamId) => sum + Math.max(0, ROSTER_MIN - (sizes.get(teamId) ?? 0)),
      0
    )
    const pool = recruitPool().length
    if (need > pool) {
      throw new Error(
        `The pool has ${pool} players but teams need ${need} to field lineups. Add more players first.`
      )
    }

    getDb().prepare("UPDATE offseasons SET phase = 'draft' WHERE season_id = ?").run(seasonId)
    return offseasonState(seasonId)!
  })
}

export function draftPlayer(seasonId: number, teamId: number, playerId: number): OffseasonState {
  return tx(() => {
    requirePhase(seasonId, 'draft')
    const db = getDb()

    const state = offseasonState(seasonId)!
    if (state.onTheClock !== teamId) {
      const who = state.teams.find((t) => t.team_id === state.onTheClock)?.team_name ?? 'nobody'
      throw new Error(`It is ${who}'s pick, not this team's.`)
    }
    if (!state.pool.some((p) => p.id === playerId)) {
      throw new Error('That player is not in the recruit pool.')
    }
    if (state.blockedForClock.includes(playerId)) {
      throw new Error(
        'You released this player — you cannot sign them straight back while other recruits are available.'
      )
    }

    // Where they came from, so the log can read "Dust Devils -> River Rats". Null for a
    // player who was already a free agent before this offseason.
    const released = db
      .prepare(
        `SELECT from_team_id FROM roster_moves
         WHERE season_id = ? AND player_id = ? AND kind = 'release'`
      )
      .get(seasonId, playerId) as { from_team_id: number | null } | undefined

    db.prepare('INSERT INTO team_players (team_id, player_id) VALUES (?, ?)').run(teamId, playerId)
    db.prepare(
      `INSERT INTO roster_moves (season_id, player_id, kind, from_team_id, to_team_id, pick_no)
       VALUES (?, ?, 'draft', ?, ?, ?)`
    ).run(seasonId, playerId, released?.from_team_id ?? null, teamId, state.nextPick)

    const next = offseasonState(seasonId)!
    if (next.onTheClock === null) {
      db.prepare("UPDATE offseasons SET phase = 'done' WHERE season_id = ?").run(seasonId)
      return offseasonState(seasonId)!
    }
    return next
  })
}

/** Rough overall quality, for the auto-pick. */
function overall(p: Ratings): number {
  return (
    p.contact * 2 + p.power * 1.5 + p.eye * 1.5 + p.speed + p.fielding * 1.5 + p.arm + p.control + p.velocity
  )
}

/** Take the best player the team on the clock is allowed to take. */
export function autoPick(seasonId: number): OffseasonState {
  const state = offseasonState(seasonId)
  if (!state || state.onTheClock === null) throw new Error('Nobody is on the clock.')

  const blocked = new Set(state.blockedForClock)
  const best = state.pool
    .filter((p) => !blocked.has(p.id))
    .sort((a, b) => overall(b) - overall(a))[0]
  if (!best) throw new Error('There is nobody this team is allowed to draft.')

  return draftPlayer(seasonId, state.onTheClock, best.id)
}

/** Run the rest of the draft on autopilot. */
export function autoDraft(seasonId: number): OffseasonState {
  let state = offseasonState(seasonId)
  if (!state) throw new Error('The offseason has not started.')

  // The pool only shrinks and every pick fills a roster spot, so this always terminates;
  // the cap is here so a bug in the clock can't spin forever.
  for (let guard = 0; guard < 500 && state.onTheClock !== null; guard++) {
    state = autoPick(seasonId)
  }
  return state
}

/** Every move a player has ever been part of — their transaction history. */
export function playerMoves(playerId: number): RosterMove[] {
  return getDb()
    .prepare(
      `SELECT m.*,
              p.name AS player_name,
              f.name AS from_team_name,
              t.name AS to_team_name
       FROM roster_moves m
       JOIN players p     ON p.id = m.player_id
       LEFT JOIN teams f  ON f.id = m.from_team_id
       LEFT JOIN teams t  ON t.id = m.to_team_id
       WHERE m.player_id = ?
       ORDER BY m.id DESC`
    )
    .all(playerId) as RosterMove[]
}
