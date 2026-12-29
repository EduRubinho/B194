import { formatServiceTime, formatShortDate, formatTime } from '../../utils/dateTime'

export default function ReportSummary({ data }) {
  const { summary, asOf } = data
  return (
    <div className="report-summary-block">
      <div className="report-summary">
        <div>
          <span>Asistencias</span>
          <strong>{summary.attendanceCount}</strong>
        </div>
        <div>
          <span>Horas en el periodo</span>
          <strong>{formatServiceTime(summary.periodMilliseconds)}</strong>
        </div>
        <div>
          <span>En curso</span>
          <strong>{summary.openCount}</strong>
        </div>
      </div>
      <p className="field-hint">
        Corte: {formatShortDate(asOf)} a las {formatTime(asOf)}, Lima. Las horas del periodo
        recortan cada guardia a las fechas elegidas.
      </p>
    </div>
  )
}
