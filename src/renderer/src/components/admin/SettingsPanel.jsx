import { useState } from 'react'
import { Download } from 'lucide-react'
import FormField from '../FormField'
import { AdminFeedback, PaneTitle } from './AdminCommon'
import { useAdminQuery, useAdminMutation } from './adminHooks'
import { formatDate, formatTime } from '../../utils/dateTime'

const loadSettings = () => window.adminApi.getSettings()
function SettingsForm({ settings, onSaved, onNotice, onExpired, onBusyChange }) {
  const [name, setName] = useState(settings.name)
  const [number, setNumber] = useState(settings.number)
  const { busy, error, run } = useAdminMutation(onExpired, onBusyChange)
  const hasUnsavedChanges = name !== settings.name || number !== settings.number
  function save(event) {
    event.preventDefault()
    run(
      () => window.adminApi.saveSettings({ name, number, expectedUpdatedAt: settings.updatedAt }),
      () => onSaved('La configuración se guardó correctamente.')
    )
  }
  function backup() {
    run(
      () => window.adminApi.createBackup(),
      (result) => {
        if (result.canceled) onNotice('No se creó ninguna copia.')
        else onSaved(`Copia de seguridad creada: ${result.filename}`)
      }
    )
  }
  return (
    <>
      {error && (
        <p role="alert" className="form-error mb-5">
          {error}
        </p>
      )}
      <form className="admin-panel admin-settings-form" onSubmit={save} aria-busy={busy}>
        <h3>Identidad de la compañía</h3>
        <div className="form-grid mt-5">
          <FormField
            id="company-name"
            label="Nombre de la compañía"
            maxLength={100}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
          />
          <FormField
            id="company-number"
            label="Número de compañía"
            maxLength={12}
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            disabled={busy}
          />
        </div>
        <p className="mt-4 text-sm text-muted">Zona horaria: Lima, Perú (UTC−5).</p>
        <button type="submit" className="return-button mt-5" disabled={busy}>
          {busy ? 'Procesando…' : 'Guardar configuración'}
        </button>
      </form>
      <section className="admin-panel admin-settings-form mt-6">
        <h3>Copia de seguridad</h3>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Guarda una copia completa de los datos locales. Elige un nombre nuevo para conservar tus
          copias anteriores y guárdala en una ubicación de confianza.
        </p>
        <p className="mt-4 text-sm text-muted">
          {settings.lastBackupAt
            ? `Última copia: ${formatDate(settings.lastBackupAt)}, ${formatTime(settings.lastBackupAt)} (${settings.lastBackupName})`
            : 'Todavía no se ha creado una copia desde la aplicación.'}
        </p>
        <button
          type="button"
          className="secondary-button mt-5 flex items-center gap-2"
          onClick={backup}
          disabled={busy || hasUnsavedChanges}
        >
          <Download size={18} aria-hidden="true" />
          {busy ? 'Procesando…' : 'Crear copia de seguridad'}
        </button>
        {hasUnsavedChanges && (
          <p className="field-hint mt-3">
            Guarda los cambios de la compañía antes de crear una copia.
          </p>
        )}
      </section>
    </>
  )
}
export default function SettingsPanel({ onExpired, onBusyChange, onCompanySaved }) {
  const [notice, setNotice] = useState(null)
  const query = useAdminQuery(loadSettings, onExpired)
  function saved(message) {
    setNotice(message)
    query.retry()
    onCompanySaved()
  }
  return (
    <>
      <PaneTitle
        title="Configuración"
        description="Identidad institucional y protección de los datos de la compañía."
      />
      {notice && (
        <p role="status" className="admin-notice">
          {notice}
        </p>
      )}
      <AdminFeedback query={query} />
      {query.data && (
        <SettingsForm
          key={query.data.updatedAt + ':' + (query.data.lastBackupAt ?? '')}
          settings={query.data}
          onSaved={saved}
          onNotice={setNotice}
          onExpired={onExpired}
          onBusyChange={onBusyChange}
        />
      )}
    </>
  )
}
