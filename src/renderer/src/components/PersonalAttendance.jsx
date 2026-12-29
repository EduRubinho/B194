import { useEffect, useRef, useState } from 'react'
import { LogIn, LogOut } from 'lucide-react'
import { usePollingQuery } from '../hooks/usePollingQuery'
import { formatDate, formatTime, formatDuration, formatServiceTime } from '../utils/dateTime'

const loadMyAttendance = () => window.attendanceApi.getMySummary()

export default function PersonalAttendance({ now, onRecorded, onExpired, onBusyChange }) {
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const { status, data, error, errorCode, retry } = usePollingQuery(loadMyAttendance, {
    refreshKey: formatDate(now),
    enabled: !busy,
    errorMessage: 'No se pudieron consultar tus horas. Intenta nuevamente.'
  })
  const [actionError, setActionError] = useState(null)

  useEffect(() => {
    if (!busyRef.current && ['SESSION_EXPIRED', 'FORBIDDEN'].includes(errorCode)) onExpired(error)
  }, [errorCode, error, onExpired])

  async function register() {
    if (busyRef.current || !data) return
    busyRef.current = true
    setBusy(true)
    onBusyChange(true)
    setActionError(null)
    try {
      const response = await (data.openAttendance
        ? window.attendanceApi.registerExit(data.openAttendance.id)
        : window.attendanceApi.registerEntry())
      if (response.ok) {
        onRecorded(response.data)
        return
      }
      if (['SESSION_EXPIRED', 'FORBIDDEN'].includes(response.code)) {
        onExpired(response.error)
        return
      }
      setActionError(response.error)
      retry()
    } catch {
      onExpired('No se pudo confirmar el registro. Ingresa nuevamente para verificar tu estado.')
    } finally {
      busyRef.current = false
      setBusy(false)
      onBusyChange(false)
    }
  }

  if (status !== 'ready')
    return (
      <section className="session-notice mt-5" aria-busy={status === 'loading'}>
        <p role={error ? 'alert' : 'status'} className="text-sm leading-relaxed text-muted">
          {error ?? 'Consultando tu estado y horas de servicio…'}
        </p>
        {error && (
          <button type="button" className="text-button mt-3" onClick={retry}>
            Reintentar consulta
          </button>
        )}
      </section>
    )

  const open = data.openAttendance
  const nowMs = now.getTime()
  const additionalMs = open ? Math.max(0, nowMs - Math.max(data.asOf, open.enteredAt)) : 0
  const sameDay = nowMs >= data.dayStart && nowMs < data.dayEnd
  const additionalTodayMs = open
    ? Math.max(0, Math.min(nowMs, data.dayEnd) - Math.max(data.asOf, open.enteredAt, data.dayStart))
    : 0
  const ActionIcon = open ? LogOut : LogIn

  return (
    <section className="mt-5" aria-label="Mi asistencia">
      <div className={`personal-state ${open ? 'personal-state-present' : ''}`}>
        <p className="font-semibold text-ink">
          <span className="presence-dot" aria-hidden="true" />
          {open ? 'En compañía' : 'Fuera de compañía'}
        </p>
        {open ? (
          <>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Ingreso: {formatDate(open.enteredAt)}, {formatTime(open.enteredAt)}
            </p>
            <p className="mt-2 text-sm text-ink">
              Permanencia:{' '}
              <strong className="tabular-nums">{formatDuration(open.enteredAt, now)}</strong>
            </p>
          </>
        ) : (
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {data.lastExitAt
              ? `Última salida: ${formatDate(data.lastExitAt)}, ${formatTime(data.lastExitAt)}`
              : 'No tienes una entrada abierta.'}
          </p>
        )}
      </div>

      <dl className="personal-hours">
        <div>
          <dt>Horas de hoy</dt>
          <dd>{sameDay ? formatServiceTime(data.todayMilliseconds + additionalTodayMs) : '—'}</dd>
        </div>
        <div>
          <dt>Total acumulado</dt>
          <dd>{formatServiceTime(data.totalMilliseconds + additionalMs)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        {open
          ? 'Incluye la permanencia actual. Horarios de Lima.'
          : 'Horas de servicio registradas. Horarios de Lima.'}
      </p>
      {actionError && (
        <p role="alert" className="form-error mt-4">
          {actionError}
        </p>
      )}
      <button
        type="button"
        className="return-button attendance-register mt-5 flex w-full items-center justify-center gap-2"
        onClick={register}
        disabled={busy}
        aria-busy={busy}
      >
        <ActionIcon size={19} aria-hidden="true" />
        {busy ? 'Registrando…' : open ? 'Registrar salida' : 'Registrar entrada'}
      </button>
    </section>
  )
}
