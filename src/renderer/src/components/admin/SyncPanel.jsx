import { useState } from 'react'
import { CloudUpload, Pause, KeyRound } from 'lucide-react'
import FormField from '../FormField'
import { AdminFeedback, PaneTitle } from './AdminCommon'
import { useAdminMutation, useAdminQuery } from './adminHooks'
import { formatShortDate, formatTime } from '../../utils/dateTime'
const load = () => window.syncApi.getSettings()
const labels = {
  unconfigured: 'Sin configurar',
  syncing: 'Sincronizando',
  active: 'Automática activa',
  paused: 'En pausa',
  error: 'Requiere atención'
}
const date = (value) =>
  value ? `${formatShortDate(value)} ${formatTime(value)}` : 'Todavía no hay una confirmación'

function SyncSettings({ data, onExpired, onBusyChange, refresh, setNotice }) {
  const [spreadsheet, setSpreadsheet] = useState(data.spreadsheetId)
  const [enabled, setEnabled] = useState(data.enabled)
  const { busy, error, run } = useAdminMutation(onExpired, onBusyChange)
  const dirty = spreadsheet.trim() !== data.spreadsheetId || enabled !== data.enabled
  const blocked = busy || data.busy
  function operate(operation, success) {
    setNotice(null)
    run(operation, (result) => {
      setNotice(success(result))
      refresh()
    })
  }
  return (
    <>
      {error && (
        <p role="alert" className="form-error mb-5">
          {error}
        </p>
      )}
      <section className="admin-panel sync-status-panel" aria-label="Estado de sincronización">
        <dl className="sync-status-grid">
          <div>
            <dt>Estado</dt>
            <dd>{labels[data.state]}</dd>
          </div>
          <div>
            <dt>Asistencias pendientes</dt>
            <dd className="tabular-nums">{data.pending}</dd>
          </div>
          <div>
            <dt>Última confirmación (Lima)</dt>
            <dd>{date(data.lastSuccessAt)}</dd>
          </div>
        </dl>
        {data.message && (
          <p className="sync-message" role="status">
            {data.message}
          </p>
        )}
        {data.lastErrorCode && data.enabled && data.nextAttemptAt < Number.MAX_SAFE_INTEGER && (
          <p className="field-hint mt-2">Próximo intento desde {date(data.nextAttemptAt)}.</p>
        )}
        <div className="sync-actions">
          <button
            type="button"
            className="return-button compact-button"
            disabled={blocked || dirty || !data.configured}
            onClick={() =>
              operate(
                () => window.syncApi.synchronize(),
                (r) =>
                  `Envío confirmado: ${r.acknowledged} asistencias. Quedan ${r.pending} pendientes.`
              )
            }
          >
            <CloudUpload size={18} aria-hidden="true" />
            {busy ? 'Procesando…' : 'Sincronizar ahora'}
          </button>
          <button
            type="button"
            className="secondary-button compact-button"
            disabled={busy || !data.enabled}
            onClick={() =>
              operate(
                () => window.syncApi.pause(),
                () =>
                  'Sincronización automática pausada. Las asistencias siguen guardadas en el equipo.'
              )
            }
          >
            <Pause size={18} aria-hidden="true" />
            Pausar automática
          </button>
        </div>
      </section>
      <form
        className="admin-panel admin-settings-form mt-5"
        onSubmit={(event) => {
          event.preventDefault()
          operate(
            () =>
              window.syncApi.saveSettings({ spreadsheet, enabled, expectedVersion: data.version }),
            () => 'Configuración de sincronización guardada.'
          )
        }}
      >
        <h3>Destino de las asistencias</h3>
        <p className="field-hint mb-5">
          La hoja recibe una copia de los registros. Las ediciones de Google Sheets no cambian los
          datos del equipo.
        </p>
        <FormField
          id="sync-spreadsheet"
          label="Enlace o identificador de Google Sheets"
          value={spreadsheet}
          onChange={(event) => setSpreadsheet(event.target.value)}
          maxLength={500}
          disabled={blocked}
          placeholder="https://docs.google.com/spreadsheets/d/…"
        />
        <div className="sync-credential">
          <h4>Cuenta de servicio</h4>
          <p>{data.credentialEmail || 'No se ha importado una credencial.'}</p>
          <p className="field-hint">
            Comparte la hoja con este correo como Editor. La clave se guarda cifrada en este equipo.
          </p>
          <div className="sync-actions">
            <button
              type="button"
              className="secondary-button compact-button"
              disabled={blocked || dirty}
              onClick={() =>
                operate(
                  () => window.syncApi.importCredential(),
                  (r) =>
                    r.canceled
                      ? 'Importación cancelada.'
                      : 'Credencial importada. La sincronización quedó en pausa; ya puedes activarla.'
                )
              }
            >
              <KeyRound size={18} aria-hidden="true" />
              {data.credentialEmail ? 'Cambiar credencial' : 'Importar credencial JSON'}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={blocked || dirty || !data.credentialEmail}
              onClick={() =>
                operate(
                  () => window.syncApi.removeCredential(),
                  () =>
                    'Credencial retirada de la aplicación. Las asistencias y la hoja se conservaron.'
                )
              }
            >
              Quitar credencial
            </button>
          </div>
        </div>
        <label className="admin-checkbox mt-5">
          <input
            id="sync-enabled"
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            disabled={blocked || !data.credentialEmail}
          />
          Activar sincronización automática mientras la aplicación esté abierta
        </label>
        <p className="field-hint mt-3">
          Al activarla, autorizas el envío de código, grado, nombre, UUID y horarios. Las
          contraseñas no se envían. Se procesan hasta 250 asistencias por intento.
        </p>
        {dirty && (
          <p className="field-hint mt-3">
            Hay cambios sin guardar. Guarda antes de importar una credencial o sincronizar.
          </p>
        )}
        <div className="admin-form-actions">
          <button type="submit" className="return-button" disabled={blocked || !dirty}>
            Guardar configuración
          </button>
        </div>
      </form>
      <section className="admin-panel admin-settings-form mt-5">
        <h3>Preparación de Google Sheets</h3>
        <ol className="sync-help">
          <li>
            Habilita Google Sheets API en un proyecto de Google Cloud y crea una cuenta de servicio
            con una clave JSON.
          </li>
          <li>
            Importa ese archivo desde este panel y comparte tu hoja con el correo mostrado, con
            permiso de Editor.
          </li>
          <li>Guarda el destino y pulsa Sincronizar ahora o activa el envío automático.</li>
        </ol>
        <p className="field-hint">
          La aplicación administra la pestaña{' '}
          <strong className="break-all">{data.sheetTitle}</strong>. Conserva sus dos primeras filas
          y no la edites durante los envíos. Cada base debe sincronizarse desde un único equipo; las
          otras pestañas se pueden usar para consultas o fórmulas.
        </p>
      </section>
    </>
  )
}
export default function SyncPanel({ onExpired, onBusyChange }) {
  const query = useAdminQuery(load, onExpired, { intervalMs: 3000 })
  const [notice, setNotice] = useState(null)
  return (
    <>
      <PaneTitle
        title="Sincronización"
        description="Envía las asistencias a Google Sheets y conserva el registro local sin internet."
      />
      {notice && (
        <p role="status" className="admin-notice">
          {notice}
        </p>
      )}
      <AdminFeedback query={query} />
      {query.data && (
        <SyncSettings
          key={query.data.version}
          data={query.data}
          onExpired={onExpired}
          onBusyChange={onBusyChange}
          refresh={query.retry}
          setNotice={setNotice}
        />
      )}
    </>
  )
}
