import { randomUUID } from 'node:crypto'
import { createAttendanceRepository } from '../repositories/attendanceRepository.js'
import { getLimaDayRange } from '../repositories/dashboardRepository.js'
import { AttendanceError } from './attendanceErrors.js'

export function createAttendanceService({ database, authService, clock = Date.now }) {
  const records = createAttendanceRepository(database)

  function timestamp() {
    const now = clock()
    if (!Number.isSafeInteger(now) || now < 0)
      throw new AttendanceError(
        'CLOCK_ERROR',
        'No se pudo validar la hora del equipo. Revisa el reloj con el administrador.'
      )
    return now
  }

  function checkClock(now, previous) {
    if (previous !== null && now < previous) {
      throw new AttendanceError(
        'CLOCK_ERROR',
        'La hora del equipo es anterior a tu último registro. Revisa el reloj con el administrador.'
      )
    }
  }

  const readSummary = database.transaction((ownerId) => {
    const { user } = authService.requireSession(ownerId, 'attendance')
    const now = timestamp()
    const { start, end } = getLimaDayRange(now)
    return records.getSummary(user.id, now, start, end)
  })

  // Autorización, reloj, cambio y auditoría se comprueban bajo el mismo bloqueo de escritura.
  const enter = database.transaction((ownerId) => {
    const { user } = authService.requireSession(ownerId, 'attendance')
    const now = timestamp()
    if (records.findOpen(user.id)) {
      throw new AttendanceError(
        'ALREADY_PRESENT',
        'Ya tienes una entrada abierta. Actualiza tu estado para registrar la salida.'
      )
    }
    checkClock(now, records.getLastExitAt(user.id))
    const attendanceId = randomUUID()
    records.insertEntry({ attendanceId, userId: user.id, now })
    records.audit(
      user.id,
      'REGISTRAR_ENTRADA',
      attendanceId,
      null,
      { usuario_id: user.id, entrada_en: now, salida_en: null },
      now
    )
    return {
      action: 'entry',
      attendanceId,
      enteredAt: now,
      recordedAt: now,
      user: { code: user.code, name: user.name }
    }
  })

  const exit = database.transaction((ownerId, expectedAttendanceId) => {
    const { user } = authService.requireSession(ownerId, 'attendance')
    if (
      typeof expectedAttendanceId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expectedAttendanceId)
    ) {
      throw new AttendanceError(
        'VALIDATION_ERROR',
        'El registro de entrada no es válido. Actualiza tu estado.'
      )
    }
    const now = timestamp()
    const open = records.findOpen(user.id)
    if (!open)
      throw new AttendanceError(
        'NO_OPEN_ATTENDANCE',
        'No hay una entrada abierta para registrar la salida.'
      )
    if (open.id !== expectedAttendanceId)
      throw new AttendanceError(
        'STATE_CHANGED',
        'Tu asistencia cambió. Actualiza tu estado antes de registrar la salida.'
      )
    checkClock(now, open.enteredAt)
    checkClock(now, records.getLastExitAt(user.id))
    const changed = records.closeAttendance({ attendanceId: open.id, userId: user.id, now })
    if (changed !== 1)
      throw new AttendanceError(
        'STATE_CHANGED',
        'Tu asistencia cambió. Actualiza tu estado antes de registrar la salida.'
      )
    records.audit(
      user.id,
      'REGISTRAR_SALIDA',
      open.id,
      { usuario_id: user.id, entrada_en: open.enteredAt, salida_en: null },
      { usuario_id: user.id, entrada_en: open.enteredAt, salida_en: now },
      now
    )
    return {
      action: 'exit',
      attendanceId: open.id,
      enteredAt: open.enteredAt,
      exitedAt: now,
      recordedAt: now,
      durationMilliseconds: now - open.enteredAt,
      user: { code: user.code, name: user.name }
    }
  })

  return {
    getMySummary: (ownerId) => readSummary(ownerId),
    registerEntry(ownerId) {
      const receipt = enter.immediate(ownerId)
      authService.logout(ownerId)
      return receipt
    },
    registerExit(ownerId, expectedAttendanceId) {
      const receipt = exit.immediate(ownerId, expectedAttendanceId)
      authService.logout(ownerId)
      return receipt
    }
  }
}
