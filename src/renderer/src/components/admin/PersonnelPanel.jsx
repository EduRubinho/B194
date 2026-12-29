import { useCallback, useState } from 'react'
import { KeyRound, Pencil, Plus } from 'lucide-react'
import { AdminFeedback, Pager, PaneTitle, QuerySearch } from './AdminCommon'
import { useAdminQuery } from './adminHooks'
import UserEditor from './UserEditor'

export default function PersonnelPanel({ onExpired, onBusyChange }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState(null)
  const load = useCallback(() => window.adminApi.listUsers({ query: filter, page }), [filter, page])
  const query = useAdminQuery(load, onExpired)
  function saved() {
    setEditor(null)
    setNotice('Los cambios del personal se guardaron correctamente.')
    query.retry()
  }
  return (
    <>
      <PaneTitle
        title="Gestión de personal"
        description="Cuentas, grados y permisos de la compañía."
      >
        <button
          type="button"
          className="return-button compact-button"
          onClick={() => setEditor({ user: null })}
        >
          <Plus size={18} aria-hidden="true" />
          Nuevo integrante
        </button>
      </PaneTitle>
      {notice && (
        <p role="status" className="admin-notice">
          {notice}
        </p>
      )}
      <QuerySearch
        value={search}
        onChange={setSearch}
        onSubmit={(event) => {
          event.preventDefault()
          setFilter(search.trim())
          setPage(1)
        }}
      />
      <AdminFeedback query={query} />
      {query.data && (
        <section className="admin-panel">
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla de personal">
            <table className="personnel-table admin-table">
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Personal</th>
                  <th scope="col">Grado</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {query.data.rows.map((user) => (
                  <tr key={user.id}>
                    <td className="font-semibold">{user.code}</td>
                    <td>{user.name}</td>
                    <td>{user.rank}</td>
                    <td>{user.role === 'ADMIN' ? 'Administrador' : 'Bombero'}</td>
                    <td>
                      <span className={`admin-state ${user.active ? 'admin-state-active' : ''}`}>
                        {user.active ? 'Activo' : 'Desactivado'}
                      </span>
                    </td>
                    <td>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="table-action"
                          aria-label={`Editar ${user.code}`}
                          onClick={() => setEditor({ user })}
                        >
                          <Pencil size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="table-action"
                          aria-label={`Restablecer contraseña ${user.code}`}
                          onClick={() => setEditor({ user, resetOnly: true })}
                        >
                          <KeyRound size={17} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!query.data.rows.length && (
            <p className="admin-empty">No se encontró personal con esa búsqueda.</p>
          )}
          <Pager data={query.data} onChange={setPage} />
        </section>
      )}
      {editor && (
        <UserEditor
          {...editor}
          onClose={() => setEditor(null)}
          onSaved={saved}
          onExpired={onExpired}
          onBusyChange={onBusyChange}
        />
      )}
    </>
  )
}
