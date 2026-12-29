import { useCallback, useEffect, useState } from 'react'
import HomePage from './pages/HomePage'
import SetupPage from './pages/SetupPage'
import AdminPage from './pages/AdminPage'

function App() {
  const [status, setStatus] = useState('loading')
  const [request, setRequest] = useState(0)
  const [adminSession, setAdminSession] = useState(null)
  const [notice, setNotice] = useState(null)
  const openAdmin = useCallback((session) => {
    setNotice(null)
    setAdminSession(session)
  }, [])
  const closeAdmin = useCallback((message) => {
    setAdminSession(null)
    setNotice(message)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const response = await window.authApi.getSetupStatus()
        if (cancelled) return
        if (!response.ok) throw new Error('status')
        setStatus(response.data.needsSetup ? 'setup' : 'ready')
      } catch {
        if (!cancelled) setStatus('error')
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [request])

  if (status === 'setup') return <SetupPage onComplete={() => setStatus('ready')} />
  if (status === 'ready')
    return adminSession ? (
      <AdminPage session={adminSession} onExit={closeAdmin} />
    ) : (
      <HomePage onAdminAuthenticated={openAdmin} notice={notice} />
    )
  return (
    <main className="startup-screen">
      <div role={status === 'error' ? 'alert' : 'status'}>
        <h1 className="text-xl font-semibold text-ink">
          {status === 'error'
            ? 'No se pudo abrir la aplicación'
            : 'Preparando el control de asistencia…'}
        </h1>
        {status === 'error' && (
          <>
            <p className="mt-3 text-sm text-muted">
              Reintenta la consulta de la configuración local.
            </p>
            <button
              type="button"
              className="return-button mt-5"
              onClick={() => {
                setStatus('loading')
                setRequest((value) => value + 1)
              }}
            >
              Reintentar
            </button>
          </>
        )}
      </div>
    </main>
  )
}

export default App
