import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpInvoke } from '@shared/api'

describe('the phone API over HTTP', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('leaves out trailing arguments that were left out, rather than sending them as null', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body))
      return { ok: true, json: async () => ({ ok: true, data: null }) }
    })
    const invoke = httpInvoke('')
    // A left-out seed sent as null used to reach the simulator as seed 0: the same dice every at-bat.
    await invoke('games:simPA', 7, undefined)
    await invoke('effects:active')
    await invoke('games:sim', 7, 42)
    await invoke('teams:setMyTeam', 1, null)
    expect(bodies).toEqual([{ args: [7] }, { args: [] }, { args: [7, 42] }, { args: [1, null] }])
  })
})
