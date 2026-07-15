import { useCallback, useEffect, useState } from 'react'

export interface Async<T> {
  data: T | undefined
  loading: boolean
  error: string | null
  /** Re-run the loader. Call after any mutation. */
  reload: () => void
}

/**
 * Load data from the main process. `deps` works like useEffect's — when it changes, the
 * loader re-runs. Results that arrive after the component moved on are dropped.
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[] = []): Async<T> {
  const [data, setData] = useState<T>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  // The loader is a fresh closure every render, so it can't be a dependency itself —
  // the caller's `deps` are what actually decide when to refetch.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps)

  useEffect(() => {
    let live = true
    setLoading(true)
    run()
      .then((result) => {
        if (!live) return
        setData(result)
        setError(null)
      })
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [run, nonce])

  return { data, loading, error, reload: useCallback(() => setNonce((n) => n + 1), []) }
}

/**
 * Wrap a mutation so the UI can show it running and surface any failure. IPC errors arrive
 * as plain Error messages from the channel that threw.
 */
export function useAction(): {
  run: (fn: () => Promise<unknown>) => Promise<void>
  busy: boolean
  error: string | null
  clearError: () => void
} {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  return { run, busy, error, clearError: useCallback(() => setError(null), []) }
}
