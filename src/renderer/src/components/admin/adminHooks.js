import { useCallback, useEffect, useRef, useState } from 'react'
import { usePollingQuery } from '../../hooks/usePollingQuery'

const expiredCodes = ['SESSION_EXPIRED', 'FORBIDDEN', 'AUTH_CANCELLED']
export function useAdminQuery(load, onExpired, { intervalMs = 30000 } = {}) {
  const result = usePollingQuery(load, {
    intervalMs,
    errorMessage: 'No se pudieron consultar los datos. Intenta nuevamente.'
  })
  useEffect(() => {
    if (expiredCodes.includes(result.errorCode)) onExpired(result.error)
  }, [result.errorCode, result.error, onExpired])
  return result
}
export function useAdminMutation(onExpired, onBusyChange) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const busyRef = useRef(false)
  const run = useCallback(
    async (operation, onSuccess) => {
      if (busyRef.current) return
      busyRef.current = true
      setBusy(true)
      setError(null)
      onBusyChange(true)
      try {
        const response = await operation()
        if (!response.ok) {
          if (expiredCodes.includes(response.code)) onExpired(response.error)
          else setError(response.error)
          return
        }
        if (response.data?.sessionRevoked) {
          onExpired('Tu cuenta cambió. Inicia sesión nuevamente.')
          return
        }
        onSuccess?.(response.data)
      } catch {
        setError('No se pudo confirmar la operación. Actualiza los datos antes de reintentar.')
      } finally {
        busyRef.current = false
        setBusy(false)
        onBusyChange(false)
      }
    },
    [onExpired, onBusyChange]
  )
  return { busy, error, run }
}
