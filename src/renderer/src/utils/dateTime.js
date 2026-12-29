export const COMPANY_TIME_ZONE = 'America/Lima'

const timeFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: COMPANY_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
})

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: COMPANY_TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric'
})

export function formatTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : timeFormatter.format(date)
}

export function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date)
}

const shortDateFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: COMPANY_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric'
})
export function formatShortDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : shortDateFormatter.format(date)
}

// La diferencia usa instantes completos; una guardia puede cruzar la medianoche.
export function formatDuration(enteredAt, now) {
  const elapsed = new Date(now).getTime() - new Date(enteredAt).getTime()
  return formatServiceTime(elapsed)
}

export function formatServiceTime(elapsed) {
  if (!Number.isFinite(elapsed)) return '—'

  const totalMinutes = Math.floor(Math.max(0, elapsed) / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return `${hours} h ${String(minutes).padStart(2, '0')} min`
}
