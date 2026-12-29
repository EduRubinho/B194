import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ClipboardList,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Settings,
  CloudUpload,
  Users
} from 'lucide-react'
import CompanyHeader from '../components/CompanyHeader'
import { useClock } from '../hooks/useClock'
import { useAdminQuery } from '../components/admin/adminHooks'
import ReportsPanel from '../components/admin/ReportsPanel'
import DashboardPanel from '../components/admin/DashboardPanel'
import PersonnelPanel from '../components/admin/PersonnelPanel'
import HistoryPanel from '../components/admin/HistoryPanel'
import AuditPanel from '../components/admin/AuditPanel'
import SettingsPanel from '../components/admin/SettingsPanel'
import SyncPanel from '../components/admin/SyncPanel'

const loadOverview = () => window.adminApi.getOverview()
const sections = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['personnel', 'Personal', Users],
  ['history', 'Historial', ClipboardList],
  ['reports', 'Reportes', FileSpreadsheet],
  ['audit', 'Auditoría', History],
  ['sync', 'Sincronización', CloudUpload],
  ['settings', 'Configuración', Settings]
]

export default function AdminPage({ session, onExit }) {
  const now = useClock()
  const [tab, setTab] = useState('dashboard')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState(null)
  const exitRef = useRef(false)
  const changeBusy = useCallback((value) => {
    busyRef.current = value
    setBusy(value)
  }, [])
  const expire = useCallback(
    (message) => {
      if (exitRef.current) return
      exitRef.current = true
      window.authApi.logout().catch(() => {})
      onExit(message ?? 'La sesión terminó. Ingresa nuevamente.')
    },
    [onExit]
  )
  const overview = useAdminQuery(loadOverview, expire)

  useEffect(() => {
    let cancelled = false
    async function verify() {
      if (busyRef.current) return
      try {
        const result = await window.authApi.getAdminSession()
        if (!cancelled && !busyRef.current && (!result.ok || !result.data))
          expire('La sesión administrativa terminó. Ingresa nuevamente.')
      } catch {
        if (!cancelled && !busyRef.current)
          expire('No se pudo verificar la sesión. Ingresa nuevamente.')
      }
    }
    const poll = window.setInterval(verify, 10000)
    const deadline = window.setTimeout(verify, Math.max(0, session.expiresAt - Date.now()) + 50)
    return () => {
      cancelled = true
      window.clearInterval(poll)
      window.clearTimeout(deadline)
    }
  }, [session.expiresAt, expire])

  async function logout() {
    if (busyRef.current || closing) return
    setClosing(true)
    try {
      const result = await window.authApi.logout()
      if (!result.ok) throw new Error('logout')
      onExit('Sesión administrativa cerrada.')
    } catch {
      setError('No se pudo cerrar la sesión. Intenta nuevamente.')
      setClosing(false)
    }
  }
  const common = { onExpired: expire, onBusyChange: changeBusy }
  return (
    <div className="app-shell">
      <CompanyHeader now={now} company={overview.data?.company} />
      <div className="admin-layout">
        <aside className="admin-sidebar">
          <div className="admin-identity">
            <h1>Administración</h1>
            <p>{session.user.name}</p>
            <span>Código {session.user.code}</span>
          </div>
          <nav aria-label="Navegación administrativa">
            {sections.map(([id, label, Icon]) => (
              <button
                type="button"
                key={id}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => {
                  if (!busyRef.current) setTab(id)
                }}
                disabled={busy || closing}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="admin-logout"
            onClick={logout}
            disabled={busy || closing}
          >
            <LogOut size={18} aria-hidden="true" />
            {closing ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </button>
        </aside>
        <main className="admin-content" aria-label="Contenido administrativo">
          {error && (
            <p role="alert" className="form-error mb-5">
              {error}
            </p>
          )}
          {tab === 'dashboard' && (
            <DashboardPanel query={overview} now={now} onAudit={() => setTab('audit')} />
          )}
          {tab === 'personnel' && <PersonnelPanel {...common} />}
          {tab === 'history' && <HistoryPanel {...common} now={now} />}
          {tab === 'audit' && <AuditPanel onExpired={expire} />}
          {tab === 'settings' && <SettingsPanel {...common} onCompanySaved={overview.retry} />}
          {tab === 'sync' && <SyncPanel {...common} />}
          {tab === 'reports' && <ReportsPanel {...common} />}
        </main>
      </div>
    </div>
  )
}
