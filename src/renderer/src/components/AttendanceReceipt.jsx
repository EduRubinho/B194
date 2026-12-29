import { formatDate, formatTime, formatServiceTime } from '../utils/dateTime'

export default function AttendanceReceipt({ receipt, onClose }) {
  return (
    <section className="mt-5" aria-label="Confirmación de asistencia">
      <p role="status" className="font-medium text-emerald-800">
        El registro se guardó correctamente.
      </p>
      <p className="mt-4 text-lg font-semibold text-ink">{receipt.user.name}</p>
      <p className="mt-1 text-sm text-muted">Código {receipt.user.code}</p>
      <dl className="profile-list mt-5">
        <div>
          <dt>Fecha</dt>
          <dd>{formatDate(receipt.recordedAt)}</dd>
        </div>
        <div>
          <dt>Hora</dt>
          <dd className="tabular-nums">{formatTime(receipt.recordedAt)}</dd>
        </div>
        {receipt.action === 'exit' && (
          <div>
            <dt>Permanencia de la guardia</dt>
            <dd>{formatServiceTime(receipt.durationMilliseconds)}</dd>
          </div>
        )}
      </dl>
      <p className="mt-5 text-sm leading-relaxed text-muted">
        Tu sesión se cerró. Volverás al inicio automáticamente.
      </p>
      <button type="button" className="return-button mt-6 w-full" onClick={onClose} autoFocus>
        Volver al inicio
      </button>
    </section>
  )
}
