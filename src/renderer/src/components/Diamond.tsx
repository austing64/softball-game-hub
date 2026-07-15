import type { GameState } from '@shared/types'

/**
 * The bases, as a diamond. A filled base is a runner standing on it — the whole point is to
 * be readable at a glance while scoring, so the runner's name sits next to the base they're on.
 */
export default function Diamond({
  state,
  nameOf
}: {
  state: GameState
  nameOf: (playerId: number) => string
}): JSX.Element {
  const [first, second, third] = state.bases

  const base = (occupied: boolean, extra: string): string =>
    `absolute h-6 w-6 rotate-45 border-2 ${extra} ${
      occupied ? 'border-chalk bg-chalk' : 'border-field-600 bg-transparent'
    }`

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-40 w-40">
        {/* second base sits at the top of the diamond, home at the bottom */}
        <div className={base(second !== null, 'left-1/2 top-0 -translate-x-1/2')} />
        <div className={base(first !== null, 'right-0 top-1/2 -translate-y-1/2')} />
        <div className={base(third !== null, 'left-0 top-1/2 -translate-y-1/2')} />
        <div className="absolute bottom-0 left-1/2 h-5 w-5 -translate-x-1/2 rotate-45 border-2 border-field-700 bg-field-800" />

        {second && (
          <span className="absolute left-1/2 top-7 w-28 -translate-x-1/2 text-center text-[10px] text-chalk/70">
            {nameOf(second.player_id)}
          </span>
        )}
        {first && (
          <span className="absolute right-7 top-1/2 w-20 -translate-y-1/2 text-right text-[10px] text-chalk/70">
            {nameOf(first.player_id)}
          </span>
        )}
        {third && (
          <span className="absolute left-7 top-1/2 w-20 -translate-y-1/2 text-left text-[10px] text-chalk/70">
            {nameOf(third.player_id)}
          </span>
        )}
      </div>

      <div className="mt-2 flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`h-3 w-3 rounded-full border ${
              i < state.outs ? 'border-clay bg-clay' : 'border-field-600'
            }`}
            title={`${state.outs} out`}
          />
        ))}
        <span className="ml-2 text-xs text-chalk/40">
          {state.outs} {state.outs === 1 ? 'out' : 'outs'}
        </span>
      </div>
    </div>
  )
}
