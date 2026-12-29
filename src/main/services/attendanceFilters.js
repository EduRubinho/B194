import { validateObject, validateText } from './authValidation.js'
import { adminError } from './adminValidation.js'

export const normalizeSearch = (value) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-PE')

function dateBoundary(value, field) {
  if (!value) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1970)
    adminError('VALIDATION_ERROR', 'Usa una fecha válida desde 1970.', field)
  const midnight = Date.parse(value + 'T00:00:00.000Z')
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== value)
    adminError('VALIDATION_ERROR', 'Revisa la fecha indicada.', field)
  return midnight + 5 * 3600000
}
export function validateAttendanceFilters(input, paginated = true) {
  const keys = ['fromDate', 'toDate', 'code', 'name', 'rank', 'status', 'query']
  validateObject(input, paginated ? [...keys, 'page'] : keys)
  const filters = {}
  for (const [key, max] of [
    ['fromDate', 10],
    ['toDate', 10],
    ['code', 20],
    ['name', 181],
    ['rank', 60],
    ['query', 80]
  ]) {
    filters[key] =
      input[key] === undefined || input[key] === ''
        ? ''
        : validateText(input[key], key, 'el filtro', max)
  }
  filters.status = input.status ?? 'all'
  if (!['all', 'open', 'closed'].includes(filters.status))
    adminError('VALIDATION_ERROR', 'Selecciona un estado válido.', 'status')
  const start = dateBoundary(filters.fromDate, 'fromDate') ?? 0
  const end = filters.toDate
    ? dateBoundary(filters.toDate, 'toDate') + 86400000
    : Number.MAX_SAFE_INTEGER
  if (start >= end)
    adminError(
      'VALIDATION_ERROR',
      'La fecha inicial debe ser anterior o igual a la final.',
      'fromDate'
    )
  const page = input.page ?? 1
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000)
    adminError('VALIDATION_ERROR', 'Página no válida.')
  return { filters, start, end, page }
}
