import { useMemo, useState } from 'react'
import type { TeamElement } from '@shared/types'
import { ELEMENTS, ELEMENT_INFO, POKEMON, findPokemon, pokemonImageUrl } from '@shared/engine/pokemon'
import TeamLogo from './TeamLogo'
import { Button, Input, Select } from './ui'

export interface TeamIdentityValue {
  name: string
  element: TeamElement
  pokemon: string | null
}

function ElementChip({
  element,
  active,
  onClick
}: {
  element: TeamElement
  active: boolean
  onClick: () => void
}): JSX.Element {
  const info = ELEMENT_INFO[element]
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide transition ${
        active ? 'text-field-950 shadow' : 'text-chalk/70 opacity-70 hover:opacity-100'
      }`}
      style={{
        backgroundColor: active ? info.color : `${info.color}33`,
        border: `1px solid ${info.color}`
      }}
    >
      {info.label}
    </button>
  )
}

/**
 * Pick a team's name, Pokémon and element. Choosing a Pokémon sets the element to its primary
 * type; a dual type can be switched to its second, and any of the eighteen can be chosen.
 */
export default function TeamIdentityForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel
}: {
  initial?: TeamIdentityValue
  submitLabel: string
  busy?: boolean
  onSubmit: (value: TeamIdentityValue) => void
  onCancel?: () => void
}): JSX.Element {
  const [name, setName] = useState(initial?.name ?? '')
  const [pokemon, setPokemon] = useState<string | null>(initial?.pokemon ?? null)
  const [element, setElement] = useState<TeamElement>(initial?.element ?? 'normal')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TeamElement | null>(null)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return POKEMON.filter(
      (p) => (!filter || p.types.includes(filter)) && (!q || p.name.toLowerCase().includes(q) || p.id.includes(q))
    )
  }, [query, filter])

  const chosen = findPokemon(pokemon)

  const choose = (id: string): void => {
    setPokemon(id)
    const entry = findPokemon(id)
    // Name the team after its Pokémon, unless the manager has typed a name of their own.
    if (entry && (!name.trim() || (chosen && name.trim() === `Team ${chosen.name}`))) setName(`Team ${entry.name}`)
    if (entry) setElement(filter && entry.types.includes(filter) ? filter : entry.types[0])
  }

  const submit = (): void => {
    if (!name.trim()) return
    onSubmit({ name: name.trim(), element, pokemon })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <TeamLogo team={{ name: name || '?', element, pokemon }} size={72} />
        <div className="flex min-w-[220px] flex-1 flex-col gap-2">
          <Input value={name} onChange={setName} placeholder="Team name" />
          <div className="flex flex-wrap items-center gap-2 text-xs text-chalk/50">
            <span>Element</span>
            {chosen?.types.map((t) => (
              <ElementChip key={t} element={t} active={element === t} onClick={() => setElement(t)} />
            ))}
            <Select
              value={element}
              onChange={(v) => setElement(v as TeamElement)}
              options={ELEMENTS.map((e) => ({ value: e, label: ELEMENT_INFO[e].label }))}
              className="py-0.5 text-xs"
            />
            {chosen && <span className="text-chalk/40">· {chosen.name}</span>}
          </div>
        </div>
      </div>

      <div className="rounded border border-field-700 bg-field-950/50 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Input value={query} onChange={setQuery} placeholder="Search Pokémon" className="w-48 py-1 text-xs" />
          <button
            type="button"
            onClick={() => setFilter(null)}
            className={`rounded-full border border-chalk/30 px-2 py-0.5 text-[11px] uppercase tracking-wide ${
              filter === null ? 'bg-chalk text-field-950' : 'text-chalk/60'
            }`}
          >
            All
          </button>
          {ELEMENTS.map((e) => (
            <ElementChip key={e} element={e} active={filter === e} onClick={() => setFilter(filter === e ? null : e)} />
          ))}
        </div>
        <div className="grid max-h-64 grid-cols-4 gap-1 overflow-y-auto sm:grid-cols-6 lg:grid-cols-8">
          {shown.map((p) => {
            const selected = p.id === pokemon
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => choose(p.id)}
                title={`${p.name} · ${p.types.map((t) => ELEMENT_INFO[t].label).join(' / ')}`}
                className={`flex flex-col items-center rounded p-1 transition ${
                  selected ? 'bg-field-700 ring-2 ring-star' : 'hover:bg-field-800'
                }`}
              >
                <img
                  src={pokemonImageUrl(p.id)}
                  alt={p.name}
                  loading="lazy"
                  draggable={false}
                  className="h-12 w-12 object-contain"
                  onError={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = 'hidden')}
                />
                <span className="w-full truncate text-center text-[10px] text-chalk/70">{p.name}</span>
                <span className="mt-0.5 flex gap-0.5">
                  {p.types.map((t) => (
                    <span key={t} className="h-1.5 w-3 rounded-full" style={{ backgroundColor: ELEMENT_INFO[t].color }} />
                  ))}
                </span>
              </button>
            )
          })}
          {shown.length === 0 && <p className="col-span-full py-6 text-center text-xs text-chalk/40">No Pokémon match.</p>}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        <Button variant="primary" onClick={submit} disabled={busy || !name.trim()}>
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
