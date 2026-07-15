import { describe, expect, it } from 'vitest'
import { creditPlay } from '../src/shared/engine/outcomes'

/**
 * The database half of the stats service can't be tested here — better-sqlite3 is compiled
 * against Electron's ABI and won't load in Node. Those checks live in src/main/verify.ts
 * (`npm run verify`). What *is* pure, and worth pinning down, is reading a scorecard
 * notation back into who was credited with what.
 */
describe('crediting a play from its notation', () => {
  it('gives the assist to the fielder and the putout to first', () => {
    expect(creditPlay('groundout', '6-3')).toEqual({ putout: 3, assists: [6], error: null })
  })

  it('handles a play around the horn', () => {
    expect(creditPlay('groundout', '5-4-3')).toEqual({ putout: 3, assists: [5, 4], error: null })
  })

  it('gives an unassisted putout to the fielder who took it themselves', () => {
    expect(creditPlay('groundout', '3U')).toEqual({ putout: 3, assists: [], error: null })
  })

  it('credits a caught fly ball to the outfielder', () => {
    expect(creditPlay('flyout', '8')).toEqual({ putout: 8, assists: [], error: null })
  })

  it('credits the fielder on a fielders choice', () => {
    expect(creditPlay('fielders_choice', '6-4')).toEqual({ putout: 4, assists: [6], error: null })
  })

  it('charges an error to the fielder who booted it, and retires nobody', () => {
    expect(creditPlay('error', '6')).toEqual({ putout: null, assists: [], error: 6 })
  })

  it('credits nobody on a hit, even though a fielder handled the ball', () => {
    expect(creditPlay('single', '7')).toEqual({ putout: null, assists: [], error: null })
  })

  it('credits nobody when no fielder touched it', () => {
    expect(creditPlay('strikeout', null)).toEqual({ putout: null, assists: [], error: null })
    expect(creditPlay('homerun', null)).toEqual({ putout: null, assists: [], error: null })
  })

  it('counts a sacrifice fly as a putout for the outfielder', () => {
    expect(creditPlay('sacfly', '9')).toEqual({ putout: 9, assists: [], error: null })
  })
})
