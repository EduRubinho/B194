import { Cloud, CloudOff, Wifi, WifiOff } from 'lucide-react'
import { useNetworkStatus } from '../hooks/useNetworkStatus'
import { usePollingQuery } from '../hooks/usePollingQuery'
import { formatShortDate, formatTime } from '../utils/dateTime'
const loadStatus = () => window.syncApi.getPublicStatus()
const labels = {
  unconfigured: 'Sin configurar',
  syncing: 'Enviando',
  active: 'Automática activa',
  paused: 'En pausa',
  error: 'Requiere atención'
}
export default function ConnectionStatus() {
  const isOnline = useNetworkStatus()
  const query = usePollingQuery(loadStatus)
  const NetworkIcon = isOnline ? Wifi : WifiOff
  const SyncIcon = query.data?.state === 'active' ? Cloud : CloudOff
  return (
    <footer className="connection-footer">
      <div className="page-width flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4 text-xs text-muted">
        <p
          role="status"
          className="flex items-center gap-2"
          title="Disponibilidad de red del equipo; no verifica acceso a internet ni a Google Sheets."
        >
          <NetworkIcon size={16} aria-hidden="true" />
          {isOnline ? 'Red disponible' : 'Sin conexión de red'}
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1" role="status">
          <span className="flex items-center gap-2">
            <SyncIcon size={16} aria-hidden="true" />
            Sincronización:{' '}
            {query.error ? 'Estado no disponible' : (labels[query.data?.state] ?? 'Consultando…')}
          </span>
          {query.data && <span>{query.data.pending} pendientes</span>}
          <span>
            Última confirmación:{' '}
            {query.data?.lastSuccessAt
              ? `${formatShortDate(query.data.lastSuccessAt)} ${formatTime(query.data.lastSuccessAt)}`
              : '—'}
          </span>
        </p>
      </div>
    </footer>
  )
}
