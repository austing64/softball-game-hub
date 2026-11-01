import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import type { BoxScore, PlayerStatLines } from '@shared/types'
import { ATTRIBUTES } from '@shared/engine/ratings'
import { useApi } from '@/lib/useApi'
import Sprite, { PlayerBadge } from './Sprite'
import TeamLogo, { type TeamBadge } from './TeamLogo'

function fmtAvg(h: number, ab: number): string {
  if (!ab) return '—'
  return (h / ab).toFixed(3).replace(/^0/, '')
}

function Stat({ label, value }: { label: string; value: string | number }): JSX.Element {
  return (
    <div className="flex flex-col items-center px-1.5">
      <span className="font-score text-sm font-semibold tabular-nums text-chalk">{value}</span>
      <span className="text-[9px] uppercase tracking-wider text-chalk/40">{label}</span>
    </div>
  )
}

function Row({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <div className="flex items-center gap-2 border-t border-field-700 py-1.5">
      <span className="w-16 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-chalk/50">{title}</span>
      <div className="flex flex-wrap">{children}</div>
    </div>
  )
}

function LinesBlock({ label, lines }: { label: string; lines: PlayerStatLines | undefined }): JSX.Element {
  const b = lines?.batting
  const p = lines?.pitching
  const f = lines?.fielding
  return (
    <div className="mt-3">
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-star">{label}</h4>
      {!lines ? (
        <p className="text-xs text-chalk/40">Loading…</p>
      ) : !b && !p && !f ? (
        <p className="text-xs text-chalk/40">No finished games yet.</p>
      ) : (
        <>
          {b && (
            <Row title="Batting">
              <Stat label="G" value={b.g} />
              <Stat label="AVG" value={fmtAvg(b.h, b.ab)} />
              <Stat label="AB" value={b.ab} />
              <Stat label="H" value={b.h} />
              <Stat label="2B" value={b.doubles} />
              <Stat label="3B" value={b.triples} />
              <Stat label="HR" value={b.hr} />
              <Stat label="R" value={b.r} />
              <Stat label="RBI" value={b.rbi} />
              <Stat label="BB" value={b.bb} />
            </Row>
          )}
          {p && p.outs > 0 && (
            <Row title="Pitching">
              <Stat label="G" value={p.g} />
              <Stat label="IP" value={p.ip.toFixed(1)} />
              <Stat label="ERA" value={p.era.toFixed(2)} />
              <Stat label="WHIP" value={p.whip.toFixed(2)} />
              <Stat label="K" value={p.k} />
              <Stat label="BB" value={p.bb} />
              <Stat label="HR" value={p.hr} />
            </Row>
          )}
          {f && (
            <Row title="Fielding">
              <Stat label="PO" value={f.po} />
              <Stat label="A" value={f.a} />
              <Stat label="E" value={f.e} />
              <Stat label="FPCT" value={f.fpct ? f.fpct.toFixed(3).replace(/^0/, '') : '—'} />
            </Row>
          )}
        </>
      )}
    </div>
  )
}

/**
 * A player's card: portrait, ratings, and stat lines for this game, the season and their
 * career. Opened by clicking anyone on the autoplay field or in its rosters.
 */
export default function PlayerStatsModal({
  playerId,
  seasonId,
  box,
  team,
  onClose
}: {
  playerId: number
  seasonId: number | null
  /** The live box score of the game being watched, for the "This game" line. */
  box?: BoxScore
  team?: TeamBadge
  onClose: () => void
}): JSX.Element {
  const player = useApi(() => window.api.players.get(playerId), [playerId])
  const season = useApi(
    () => (seasonId === null ? Promise.resolve(undefined) : window.api.stats.player(playerId, seasonId)),
    [playerId, seasonId]
  )
  const career = useApi(() => window.api.stats.player(playerId, null), [playerId])
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const p = player.data
  const bat = box && [...box.batting.away, ...box.batting.home].find((l) => l.player_id === playerId)
  const pitch = box && [...box.pitching.away, ...box.pitching.home].find((l) => l.player_id === playerId)

  return (
    <motion.div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-field-600 bg-field-900 p-4 shadow-2xl"
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <Sprite sprite={p?.sprite} name={p?.name ?? '…'} size={96} className="rounded-lg bg-field-800" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-lg font-semibold">{p?.name ?? 'Loading…'}</h3>
              {p && <PlayerBadge player={p} />}
            </div>
            {team && (
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-chalk/60">
                <TeamLogo team={team} size={18} />
                {team.name}
              </div>
            )}
            {p && (
              <div className="mt-2 grid grid-cols-4 gap-x-3 gap-y-1">
                {ATTRIBUTES.map((a) => (
                  <div key={a.key} className="flex items-center justify-between gap-1 text-[11px]" title={a.short}>
                    <span className="text-chalk/50">{a.label}</span>
                    <span className="font-score font-semibold tabular-nums">{p[a.key]}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} className="text-xl leading-none text-chalk/50 hover:text-chalk" aria-label="Close">
            ×
          </button>
        </div>

        {box && (
          <div className="mt-3">
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-star">This game</h4>
            {!bat && !pitch ? (
              <p className="text-xs text-chalk/40">Not in this game's lineup.</p>
            ) : (
              <>
                {bat && (
                  <Row title="Batting">
                    <Stat label="AB" value={bat.ab} />
                    <Stat label="R" value={bat.r} />
                    <Stat label="H" value={bat.h} />
                    <Stat label="RBI" value={bat.rbi} />
                    <Stat label="BB" value={bat.bb} />
                    <Stat label="K" value={bat.k} />
                  </Row>
                )}
                {pitch && pitch.outs > 0 && (
                  <Row title="Pitching">
                    <Stat label="IP" value={`${Math.floor(pitch.outs / 3)}.${pitch.outs % 3}`} />
                    <Stat label="H" value={pitch.h} />
                    <Stat label="R" value={pitch.r} />
                    <Stat label="BB" value={pitch.bb} />
                    <Stat label="K" value={pitch.k} />
                    <Stat label="HR" value={pitch.hr} />
                  </Row>
                )}
              </>
            )}
          </div>
        )}
        {seasonId !== null && <LinesBlock label="Season" lines={season.data} />}
        <LinesBlock label="Career" lines={career.data} />
        <button
          type="button"
          onClick={() => {
            onClose()
            navigate(`/players/${playerId}`)
          }}
          className="mt-4 w-full rounded border border-field-700 py-2 text-sm text-chalk/70 hover:bg-field-800 hover:text-chalk"
        >
          Full story: awards, seasons, every game →
        </button>
      </motion.div>
    </motion.div>
  )
}
