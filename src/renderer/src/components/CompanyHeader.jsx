import companyEmblem from '../../../../resources/company-emblem.png'
import { formatDate, formatTime } from '../utils/dateTime'

export default function CompanyHeader({ now, company }) {
  return (
    <header className="company-header">
      <div className="page-width flex flex-wrap items-center justify-between gap-5 py-5">
        <div className="flex items-center gap-3.5">
          <img
            className="company-symbol"
            src={companyEmblem}
            alt="Escudo del Cuerpo General de Bomberos Voluntarios del Perú"
            width="52"
            height="56"
            draggable="false"
          />
          <div>
            <p className="text-lg font-bold tracking-tight text-ink">
              {company?.name ?? 'Compañía de bomberos'}
              {company?.number ? ` N.° ${company.number}` : ''}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              Cuerpo General de Bomberos Voluntarios del Perú
            </p>
          </div>
        </div>

        <div className="company-clock">
          <div className="flex items-baseline justify-end gap-2.5">
            <time dateTime={now.toISOString()} className="clock-digits">
              {formatTime(now)}
            </time>
            <span className="text-xs font-medium text-muted">Lima, Perú</span>
          </div>
          <p className="mt-1 text-sm text-muted first-letter:uppercase">{formatDate(now)}</p>
        </div>
      </div>
    </header>
  )
}
