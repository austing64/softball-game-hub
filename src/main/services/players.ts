import type { NewPlayer, Player } from '../../shared/types'
import { clampRating } from '../../shared/engine/ratings'
import { generatePlayers, type GenerateOptions } from '../../shared/engine/generate'
import { trainerPlayers } from '../../shared/engine/trainers'
import { randomSeed, seeded } from '../../shared/engine/rng'
import { getDb, tx } from '../db'

const RATING_COLS = ['contact', 'power', 'eye', 'speed', 'fielding', 'arm', 'control', 'velocity'] as const

function sanitize(p: NewPlayer): NewPlayer {
  const out = { ...p, name: p.name.trim(), sprite: p.sprite ?? null }
  for (const c of RATING_COLS) out[c] = clampRating(p[c])
  return out
}

/**
 * Fill out the league in one go. The generator itself is pure (engine/generate.ts); all this
 * adds is the names already in use, so nobody gets a duplicate, and the insert.
 */
export function generate(opts: Omit<GenerateOptions, 'taken'>, seed = randomSeed()): Player[] {
  const taken = listPlayers().map((p) => p.name)
  const drafts = generatePlayers(seeded(seed), { ...opts, taken })

  return tx(() => drafts.map((draft) => createPlayer(draft)))
}

/**
 * Add every stock trainer (engine/trainers.ts) who isn't in the league yet. Trainers are matched
 * by sprite, so running this twice adds nobody twice — and because their ratings are seeded from
 * the sprite, a trainer who was deleted comes back exactly as they first arrived.
 */
export function seedTrainers(): { added: number; total: number } {
  const have = new Set(
    (
      getDb().prepare('SELECT sprite FROM players WHERE sprite IS NOT NULL').all() as { sprite: string }[]
    ).map((r) => r.sprite)
  )
  const trainers = trainerPlayers()
  const missing = trainers.filter((t) => !have.has(t.sprite!))
  tx(() => missing.forEach((t) => createPlayer(t)))
  return { added: missing.length, total: trainers.length }
}

export function listPlayers(): Player[] {
  return getDb().prepare('SELECT * FROM players ORDER BY name').all() as Player[]
}

export function getPlayer(id: number): Player | undefined {
  return getDb().prepare('SELECT * FROM players WHERE id = ?').get(id) as Player | undefined
}

export function createPlayer(input: NewPlayer): Player {
  const p = sanitize(input)
  const info = getDb()
    .prepare(
      `INSERT INTO players (name, gender, sprite, contact, power, eye, speed, fielding, arm, control, velocity)
       VALUES (@name, @gender, @sprite, @contact, @power, @eye, @speed, @fielding, @arm, @control, @velocity)`
    )
    .run(p)
  return getPlayer(Number(info.lastInsertRowid))!
}

export function updatePlayer(id: number, input: NewPlayer): Player {
  const p = sanitize(input)
  getDb()
    .prepare(
      // A form that doesn't carry a sprite leaves the portrait as it was.
      `UPDATE players SET name=@name, gender=@gender, sprite=COALESCE(@sprite, sprite),
       contact=@contact, power=@power, eye=@eye,
       speed=@speed, fielding=@fielding, arm=@arm, control=@control, velocity=@velocity
       WHERE id=@id`
    )
    .run({ ...p, id })
  return getPlayer(id)!
}

/**
 * Deleting a player who has already played would orphan the at-bats his stats are
 * derived from, so the foreign keys refuse it. Surface that as something readable.
 */
export function deletePlayer(id: number): void {
  const played = getDb().prepare('SELECT COUNT(*) AS n FROM at_bats WHERE batter_id = ?').get(id) as { n: number }
  if (played.n > 0) {
    throw new Error(
      'This player has game records and cannot be deleted — their at-bats are what their stats are built from.'
    )
  }
  getDb().prepare('DELETE FROM players WHERE id = ?').run(id)
}
