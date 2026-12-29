import { useCallback, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { AdminFeedback, Pager, PaneTitle } from './AdminCommon'
import { useAdminMutation, useAdminQuery } from './adminHooks'
import AttendanceFilters from './AttendanceFilters'
import { useAttendanceFilters } from './useAttendanceFilters'
import ReportSummary from './ReportSummary'
import { formatServiceTime } from '../../utils/dateTime'

export default function ReportsPanel({ onExpired, onBusyChange }) {
  const filters = useAttendanceFilters()
  const { applied, page, setPage, dirty } = filters
  const load = useCallback(
    () => window.reportsApi.getPreview({ ...applied, page }),
    [applied, page]
  )
  const query = useAdminQuery(load, onExpired)
  const { busy, error, run } = useAdminMutation(onExpired, onBusyChange)
  const [notice, setNotice] = useState(null)
  function exportExcel() {
    setNotice(null)
    run(
      () => window.reportsApi.exportExcel(applied),
      (result) => {
        setNotice(
          result.canceled
            ? 'Exportación cancelada. No se creó ningún archivo.'
            : `Se guardó ${result.filename} con ${result.attendanceCount} asistencias de ${result.userCount} integrantes.`
        )
      }
    )
  }
  return (
    <>
      <PaneTitle
        title="Reportes"
        description="Revisa las horas de servicio y exporta todos los resultados a Excel."
      >
        <button
          type="button"
          className="return-button compact-button"
          onClick={exportExcel}
          disabled={busy || dirty || !query.data || Boolean(query.error)}
        >
          <FileSpreadsheet size={18} aria-hidden="true" />
          {busy ? 'Exportando…' : 'Exportar Excel'}
        </button>
      </PaneTitle>
      <AttendanceFilters state={filters} onExpired={onExpired} disabled={busy} />
      {notice && (
        <p role="status" className="admin-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error mb-5">
          {error}
        </p>
      )}
      <AdminFeedback query={query} />
      {query.data && (
        <>
          <ReportSummary data={query.data} />
          <section className="admin-panel">
            <div
              className="table-scroll"
              role="region"
              aria-label="Resumen de horas por integrante"
              tabIndex={0}
            >
              <table className="personnel-table admin-table">
                <thead>
                  <tr>
                    <th scope="col">Personal</th>
                    <th scope="col">Asistencias</th>
                    <th scope="col">En curso</th>
                    <th scope="col">Horas en periodo</th>
                    <th scope="col">Permanencia completa</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((row) => (
                    <tr key={row.userId}>
                      <td>
                        <strong>{row.code}</strong>
                        <span className="table-secondary">{row.name}</span>
                        <span className="table-secondary">{row.rank}</span>
                      </td>
                      <td>{row.attendanceCount}</td>
                      <td>{row.openCount}</td>
                      <td className="tabular-nums whitespace-nowrap">
                        {formatServiceTime(row.periodMilliseconds)}
                      </td>
                      <td className="tabular-nums whitespace-nowrap">
                        {formatServiceTime(row.durationMilliseconds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!query.data.rows.length && (
              <p className="admin-empty">No se encontraron asistencias con estos filtros.</p>
            )}
            <Pager data={query.data} onChange={setPage} />
          </section>
          <p className="field-hint mt-4">
            El Excel incluye Resumen, Asistencias y Criterios. Exporta todas las coincidencias
            (máximo 50 000), aunque solo se muestre una página. El corte se actualiza al guardar.
            Las horas en pantalla se muestran en horas y minutos.
          </p>
        </>
      )}
    </>
  )
}
