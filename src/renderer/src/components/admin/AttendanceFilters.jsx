import FormField from '../FormField'
import { useAdminQuery } from './adminHooks'

const loadOptions = () => window.reportsApi.getFilterOptions()

export default function AttendanceFilters({ state, onExpired, disabled = false }) {
  const options = useAdminQuery(loadOptions, onExpired)
  const { draft, setDraft, apply, clear, dirty } = state
  const change = (key) => (event) => setDraft({ ...draft, [key]: event.target.value })
  return (
    <form className="admin-panel attendance-filters" onSubmit={apply}>
      <div className="attendance-filter-grid">
        <FormField
          id="filter-from"
          type="date"
          label="Desde"
          min="1970-01-01"
          max={draft.toDate || '9999-12-31'}
          value={draft.fromDate}
          onChange={change('fromDate')}
          disabled={disabled}
        />
        <FormField
          id="filter-to"
          type="date"
          label="Hasta"
          min={draft.fromDate || '1970-01-01'}
          max="9999-12-31"
          value={draft.toDate}
          onChange={change('toDate')}
          disabled={disabled}
        />
        <FormField
          id="filter-code"
          label="Código"
          maxLength={20}
          value={draft.code}
          onChange={change('code')}
          disabled={disabled}
          placeholder="Todos"
        />
        <FormField
          id="filter-name"
          label="Nombre o apellido"
          maxLength={181}
          value={draft.name}
          onChange={change('name')}
          disabled={disabled}
          placeholder="Todos"
        />
        <div className="form-field">
          <label htmlFor="filter-rank">Grado</label>
          <select
            id="filter-rank"
            className="form-input"
            value={draft.rank}
            onChange={change('rank')}
            disabled={disabled}
          >
            <option value="">Todos los grados</option>
            {options.data?.ranks.map((rank) => (
              <option key={rank} value={rank}>
                {rank}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="filter-status">Estado</label>
          <select
            id="filter-status"
            className="form-input"
            value={draft.status}
            onChange={change('status')}
            disabled={disabled}
          >
            <option value="all">Todas las asistencias</option>
            <option value="open">En curso</option>
            <option value="closed">Cerradas</option>
          </select>
        </div>
      </div>
      <div className="attendance-filter-footer">
        <p className="field-hint">
          Días completos de Lima. Incluye guardias que cruzan el periodo.
          {dirty ? ' Hay filtros pendientes de aplicar.' : ''}
        </p>
        <div className="flex gap-2">
          <button type="button" className="secondary-button" onClick={clear} disabled={disabled}>
            Limpiar
          </button>
          <button type="submit" className="return-button" disabled={disabled}>
            Aplicar filtros
          </button>
        </div>
      </div>
      {options.error && (
        <p role="alert" className="form-error">
          No se pudieron cargar los grados.{' '}
          <button type="button" className="underline" onClick={options.retry}>
            Reintentar
          </button>
        </p>
      )}
    </form>
  )
}
