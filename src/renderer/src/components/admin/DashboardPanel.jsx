import PresentPersonnel from '../PresentPersonnel'
import { AdminFeedback, PaneTitle } from './AdminCommon'
import { actionLabel } from './adminFormat'
import { formatTime } from '../../utils/dateTime'

export default function DashboardPanel({ query, now, onAudit }) {
  const data = query.data
  return (
    <>
      <PaneTitle
        title="Dashboard"
        description="Situación actual del personal y actividad de la compañía."
      />
      <AdminFeedback query={query} />
      {data && (
        <>
          <dl className="admin-overview-stats">
            <div>
              <dt>Personal activo</dt>
              <dd>{data.activeUsers}</dd>
              <p>Cuentas registradas: {data.totalUsers}</p>
            </div>
            <div>
              <dt>En compañía</dt>
              <dd>{data.attendance.personnel.length}</dd>
              <p>Administradores activos: {data.activeAdmins}</p>
            </div>
            <div>
              <dt>Movimientos de hoy</dt>
              <dd>{data.attendance.entriesToday + data.attendance.exitsToday}</dd>
              <p>
                Ingresos: {data.attendance.entriesToday} / Salidas: {data.attendance.exitsToday}
              </p>
            </div>
          </dl>
          <PresentPersonnel personnel={data.attendance.personnel} now={now} />
          <section className="admin-panel mt-6">
            <div className="admin-panel-heading">
              <h3>Actividad reciente</h3>
              <button type="button" className="text-button" onClick={onAudit}>
                Ver auditoría
              </button>
            </div>
            <ul className="admin-activity">
              {data.recentAudit.map((row) => (
                <li key={row.id}>
                  <div>
                    <p>{actionLabel(row.action)}</p>
                    <span>{row.actorName ?? 'Aplicación'}</span>
                  </div>
                  <time dateTime={new Date(row.createdAt).toISOString()}>
                    {formatTime(row.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  )
}
