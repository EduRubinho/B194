import { useState } from 'react'
import FormField from '../FormField'
import { AdminDialog } from './AdminCommon'
import { useAdminMutation } from './adminHooks'

export default function UserEditor({
  user,
  resetOnly = false,
  onClose,
  onSaved,
  onExpired,
  onBusyChange
}) {
  const [form, setForm] = useState(() => ({
    names: user?.names ?? '',
    surnames: user?.surnames ?? '',
    code: user?.code ?? '',
    rank: user?.rank ?? '',
    role: user?.role ?? 'BOMBERO',
    active: user?.active ?? true,
    password: '',
    confirmPassword: ''
  }))
  const { busy, error, run } = useAdminMutation(onExpired, onBusyChange)
  const field = (key) => ({
    value: form[key],
    onChange: (event) => setForm((previous) => ({ ...previous, [key]: event.target.value })),
    disabled: busy
  })
  async function submit(event) {
    event.preventDefault()
    const { names, surnames, code, rank, role, active, password, confirmPassword } = form
    const identity = { id: user?.id, expectedUpdatedAt: user?.updatedAt }
    const operation = () =>
      resetOnly
        ? window.adminApi.resetPassword({ ...identity, password, confirmPassword })
        : user
          ? window.adminApi.updateUser({ ...identity, names, surnames, code, rank, role, active })
          : window.adminApi.createUser({
              names,
              surnames,
              code,
              rank,
              role,
              active,
              password,
              confirmPassword
            })
    await run(operation, onSaved)
    setForm((previous) => ({ ...previous, password: '', confirmPassword: '' }))
  }
  return (
    <AdminDialog
      title={resetOnly ? 'Restablecer contraseña' : user ? 'Editar personal' : 'Nuevo integrante'}
      onClose={onClose}
      busy={busy}
    >
      <form className="admin-editor" onSubmit={submit} aria-busy={busy}>
        {error && (
          <p role="alert" className="form-error mb-5">
            {error}
          </p>
        )}
        {resetOnly ? (
          <p className="mb-5 text-sm leading-relaxed text-muted">
            Nueva contraseña para <strong>{user.name}</strong>, código {user.code}. Se cerrarán sus
            sesiones abiertas.
          </p>
        ) : (
          <>
            <div className="form-grid">
              <FormField
                id="person-names"
                label="Nombres"
                required
                maxLength={80}
                autoComplete="off"
                autoFocus
                {...field('names')}
              />
              <FormField
                id="person-surnames"
                label="Apellidos"
                required
                maxLength={100}
                autoComplete="off"
                {...field('surnames')}
              />
              <FormField
                id="person-code"
                label="Código"
                required
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                {...field('code')}
              />
              <FormField
                id="person-rank"
                label="Grado"
                required
                maxLength={60}
                autoComplete="off"
                {...field('rank')}
              />
            </div>
            <div className="form-grid mt-5">
              <div className="form-field">
                <label htmlFor="person-role">Rol del sistema</label>
                <select id="person-role" className="form-input" {...field('role')}>
                  <option value="BOMBERO">Bombero</option>
                  <option value="ADMIN">Administrador</option>
                </select>
                <p className="field-hint">El grado es independiente del rol.</p>
              </div>
              <label className="admin-checkbox">
                <input
                  id="person-active"
                  type="checkbox"
                  checked={form.active}
                  onChange={(event) =>
                    setForm((previous) => ({ ...previous, active: event.target.checked }))
                  }
                  disabled={busy}
                />
                Cuenta activa
              </label>
            </div>
          </>
        )}
        {(!user || resetOnly) && (
          <div className="form-grid mt-5">
            <FormField
              id="person-password"
              label="Contraseña"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              hint="Al menos 12 caracteres."
              required
              autoFocus={resetOnly}
              {...field('password')}
            />
            <FormField
              id="person-confirm"
              label="Confirmar contraseña"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
              {...field('confirmPassword')}
            />
          </div>
        )}
        <div className="admin-form-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className="return-button" disabled={busy}>
            {busy
              ? 'Guardando…'
              : resetOnly
                ? 'Restablecer contraseña'
                : user
                  ? 'Guardar cambios'
                  : 'Crear integrante'}
          </button>
        </div>
      </form>
    </AdminDialog>
  )
}
