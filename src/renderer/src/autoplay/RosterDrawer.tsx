import { motion } from 'motion/react'
import type { LineupSlot, Player } from '@shared/types'
import { POSITIONS } from '@shared/types'
import Sprite, { PlayerMark } from '@/components/Sprite'
import TeamLogo, { type TeamBadge } from '@/components/TeamLogo'

/** One team's lineup and bench, sliding in from the side. Click anyone for their card. */
export default function RosterDrawer({
  team,
  lineup,
  roster,
  currentBatter,
  onPlayer,
  onClose
}: {
  team: TeamBadge
  lineup: LineupSlot[]
  roster: Player[] | undefined
  currentBatter: number | null
  onPlayer: (playerId: number) => void
  onClose: () => void
}): JSX.Element {
  const order = [...lineup].sort((a, b) => a.batting_order - b.batting_order)
  const playing = new Set(lineup.map((s) => s.player_id))
  const bench = (roster ?? []).filter((p) => !playing.has(p.id))
  const byId = new Map((roster ?? []).map((p) => [p.id, p]))

  return (
    <motion.div className="fixed inset-0 z-50 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.aside
        className="absolute right-0 top-0 flex h-full w-full max-w-sm flex-col border-l border-field-600 bg-field-900 shadow-2xl"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-3 border-b border-field-700 p-4">
          <TeamLogo team={team} size={44} animated />
          <h3 className="flex-1 truncate text-lg font-semibold">{team.name}</h3>
          <button type="button" onClick={onClose} className="text-xl text-chalk/50 hover:text-chalk" aria-label="Close">
            ×
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-3">
          <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-chalk/40">Lineup</h4>
          <ul className="space-y-0.5">
            {order.map((s) => {
              const p = byId.get(s.player_id)
              return (
                <li key={s.player_id}>
                  <button
                    type="button"
                    onClick={() => onPlayer(s.player_id)}
                    className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-field-800 ${
                      currentBatter === s.player_id ? 'bg-field-700/60 ring-1 ring-star/60' : ''
                    }`}
                  >
                    <span className="w-4 text-right font-score text-xs text-chalk/40">{s.batting_order}</span>
                    <Sprite sprite={s.player_sprite} name={s.player_name ?? '?'} size={42} />
                    <span className="flex-1 truncate">{s.player_name}</span>
                    {p && <PlayerMark player={p} />}
                    <span className="w-6 text-right text-[11px] font-semibold text-chalk/50">
                      {POSITIONS.find((x) => x.num === s.position)?.code}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {bench.length > 0 && (
            <>
              <h4 className="mb-1 mt-4 text-[10px] font-semibold uppercase tracking-wider text-chalk/40">Bench</h4>
              <ul className="space-y-0.5">
                {bench.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onPlayer(p.id)}
                      className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm text-chalk/70 hover:bg-field-800"
                    >
                      <span className="w-4" />
                      <Sprite sprite={p.sprite} name={p.name} size={42} />
                      <span className="flex-1 truncate">{p.name}</span>
                      <PlayerMark player={p} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </motion.aside>
    </motion.div>
  )
}
