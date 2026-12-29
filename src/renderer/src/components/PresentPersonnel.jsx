import { UsersRound } from 'lucide-react'
import { formatDuration, formatTime } from '../utils/dateTime'

export default function PresentPersonnel({ personnel, now, status = 'ready' }) {
  return (
    <section
      aria-labelledby="personnel-title"
      className="personnel-panel"
      aria-busy={status === 'loading'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
        <div>
          <h2 id="personnel-title" className="text-base font-semibold text-ink">
            Personal presente
          </h2>
          <p className="mt-1 text-sm text-muted">Permanencia actual en la compañía</p>
        </div>
        <span className="count-badge">
          {status === 'ready' ? `${personnel.length} presentes` : '—'}
        </span>
      </div>

      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Tabla de personal presente"
      >
        <table className="personnel-table">
          <caption className="sr-only">
            Código, grado, nombres, hora de ingreso y tiempo de permanencia del personal presente
          </caption>
          <thead>
            <tr>
              <th scope="col">Código</th>
              <th scope="col">Grado</th>
              <th scope="col">Nombres</th>
              <th scope="col">Ingreso</th>
              <th scope="col" className="text-right">
                Permanencia
              </th>
            </tr>
          </thead>
          <tbody>
            {personnel.map((person) => (
              <tr key={person.id}>
                <td className="font-semibold">{person.code}</td>
                <td>{person.rank}</td>
                <td className="font-medium">{person.name}</td>
                <td className="tabular-nums">{formatTime(person.enteredAt)}</td>
                <td className="text-right tabular-nums">{formatDuration(person.enteredAt, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {status === 'ready' && personnel.length === 0 && (
        <div className="empty-personnel">
          <div className="empty-icon">
            <UsersRound size={28} strokeWidth={1.6} aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-ink">No hay personal en compañía</h3>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Las personas con una entrada abierta aparecerán aquí hasta registrar su salida.
          </p>
        </div>
      )}

      {status !== 'ready' && (
        <div className="empty-personnel" role="status">
          <h3 className="text-base font-semibold text-ink">
            {status === 'loading' ? 'Consultando asistencia…' : 'Datos no disponibles'}
          </h3>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            {status === 'loading'
              ? 'Cargando los registros guardados en este equipo.'
              : 'Reintenta la consulta para ver el personal presente.'}
          </p>
        </div>
      )}

      <div className="border-t border-line px-6 py-3.5 text-xs text-muted">
        Horarios de Lima, Perú (UTC−5)
      </div>
    </section>
  )
}
