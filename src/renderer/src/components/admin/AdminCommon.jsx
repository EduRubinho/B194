import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

export function AdminFeedback({ query }) {
  if (query.error)
    return (
      <div role="alert" className="data-error">
        <p>{query.error}</p>
        <button type="button" onClick={query.retry}>
          Reintentar
        </button>
      </div>
    )
  if (!query.data)
    return (
      <p role="status" className="admin-loading">
        Consultando datos…
      </p>
    )
  return null
}
export function Pager({ data, onChange }) {
  if (!data) return null
  const from = data.total ? (data.page - 1) * data.pageSize + 1 : 0
  const to = Math.min(data.page * data.pageSize, data.total)
  return (
    <div className="admin-pager">
      <p>
        {from}–{to} de {data.total} registros
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Página anterior"
          disabled={data.page <= 1}
          onClick={() => onChange(data.page - 1)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span>Página {data.page}</span>
        <button
          type="button"
          aria-label="Página siguiente"
          disabled={to >= data.total}
          onClick={() => onChange(data.page + 1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
export function AdminDialog({ title, children, onClose, busy = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="availability-dialog admin-dialog"
      aria-labelledby="admin-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="admin-dialog-heading">
        <h2 id="admin-dialog-title">{title}</h2>
        <button
          type="button"
          className="close-dialog"
          aria-label="Cerrar formulario"
          onClick={onClose}
          disabled={busy}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function QuerySearch({ value, onChange, onSubmit, placeholder = 'Código o nombre' }) {
  return (
    <form className="admin-search" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="admin-search-input">
        Buscar por código o nombre
      </label>
      <input
        id="admin-search-input"
        className="form-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={80}
        placeholder={placeholder}
      />
      <button className="secondary-button" type="submit">
        Buscar
      </button>
    </form>
  )
}
export function PaneTitle({ title, description, children }) {
  return (
    <div className="admin-pane-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  )
}
