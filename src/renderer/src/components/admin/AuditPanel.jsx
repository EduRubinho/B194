import { useCallback, useState } from 'react'
import { AdminFeedback, Pager, PaneTitle } from './AdminCommon'
import { useAdminQuery } from './adminHooks'
import { actionLabel, entityLabel, auditDetails } from './adminFormat'
import { formatShortDate, formatTime } from '../../utils/dateTime'

function ChangeValues({ value }) {
  return (
    <dl className="audit-values">
      {auditDetails(value).map(([label, text]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function AuditPanel({ onExpired }) {
  const [page, setPage] = useState(1)
  const load = useCallback(() => window.adminApi.listAudit({ page }), [page])
  const query = useAdminQuery(load, onExpired)
  return (
    <>
      <PaneTitle
        title="Auditoría"
        description="Responsables, motivos y cambios conservados en los registros."
      />
      <AdminFeedback query={query} />
      {query.data && (
        <section className="admin-panel">
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla de auditoría">
            <table className="personnel-table admin-table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Responsable</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Cambios</th>
                </tr>
              </thead>
              <tbody>
                {query.data.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="admin-date">
                      {formatShortDate(row.createdAt)}
                      <span className="table-secondary">{formatTime(row.createdAt)}</span>
                    </td>
                    <td>
                      {row.actorName ?? 'Aplicación'}
                      <span className="table-secondary">{row.actorCode ?? 'Sistema'}</span>
                    </td>
                    <td>
                      {actionLabel(row.action)}
                      <span className="table-secondary">{entityLabel(row.entity)}</span>
                    </td>
                    <td>
                      <details className="audit-details">
                        <summary>Ver cambios</summary>
                        {row.after?.reason && (
                          <p className="my-3 text-sm">Motivo: {row.after.reason}</p>
                        )}
                        {row.before && (
                          <>
                            <p className="mt-3 font-semibold">Antes</p>
                            <ChangeValues value={row.before} />
                          </>
                        )}
                        <p className="mt-3 font-semibold">Después</p>
                        <ChangeValues value={row.after} />
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager data={query.data} onChange={setPage} />
        </section>
      )}
    </>
  )
}
