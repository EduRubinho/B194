import { useCallback, useState } from 'react'
import { Pencil } from 'lucide-react'
import FormField from '../FormField'
import { AdminDialog, AdminFeedback, Pager, PaneTitle } from './AdminCommon'
import { useAdminMutation, useAdminQuery } from './adminHooks'
import AttendanceFilters from './AttendanceFilters'
import { useAttendanceFilters } from './useAttendanceFilters'
import ReportSummary from './ReportSummary'
import { formatShortDate, formatTime, formatServiceTime } from '../../utils/dateTime'

const localInput = (value) =>
  value === null ? '' : new Date(value - 5 * 3600000).toISOString().slice(0, 19)
const parseLocal = (value) => Date.parse(value + '-05:00')

function CorrectionEditor({ record, onClose, onSaved, onExpired, onBusyChange }) {
  const [entry, setEntry] = useState(() => localInput(record.enteredAt))
  const [exit, setExit] = useState(() => localInput(record.exitedAt))
  const [open, setOpen] = useState(record.exitedAt === null)
  const [reason, setReason] = useState('')
  const { busy, error, run } = useAdminMutation(onExpired, onBusyChange)
  function submit(event) {
    event.preventDefault()
    const enteredAt = entry === localInput(record.enteredAt) ? record.enteredAt : parseLocal(entry)
    const exitedAt = open
      ? null
      : exit === localInput(record.exitedAt)
        ? record.exitedAt
        : parseLocal(exit)
    run(
      () =>
        window.adminApi.correctAttendance({
          id: record.id,
          expectedUpdatedAt: record.updatedAt,
          enteredAt,
          exitedAt,
          reason
        }),
      onSaved
    )
  }
  return (
    <AdminDialog title="Corregir asistencia" onClose={onClose} busy={busy}>
      <form className="admin-editor" onSubmit={submit} aria-busy={busy}>
        <p className="mb-5 text-sm text-muted">
          <strong>{record.name}</strong>, código {record.code}. Fechas y horas de Lima, Perú.
        </p>
        {error && (
          <p role="alert" className="form-error mb-5">
            {error}
          </p>
        )}
        <div className="space-y-5">
          <FormField
            id="correction-entry"
            type="datetime-local"
            label="Ingreso"
            step="1"
            value={entry}
            onChange={(event) => setEntry(event.target.value)}
            required
            disabled={busy}
            autoFocus
          />
          <FormField
            id="correction-exit"
            type="datetime-local"
            label="Salida"
            step="1"
            value={exit}
            onChange={(event) => setExit(event.target.value)}
            required={!open}
            disabled={busy || open}
          />
          <label className="admin-checkbox">
            <input
              id="correction-open"
              type="checkbox"
              checked={open}
              onChange={(event) => setOpen(event.target.checked)}
              disabled={busy}
            />
            Asistencia abierta, sin salida
          </label>
          <div className="form-field">
            <label htmlFor="correction-reason">Motivo de la corrección</label>
            <textarea
              id="correction-reason"
              className="form-input"
              rows={3}
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              disabled={busy}
            />
            <p className="field-hint">
              El motivo y los valores anteriores quedarán en la auditoría.
            </p>
          </div>
        </div>
        <div className="admin-form-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="return-button" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar corrección'}
          </button>
        </div>
      </form>
    </AdminDialog>
  )
}

export default function HistoryPanel({ onExpired, onBusyChange }) {
  const filters = useAttendanceFilters()
  const { applied, page, setPage } = filters
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState(null)
  const load = useCallback(
    () => window.adminApi.listAttendance({ ...applied, page }),
    [applied, page]
  )
  const query = useAdminQuery(load, onExpired)
  return (
    <>
      <PaneTitle
        title="Historial de asistencias"
        description="Consulta los registros y corrige horarios con un motivo documentado."
      />
      {notice && (
        <p role="status" className="admin-notice">
          {notice}
        </p>
      )}
      <AttendanceFilters state={filters} onExpired={onExpired} />
      <AdminFeedback query={query} />
      {query.data && <ReportSummary data={query.data} />}
      {query.data && (
        <section className="admin-panel">
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Historial de asistencias"
          >
            <table className="personnel-table admin-table">
              <thead>
                <tr>
                  <th scope="col">Personal</th>
                  <th scope="col">Ingreso</th>
                  <th scope="col">Salida</th>
                  <th scope="col">Permanencia completa</th>
                  <th scope="col">Horas en periodo</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {query.data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.code}</strong>
                      <span className="table-secondary">{row.name}</span>
                      <span className="table-secondary">{row.rank}</span>
                    </td>
                    <td className="admin-date">
                      {formatShortDate(row.enteredAt)}
                      <span className="table-secondary tabular-nums">
                        {formatTime(row.enteredAt)}
                      </span>
                    </td>
                    <td className="admin-date">
                      {row.exitedAt === null ? (
                        <span className="admin-state admin-state-active">En compañía</span>
                      ) : (
                        <>
                          {formatShortDate(row.exitedAt)}
                          <span className="table-secondary tabular-nums">
                            {formatTime(row.exitedAt)}
                          </span>
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">
                      {formatServiceTime(row.durationMilliseconds)}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">
                      {formatServiceTime(row.periodMilliseconds)}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="table-action"
                        aria-label={`Corregir asistencia ${row.code}`}
                        onClick={() => setSelected(row)}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!query.data.rows.length && (
            <p className="admin-empty">No se encontraron asistencias con esa búsqueda.</p>
          )}
          <Pager data={query.data} onChange={setPage} />
        </section>
      )}
      {selected && (
        <CorrectionEditor
          record={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null)
            setNotice('La corrección se guardó y quedó registrada en la auditoría.')
            query.retry()
          }}
          onExpired={onExpired}
          onBusyChange={onBusyChange}
        />
      )}
    </>
  )
}
