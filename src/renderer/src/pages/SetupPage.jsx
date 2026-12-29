import { useRef, useState } from 'react'
import { CheckCircle2, ShieldCheck } from 'lucide-react'
import CompanyHeader from '../components/CompanyHeader'
import FormField from '../components/FormField'
import { useClock } from '../hooks/useClock'

const emptyForm = { names: '', surnames: '', code: '', rank: '', password: '', confirmPassword: '' }

export default function SetupPage({ onComplete }) {
  const now = useClock()
  const formRef = useRef(null)
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [createdUser, setCreatedUser] = useState(null)

  function field(name) {
    return {
      value: form[name],
      onChange: (event) => setForm((previous) => ({ ...previous, [name]: event.target.value })),
      error: error?.field === name ? error.message : null,
      disabled: busy
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const response = await window.authApi.setupInitialAdmin(form)
      setForm((previous) => ({ ...previous, password: '', confirmPassword: '' }))
      if (!response.ok) {
        if (response.code === 'SETUP_COMPLETE') {
          onComplete()
          return
        }
        setError({ message: response.error, field: response.field })
        if (response.field)
          window.requestAnimationFrame(() =>
            formRef.current?.querySelector(`[name="${response.field}"]`)?.focus()
          )
        return
      }
      setForm(emptyForm)
      setCreatedUser(response.data)
    } catch {
      setForm((previous) => ({ ...previous, password: '', confirmPassword: '' }))
      setError({ message: 'No se pudo crear la cuenta. Intenta nuevamente.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-shell">
      <CompanyHeader now={now} />
      <main className="setup-main">
        <section className="setup-panel" aria-labelledby="setup-title">
          {createdUser ? (
            <div className="setup-success" role="status">
              <CheckCircle2 size={40} className="text-emerald-700" aria-hidden="true" />
              <h1 id="setup-title" className="mt-5 text-2xl font-bold text-ink">
                Administrador creado
              </h1>
              <p className="mt-3 leading-relaxed text-muted">
                La cuenta de {createdUser.name} está lista.
              </p>
              <dl className="profile-list mt-6">
                <div>
                  <dt>Código de acceso</dt>
                  <dd>{createdUser.code}</dd>
                </div>
                <div>
                  <dt>Rol del sistema</dt>
                  <dd>Administrador</dd>
                </div>
              </dl>
              <p className="mt-5 text-sm leading-relaxed text-muted">
                Conserva tu código y contraseña. Podrás iniciar sesión desde Administración o
                Asistencia.
              </p>
              <button
                type="button"
                className="return-button mt-7 w-full"
                onClick={onComplete}
                autoFocus
              >
                Ir al inicio
              </button>
            </div>
          ) : (
            <>
              <div className="setup-intro">
                <div className="dialog-symbol">
                  <ShieldCheck size={25} aria-hidden="true" />
                </div>
                <h1 id="setup-title" className="mt-4 text-2xl font-bold tracking-tight text-ink">
                  Crear primer administrador
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Configura la cuenta que administrará al personal de la compañía.
                </p>
              </div>
              <form ref={formRef} onSubmit={submit} className="setup-form" aria-busy={busy}>
                {error && (
                  <p role="alert" className="form-error">
                    {error.message}
                  </p>
                )}
                <div className="form-grid">
                  <FormField
                    id="setup-names"
                    name="names"
                    label="Nombres"
                    autoComplete="given-name"
                    maxLength={80}
                    required
                    autoFocus
                    {...field('names')}
                  />
                  <FormField
                    id="setup-surnames"
                    name="surnames"
                    label="Apellidos"
                    autoComplete="family-name"
                    maxLength={100}
                    required
                    {...field('surnames')}
                  />
                  <FormField
                    id="setup-code"
                    name="code"
                    label="Código de bombero"
                    autoComplete="username"
                    maxLength={20}
                    autoCapitalize="characters"
                    spellCheck={false}
                    hint="Usarás este código para ingresar."
                    required
                    {...field('code')}
                  />
                  <FormField
                    id="setup-rank"
                    name="rank"
                    label="Grado"
                    autoComplete="off"
                    maxLength={60}
                    required
                    {...field('rank')}
                  />
                </div>
                <div className="form-grid mt-5">
                  <FormField
                    id="setup-password"
                    name="password"
                    label="Contraseña"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    hint="Usa una frase de al menos 12 caracteres."
                    required
                    {...field('password')}
                  />
                  <FormField
                    id="setup-confirm"
                    name="confirmPassword"
                    label="Confirmar contraseña"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    required
                    {...field('confirmPassword')}
                  />
                </div>
                <p className="setup-role-note">
                  Esta cuenta tendrá el rol de Administrador. El grado del bombero es independiente
                  de los permisos del sistema.
                </p>
                <button type="submit" className="return-button w-full" disabled={busy}>
                  {busy ? 'Creando administrador…' : 'Crear administrador'}
                </button>
              </form>
            </>
          )}
        </section>
        <p className="mt-5 text-center text-xs leading-relaxed text-muted">
          Esta configuración se realiza una sola vez en este equipo.
        </p>
      </main>
    </div>
  )
}
