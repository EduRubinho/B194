import { AuthError } from '../services/authErrors.js'
import { AttendanceError } from '../services/attendanceErrors.js'
import { createSenderValidator } from './trustedSender.js'

export function createAttendanceHandlers({ getWindow, rendererUrl, attendanceService }) {
  const validateSender = createSenderValidator({ getWindow, rendererUrl })
  function handler(argCount, action) {
    return (event, ...args) => {
      validateSender(event)
      if (args.length !== argCount) throw new Error('Operación no permitida.')
      try {
        return { ok: true, data: action(event.sender.id, ...args) }
      } catch (error) {
        if (error instanceof AuthError || error instanceof AttendanceError) {
          return { ok: false, code: error.code, error: error.message }
        }
        console.error('Error en operación de asistencia:', error.code ?? error.name)
        return {
          ok: false,
          code: 'INTERNAL_ERROR',
          error: 'No se pudo guardar o consultar la asistencia. Intenta nuevamente.'
        }
      }
    }
  }
  return {
    'attendance:get-my-summary': handler(0, (owner) => attendanceService.getMySummary(owner)),
    'attendance:register-entry': handler(0, (owner) => attendanceService.registerEntry(owner)),
    'attendance:register-exit': handler(1, (owner, id) => attendanceService.registerExit(owner, id))
  }
}
