import { LogIn, LogOut, Users } from 'lucide-react'

export default function AttendanceSummary({ presentCount, entriesToday, exitsToday }) {
  return (
    <section aria-label="Resumen de asistencia" className="attendance-summary">
      <div className="summary-item summary-present">
        <div className="flex items-center gap-2 text-sm font-medium text-muted">
          <Users size={17} aria-hidden="true" />
          <h2>Bomberos presentes</h2>
        </div>
        <p className="summary-number text-institutional">{presentCount}</p>
        <p className="text-xs text-muted">Actualmente en compañía</p>
      </div>
      <div className="summary-item">
        <div className="flex items-center gap-2 text-sm font-medium text-muted">
          <LogIn size={17} aria-hidden="true" />
          <h2>Ingresos de hoy</h2>
        </div>
        <p className="summary-number">{entriesToday}</p>
        <p className="text-xs text-muted">Entradas registradas</p>
      </div>
      <div className="summary-item">
        <div className="flex items-center gap-2 text-sm font-medium text-muted">
          <LogOut size={17} aria-hidden="true" />
          <h2>Salidas de hoy</h2>
        </div>
        <p className="summary-number">{exitsToday}</p>
        <p className="text-xs text-muted">Salidas registradas</p>
      </div>
    </section>
  )
}
