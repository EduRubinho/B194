import { useCallback, useState } from 'react'
import { ArrowRight, LogIn, ShieldCheck } from 'lucide-react'
import CompanyHeader from '../components/CompanyHeader'
import AttendanceSummary from '../components/AttendanceSummary'
import PresentPersonnel from '../components/PresentPersonnel'
import ConnectionStatus from '../components/ConnectionStatus'
import SystemAbout from '../components/SystemAbout'
import AuthDialog from '../components/AuthDialog'
import { useClock } from '../hooks/useClock'
import { useDashboardSummary } from '../hooks/useDashboardSummary'

export default function HomePage({ onAdminAuthenticated, notice }) {
  const now = useClock()
  const { status, summary, error, retry } = useDashboardSummary()
  const [selectedFeature, setSelectedFeature] = useState(null)
  const closeAccess = useCallback(() => setSelectedFeature(null), [])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Ir al contenido principal
      </a>
      <CompanyHeader now={now} company={summary?.company} />

      <main id="main-content" className="page-width flex-1 py-8" tabIndex={-1}>
        <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[1.75rem] font-bold tracking-tight text-ink">
              Control de asistencia
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              Registro de entradas y salidas del personal.
            </p>
          </div>
          <span
            className="preview-badge"
            title="Los reportes Excel y la sincronización se completarán en próximas actualizaciones."
          >
            En desarrollo
          </span>
        </div>

        {notice && (
          <p role="status" className="admin-notice">
            {notice}
          </p>
        )}
        <div className="dashboard-layout">
          <div className="dashboard-data space-y-6">
            {error && (
              <div role="alert" className="data-error">
                <p>{error}</p>
                <button type="button" onClick={retry}>
                  Reintentar
                </button>
              </div>
            )}
            <AttendanceSummary
              presentCount={summary ? summary.personnel.length : '—'}
              entriesToday={summary?.entriesToday ?? '—'}
              exitsToday={summary?.exitsToday ?? '—'}
            />
            <PresentPersonnel personnel={summary?.personnel ?? []} now={now} status={status} />
          </div>

          <aside className="dashboard-actions" aria-label="Accesos principales">
            <button
              type="button"
              className="attendance-action"
              onClick={() => setSelectedFeature('attendance')}
              aria-haspopup="dialog"
            >
              <span className="flex items-center justify-between gap-4">
                <span className="action-icon">
                  <LogIn size={27} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <ArrowRight size={22} aria-hidden="true" />
              </span>
              <span className="mt-6 block text-2xl font-semibold tracking-tight">Asistencia</span>
              <span className="mt-2 block text-sm leading-relaxed text-white/90">
                Registra tu entrada o salida de la compañía.
              </span>
              <span className="mt-6 block border-t border-white/25 pt-4 text-xs font-medium text-white/90">
                Acceso con código y contraseña
              </span>
            </button>

            <button
              type="button"
              className="administration-action"
              onClick={() => setSelectedFeature('administration')}
              aria-haspopup="dialog"
            >
              <span className="flex items-center justify-between gap-3">
                <ShieldCheck
                  size={24}
                  strokeWidth={1.8}
                  className="text-muted"
                  aria-hidden="true"
                />
                <ArrowRight size={19} className="text-muted" aria-hidden="true" />
              </span>
              <span className="mt-4 block text-lg font-semibold text-ink">Administración</span>
              <span className="mt-1.5 block text-sm leading-relaxed text-muted">
                Personal, historial y reportes.
              </span>
            </button>

            <p className="px-1 text-xs leading-relaxed text-muted">
              El acceso administrativo está reservado al personal autorizado.
            </p>
          </aside>
        </div>
      </main>

      <ConnectionStatus />
      <SystemAbout />
      {selectedFeature && (
        <AuthDialog
          mode={selectedFeature}
          onDismiss={closeAccess}
          onAttendanceRecorded={retry}
          onAdminAuthenticated={onAdminAuthenticated}
        />
      )}
    </div>
  )
}
