import { open, rm } from 'node:fs/promises'
import { basename } from 'node:path'
import { createAttendanceReportRepository } from '../repositories/attendanceReportRepository.js'
import { createAdminRepository } from '../repositories/adminRepository.js'
import { validateAttendanceFilters } from './attendanceFilters.js'
import { buildAttendanceWorkbook } from './attendanceWorkbook.js'
import { adminError } from './adminValidation.js'

export const MAX_EXPORT_ROWS = 50000
export function createReportService({ database, authService, selectFile, clock = Date.now }) {
  const reports = createAttendanceReportRepository(database)
  const records = createAdminRepository(database)
  let busy = false
  function capture(ownerId) {
    const { user } = authService.getAdminSession(ownerId)
    return { user, generation: authService.getSessionGeneration(ownerId) }
  }
  function authorize(ownerId, initial) {
    const current = capture(ownerId)
    if (
      initial &&
      (current.user.id !== initial.user.id || current.generation !== initial.generation)
    )
      adminError('AUTH_CANCELLED', 'La sesión cambió. Ingresa nuevamente para exportar.')
    return current.user
  }
  function now() {
    const value = clock()
    if (!Number.isSafeInteger(value) || value < 0 || value > 8640000000000000)
      adminError('CLOCK_ERROR', 'Revisa la hora del equipo.')
    return value
  }
  function checkLimit(criteria, asOf) {
    if (reports.count(criteria, asOf) > MAX_EXPORT_ROWS)
      adminError(
        'REPORT_TOO_LARGE',
        'El reporte supera las 50 000 asistencias. Reduce el periodo o aplica más filtros.'
      )
  }
  const preview = database.transaction((owner, input) => {
    authorize(owner)
    return reports.snapshot(validateAttendanceFilters(input), now(), 'people')
  })
  const snapshot = database.transaction((owner, initial, criteria) => {
    const actor = authorize(owner, initial)
    const asOf = now()
    checkLimit(criteria, asOf)
    return { ...reports.snapshot(criteria, asOf, 'all'), company: records.getSettings(), actor }
  })
  return {
    getFilterOptions(owner) {
      authorize(owner)
      return reports.getFilterOptions()
    },
    getPreview: (owner, input) => preview(owner, input),
    async exportExcel(owner, input) {
      const initial = capture(owner)
      const criteria = validateAttendanceFilters(input, false)
      checkLimit(criteria, now())
      if (busy) adminError('BUSY', 'Ya hay una exportación en proceso.')
      busy = true
      let createdPath = null
      let completed = false
      try {
        const selected = await selectFile()
        authorize(owner, initial)
        if (selected.canceled || !selected.filePath) return { canceled: true }
        const destination = /\.xlsx$/i.test(selected.filePath)
          ? selected.filePath
          : selected.filePath + '.xlsx'
        const data = snapshot(owner, initial, criteria)
        const verify = () => authorize(owner, initial)
        const workbook = await buildAttendanceWorkbook(data, verify)
        const buffer = await workbook.xlsx.writeBuffer()
        verify()
        let handle
        try {
          handle = await open(destination, 'wx', 0o600)
        } catch (error) {
          if (error.code === 'EEXIST')
            adminError(
              'FILE_EXISTS',
              'Este archivo ya existe. Elige un nombre nuevo para conservarlo.'
            )
          throw error
        }
        createdPath = destination
        try {
          await handle.writeFile(buffer)
          await handle.sync()
        } finally {
          await handle.close()
        }
        verify()
        database
          .transaction(() => {
            verify()
            records.audit(
              initial.user.id,
              'EXPORTAR_REPORTE',
              'reportes',
              'excel',
              null,
              {
                filename: basename(destination),
                createdAt: data.asOf,
                attendanceCount: data.summary.attendanceCount,
                userCount: data.summary.userCount,
                ...data.filters
              },
              now()
            )
          })
          .immediate()
        completed = true
        return {
          canceled: false,
          filename: basename(destination),
          createdAt: data.asOf,
          attendanceCount: data.summary.attendanceCount,
          userCount: data.summary.userCount
        }
      } finally {
        busy = false
        if (createdPath && !completed) await rm(createdPath, { force: true })
      }
    }
  }
}
