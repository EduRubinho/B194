import { useCallback, useEffect, useState } from 'react'

const initialState = { status: 'loading', data: null, error: null, errorCode: null }

export function usePollingQuery(
  load,
  {
    refreshKey = '',
    intervalMs = 15000,
    enabled = true,
    errorMessage = 'No se pudo consultar la información. Intenta nuevamente.'
  } = {}
) {
  const [state, setState] = useState(initialState)
  const [requestId, setRequestId] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let inFlight = false
    async function query() {
      if (inFlight) return
      inFlight = true
      try {
        const response = await load()
        if (cancelled) return
        if (response.ok) {
          setState({
            status: 'ready',
            data: response.data,
            error: null,
            errorCode: null,
            source: load,
            key: refreshKey
          })
        } else {
          setState({
            status: 'error',
            source: load,
            key: refreshKey,
            data: null,
            error: response.error ?? errorMessage,
            errorCode: response.code ?? null
          })
        }
      } catch {
        if (!cancelled)
          setState({
            status: 'error',
            data: null,
            error: errorMessage,
            errorCode: null,
            source: load,
            key: refreshKey
          })
      } finally {
        inFlight = false
      }
    }
    query()
    const timer = window.setInterval(query, intervalMs)
    window.addEventListener('focus', query)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', query)
    }
  }, [load, requestId, refreshKey, intervalMs, errorMessage, enabled])

  const retry = useCallback(() => {
    setState(initialState)
    setRequestId((value) => value + 1)
  }, [])

  const current = state.source === load && state.key === refreshKey ? state : initialState
  return { ...current, retry }
}
