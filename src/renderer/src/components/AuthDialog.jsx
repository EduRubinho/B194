import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, LogIn, LogOut, ShieldCheck, X } from 'lucide-react'
import FormField from './FormField'
import PersonalAttendance from './PersonalAttendance'
import AttendanceReceipt from './AttendanceReceipt'
import { useClock } from '../hooks/useClock'

export default function AuthDialog({
  mode,
  onDismiss,
  onAttendanceRecorded,
  onAdminAuthenticated
}) {
  const dialogRef = useRef(null)
  const operationRef = useRef(0)
  const handoffRef = useRef(false)
  const recordingRef = useRef(false)
  const profileTitleRef = useRef(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState(null)
  const [session, setSession] = useState(null)
  const [recording, setRecording] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const now = useClock()
  const isAdmin = mode === 'administration'
  const Icon = receipt ? CheckCircle2 : isAdmin ? ShieldCheck : LogIn
  const title = receipt
    ? receipt.action === 'entry'
      ? 'Entrada registrada'
      : 'Salida registrada'
    : isAdmin
      ? 'Administración'
      : 'Asistencia'
  const expiresAt = session?.expiresAt

  const expireSession = useCallback((message) => {
    operationRef.current += 1
    setSession(null)
    setPassword('')
    setError(message ?? 'La sesión terminó. Ingresa nuevamente.')
    window.authApi.logout().catch(() => {})
  }, [])

  const changeRecording = useCallback((value) => {
    recordingRef.current = value
    setRecording(value)
  }, [])

  const recorded = useCallback(
    (record) => {
      recordingRef.current = false
      setRecording(false)
      setError(null)
      setSession(null)
      setReceipt({ ...record, returnAt: Date.now() + 4000 })
      onAttendanceRecorded?.()
    },
    [onAttendanceRecorded]
  )

  useEffect(() => {
    if (session?.user.id) profileTitleRef.current?.focus()
  }, [session?.user.id])

  useEffect(() => {
    if (!receipt) return
    const timer = window.setTimeout(
      () => {
        dialogRef.current.close()
        onDismiss()
      },
      Math.max(0, receipt.returnAt - Date.now())
    )
    return () => window.clearTimeout(timer)
  }, [receipt, onDismiss])

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => {
      operationRef.current += 1
      dialog.close()
      if (!handoffRef.current) window.authApi.logout().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!expiresAt || recording) return
    let cancelled = false
    async function checkSession() {
      try {
        const response = await (isAdmin
          ? window.authApi.getAdminSession()
          : window.authApi.getSession())
        if (cancelled || recordingRef.current) return
        if (!response.ok || !response.data) {
          expireSession('La sesión terminó. Ingresa nuevamente.')
        }
      } catch {
        if (!cancelled && !recordingRef.current) {
          expireSession('No se pudo verificar la sesión. Ingresa nuevamente.')
        }
      }
    }
    const poll = window.setInterval(checkSession, 10000)
    const expiry = window.setTimeout(checkSession, Math.max(0, expiresAt - Date.now()) + 50)
    return () => {
      cancelled = true
      window.clearInterval(poll)
      window.clearTimeout(expiry)
    }
  }, [expiresAt, isAdmin, recording, expireSession])

  async function close() {
    if (closing || recordingRef.current) return
    if (receipt) {
      dialogRef.current.close()
      onDismiss()
      return
    }
    operationRef.current += 1
    setClosing(true)
    setPassword('')
    try {
      const response = await window.authApi.logout()
      if (!response.ok) throw new Error('logout')
      dialogRef.current.close()
      onDismiss()
    } catch {
      setError('No se pudo cerrar la sesión. Intenta nuevamente.')
      setClosing(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || closing) return
    const operation = ++operationRef.current
    const credentials = { code, password, scope: mode }
    setBusy(true)
    setPassword('')
    setError(null)
    try {
      let response = await window.authApi.login(credentials)
      if (operation !== operationRef.current) return
      if (response.ok && isAdmin) response = await window.authApi.getAdminSession()
      if (operation !== operationRef.current) return
      if (!response.ok) {
        setError(response.error)
        return
      }
      if (isAdmin && onAdminAuthenticated) {
        handoffRef.current = true
        dialogRef.current.close()
        onAdminAuthenticated(response.data)
        return
      }
      setSession(response.data)
      setCode('')
    } catch {
      if (operation === operationRef.current)
        setError('No se pudo validar el acceso. Intenta nuevamente.')
    } finally {
      if (operation === operationRef.current) setBusy(false)
    }
  }

  const secondsLeft = expiresAt
    ? Math.min(isAdmin ? 900 : 120, Math.max(0, Math.floor((expiresAt - now.getTime()) / 1000)))
    : 0

  return (
    <dialog
      ref={dialogRef}
      className="availability-dialog auth-dialog"
      aria-labelledby="auth-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="p-7">
        <div className="flex items-center justify-between gap-4">
          <div className={`dialog-symbol ${receipt ? 'receipt-symbol' : ''}`}>
            <Icon size={24} aria-hidden="true" />
          </div>
          <button
            type="button"
            className="close-dialog"
            onClick={close}
            aria-label="Cerrar acceso"
            disabled={closing || recording}
          >
            <X size={21} aria-hidden="true" />
          </button>
        </div>
        <h2 id="auth-title" className="mt-5 text-2xl font-bold text-ink">
          {title}
        </h2>
        {error && (
          <p role="alert" className="form-error mt-4">
            {error}
          </p>
        )}

        {receipt ? (
          <AttendanceReceipt receipt={receipt} onClose={close} />
        ) : session ? (
          <section className="mt-5" aria-label="Sesión autenticada">
            <p className="session-role">
              {session.user.role === 'ADMIN' ? 'Administrador' : 'Bombero'}
            </p>
            <h3
              ref={profileTitleRef}
              tabIndex={-1}
              className="profile-title mt-3 text-xl font-semibold text-ink"
            >
              {session.user.name}
            </h3>
            <dl className="profile-list mt-5">
              <div>
                <dt>Código</dt>
                <dd>{session.user.code}</dd>
              </div>
              <div>
                <dt>Grado</dt>
                <dd>{session.user.rank}</dd>
              </div>
            </dl>
            {isAdmin ? (
              <div className="session-notice mt-5">
                <p className="font-medium text-ink">Acceso administrativo autorizado</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  La gestión de personal, el historial y los reportes estarán disponibles en una
                  próxima actualización.
                </p>
              </div>
            ) : (
              <PersonalAttendance
                now={now}
                onRecorded={recorded}
                onExpired={expireSession}
                onBusyChange={changeRecording}
              />
            )}
            <p className="mt-4 text-xs text-muted">
              La sesión vence en{' '}
              <span className="tabular-nums">
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </span>
              .
            </p>
            <button
              type="button"
              className={`${isAdmin ? 'return-button' : 'secondary-button'} mt-5 flex w-full items-center justify-center gap-2`}
              onClick={close}
              disabled={closing || recording}
            >
              <LogOut size={18} aria-hidden="true" />
              {closing ? 'Cerrando sesión…' : 'Cerrar sesión y volver'}
            </button>
          </section>
        ) : (
          <form onSubmit={submit} className="mt-3" aria-busy={busy}>
            <p className="mb-6 text-sm leading-relaxed text-muted">
              {isAdmin
                ? 'Ingresa con una cuenta de administrador.'
                : 'Ingresa con tu código y contraseña.'}
            </p>
            <fieldset disabled={busy || closing} className="space-y-5">
              <FormField
                id="login-code"
                label="Código de bombero"
                autoComplete="username"
                maxLength={20}
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
                autoFocus
              />
              <FormField
                id="login-password"
                label="Contraseña"
                type="password"
                autoComplete="current-password"
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button type="submit" className="return-button w-full">
                {busy ? 'Validando acceso…' : 'Ingresar'}
              </button>
            </fieldset>
          </form>
        )}
      </div>
    </dialog>
  )
}
