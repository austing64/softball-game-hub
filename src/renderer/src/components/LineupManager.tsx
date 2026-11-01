import { useEffect, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'motion/react'
import type { HubPlayer, LineupInput, MyTeamHub } from '@shared/types'
import { POSITIONS } from '@shared/types'
import { fitRatio } from '@shared/engine/lineup'
import Sprite, { PlayerMark } from './Sprite'
import { EffectBadges } from './Effects'
import { Banner, Button, Card } from './ui'
import { useAction } from '../lib/useApi'

/**
 * The manager's lineup card: drag the batting order into shape, set each player's position, and
 * drag a bench player onto a slot to swap them in. Picking a position someone else holds swaps
 * the two, so the card is always a legal lineup. Saved, it is used for every game the team plays
 * this season, simulated or not.
 */

const POS = new Map<number, (typeof POSITIONS)[number]>(POSITIONS.map((p) => [p.num, p]))

/** Where each position stands on the little field diagram, in percent of its box. */
const SPOT: Record<number, [number, number]> = {
  1: [50, 62],
  2: [50, 90],
  3: [74, 58],
  4: [64, 42],
  5: [26, 58],
  6: [36, 42],
  7: [16, 22],
  8: [50, 12],
  9: [84, 22]
}

function fitTone(r: number): { bar: string; text: string; label: string } {
  if (r >= 0.68) return { bar: 'bg-promo', text: 'text-promo', label: 'Great fit' }
  if (r >= 0.52) return { bar: 'bg-star', text: 'text-star', label: 'OK fit' }
  return { bar: 'bg-releg', text: 'text-releg', label: 'Poor fit' }
}

const rate = (n: number): string => n.toFixed(3).replace(/^0/, '')

function seasonLine(p: HubPlayer, position: number): string {
  if (position === 1 && p.pitching && p.pitching.outs > 0) {
    return `${p.pitching.era.toFixed(2)} ERA · ${p.pitching.k} K`
  }
  if (p.batting && p.batting.pa > 0) {
    return `${rate(p.batting.avg)} · ${p.batting.hr} HR · ${p.batting.rbi} RBI`
  }
  return 'No at-bats yet'
}

const sameLineup = (a: LineupInput[], b: LineupInput[]): boolean =>
  a.length === b.length &&
  a.every((s, i) => s.player_id === b[i].player_id && s.position === b[i].position && s.batting_order === b[i].batting_order)

export default function LineupManager({
  hub,
  onSaved,
  onPlayer
}: {
  hub: MyTeamHub
  onSaved: () => void
  onPlayer: (playerId: number) => void
}): JSX.Element {
  const saved = hub.lineup ?? hub.autoLineup
  const [draft, setDraft] = useState<LineupInput[]>(saved)
  const [dragging, setDragging] = useState<number | null>(null)
  const { run, busy, error, clearError } = useAction()

  // A fresh hub (after a save, or a round played) resets the card to what's stored.
  useEffect(() => setDraft(hub.lineup ?? hub.autoLineup), [hub])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const byId = new Map(hub.roster.map((p) => [p.id, p]))
  const inLineup = new Set(draft.map((s) => s.player_id))
  const bench = hub.roster.filter((p) => !inLineup.has(p.id))
  const dirty = !sameLineup(draft, saved)

  const renumber = (slots: LineupInput[]): LineupInput[] => slots.map((s, i) => ({ ...s, batting_order: i + 1 }))

  const onDragStart = (e: DragStartEvent): void => setDragging(Number(String(e.active.id).replace('bench-', '')))

  const onDragEnd = (e: DragEndEvent): void => {
    setDragging(null)
    const { active, over } = e
    if (!over) return
    const activeId = String(active.id)
    const overId = Number(over.id)
    const overIdx = draft.findIndex((s) => s.player_id === overId)
    if (overIdx < 0) return

    if (activeId.startsWith('bench-')) {
      // A bench player dropped on a slot takes that slot: same order, same position.
      const benchId = Number(activeId.replace('bench-', ''))
      setDraft(draft.map((s, i) => (i === overIdx ? { ...s, player_id: benchId } : s)))
      return
    }
    const fromIdx = draft.findIndex((s) => s.player_id === Number(activeId))
    if (fromIdx >= 0 && fromIdx !== overIdx) setDraft(renumber(arrayMove(draft, fromIdx, overIdx)))
  }

  const setPosition = (index: number, position: number): void => {
    const holder = draft.findIndex((s) => s.position === position)
    const mine = draft[index].position
    setDraft(
      draft.map((s, i) =>
        i === index ? { ...s, position } : i === holder ? { ...s, position: mine } : s
      )
    )
  }

  const save = (): void =>
    void run(async () => {
      await window.api.myTeam.setLineup(hub.season.id, draft)
      onSaved()
    })

  const useAuto = (): void =>
    void run(async () => {
      await window.api.myTeam.resetLineup(hub.season.id)
      onSaved()
    })

  if (hub.roster.length < 9) {
    return <Banner message={`${hub.team.name} needs at least 9 players to field a lineup.`} />
  }

  const dragged = dragging === null ? undefined : byId.get(dragging)

  return (
    <div className="space-y-4">
      {error && <Banner message={error} onDismiss={clearError} />}

      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-chalk/50">
          {hub.lineup ? 'Your saved lineup plays every game.' : 'No lineup saved yet — games use the automatic one.'}
          {dirty && <span className="ml-2 font-semibold text-star">● Unsaved changes</span>}
        </p>
        <Button onClick={() => setDraft(hub.autoLineup)} disabled={busy}>
          Auto-fill best
        </Button>
        {dirty && (
          <Button onClick={() => setDraft(saved)} disabled={busy}>
            Revert
          </Button>
        )}
        {hub.lineup && (
          <Button onClick={useAuto} disabled={busy}>
            Use automatic
          </Button>
        )}
        <Button variant="primary" onClick={save} disabled={busy || (!dirty && !!hub.lineup)}>
          {busy ? 'Saving…' : 'Save lineup'}
        </Button>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="p-2">
            <div className="grid grid-cols-[1.5rem_1.75rem_minmax(0,1fr)_9rem_6.5rem] items-center gap-2 px-2 py-1 text-[10px] uppercase tracking-wider text-chalk/35">
              <span />
              <span>#</span>
              <span>Batting order</span>
              <span>Position</span>
              <span>Fit</span>
            </div>
            <SortableContext items={draft.map((s) => s.player_id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-1">
                {draft.map((slot, i) => {
                  const p = byId.get(slot.player_id)
                  if (!p) return null
                  return (
                    <SlotRow
                      key={slot.player_id}
                      slot={slot}
                      player={p}
                      onPosition={(pos) => setPosition(i, pos)}
                      onPlayer={() => onPlayer(p.id)}
                    />
                  )
                })}
              </div>
            </SortableContext>
          </Card>

          <div className="space-y-4">
            <AlignmentField draft={draft} byId={byId} />
            <Card className="p-3">
              <p className="mb-2 text-xs uppercase tracking-widest text-chalk/40">
                Bench <span className="normal-case tracking-normal text-chalk/30">— drag onto a slot to swap in</span>
              </p>
              {bench.length === 0 ? (
                <p className="text-sm text-chalk/30">Everyone is in the lineup.</p>
              ) : (
                <div className="space-y-1">
                  {bench.map((p) => (
                    <BenchCard key={p.id} player={p} onPlayer={() => onPlayer(p.id)} />
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>

        <DragOverlay>
          {dragged && (
            <div className="flex items-center gap-2 rounded-lg border border-star/60 bg-field-800 px-3 py-2 shadow-2xl">
              <Sprite sprite={dragged.sprite} name={dragged.name} size={28} />
              <span className="text-sm font-medium">{dragged.name}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  )
}

function SlotRow({
  slot,
  player,
  onPosition,
  onPlayer
}: {
  slot: LineupInput
  player: HubPlayer
  onPosition: (position: number) => void
  onPlayer: () => void
}): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: slot.player_id
  })
  const fit = fitRatio(player, slot.position)
  const tone = fitTone(fit)

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`grid grid-cols-[1.5rem_1.75rem_minmax(0,1fr)_9rem_6.5rem] items-center gap-2 rounded-lg border px-2 py-1.5 ${
        isDragging
          ? 'z-10 border-star/60 bg-field-700 opacity-60'
          : isOver
            ? 'border-star/60 bg-star/10'
            : 'border-transparent bg-field-800/40 hover:bg-field-800/80'
      }`}
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none text-chalk/30 hover:text-chalk/70 active:cursor-grabbing"
        title="Drag to reorder"
      >
        ⠿
      </button>
      <span className="font-score text-sm font-bold text-star">{slot.batting_order}</span>
      <button onClick={onPlayer} className="flex min-w-0 items-center gap-2 text-left">
        <Sprite sprite={player.sprite} name={player.name} size={30} />
        <span className="min-w-0">
          <span className="flex items-center gap-1 truncate text-sm font-medium">
            <PlayerMark player={player} />
            <span className="truncate">{player.name}</span>
            <EffectBadges effects={player.effects} />
          </span>
          <span className="block truncate font-score text-[11px] text-chalk/40">{seasonLine(player, slot.position)}</span>
        </span>
      </button>
      <select
        value={slot.position}
        onChange={(e) => onPosition(Number(e.target.value))}
        className="rounded border border-field-700 bg-field-950 px-2 py-1 text-sm outline-none focus:border-field-600"
      >
        {POSITIONS.map((p) => (
          <option key={p.num} value={p.num}>
            {p.code} · {p.label}
          </option>
        ))}
      </select>
      <div title={`${tone.label} at ${POS.get(slot.position)?.label}`}>
        <div className="h-1.5 overflow-hidden rounded-full bg-field-950">
          <motion.div
            className={`h-full rounded-full ${tone.bar}`}
            initial={false}
            animate={{ width: `${Math.round(Math.min(1, fit) * 100)}%` }}
          />
        </div>
        <span className={`text-[10px] ${tone.text}`}>{tone.label}</span>
      </div>
    </div>
  )
}

function BenchCard({ player, onPlayer }: { player: HubPlayer; onPlayer: () => void }): JSX.Element {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `bench-${player.id}` })
  return (
    <div
      ref={setNodeRef}
      className={`flex items-center gap-2 rounded-lg border border-field-800 bg-field-900 px-2 py-1.5 ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none text-chalk/30 hover:text-chalk/70 active:cursor-grabbing"
        title="Drag onto a lineup slot"
      >
        ⠿
      </button>
      <button onClick={onPlayer} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Sprite sprite={player.sprite} name={player.name} size={26} />
        <span className="truncate text-sm">
          <PlayerMark player={player} />
          {player.name}
        </span>
        <EffectBadges effects={player.effects} />
      </button>
    </div>
  )
}

/** The defence as it lines up: each fielder's portrait at their spot on a little diamond. */
function AlignmentField({ draft, byId }: { draft: LineupInput[]; byId: Map<number, HubPlayer> }): JSX.Element {
  return (
    <Card className="overflow-hidden p-0">
      <div
        className="relative aspect-[4/3] w-full"
        style={{
          background:
            'radial-gradient(60% 55% at 50% 100%, #b4653a55 0%, transparent 70%), radial-gradient(120% 100% at 50% 100%, #2c5040 0%, #16261f 60%, #0f1a15 100%)'
        }}
      >
        {/* The infield diamond. */}
        <div className="absolute left-1/2 top-[66%] h-[38%] w-[38%] -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-sm border-2 border-chalk/25 bg-clay/20" />
        {draft.map((s) => {
          const p = byId.get(s.player_id)
          const [x, y] = SPOT[s.position] ?? [50, 50]
          if (!p) return null
          return (
            <motion.div
              key={s.player_id}
              layout
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${x}%`, top: `${y}%` }}
              transition={{ type: 'spring', stiffness: 300, damping: 28 }}
            >
              <Sprite sprite={p.sprite} name={p.name} size={30} />
              <span className="mt-0.5 rounded bg-field-950/80 px-1 text-[9px] font-semibold text-chalk/80">
                {POS.get(s.position)?.code} {p.name.split(' ')[0]}
              </span>
            </motion.div>
          )
        })}
      </div>
    </Card>
  )
}
