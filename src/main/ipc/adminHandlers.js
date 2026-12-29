import { AuthError } from '../services/authErrors.js'
import { createSenderValidator } from './trustedSender.js'

export function createAdminHandlers({ getWindow, rendererUrl, adminService, backupService }) {
  const validateSender = createSenderValidator({ getWindow, rendererUrl })
  function handler(argCount, action) {
    return async (event, ...args) => {
      validateSender(event)
      if (args.length !== argCount) throw new Error('Operación no permitida.')
      try {
        return { ok: true, data: await action(event.sender.id, ...args) }
      } catch (error) {
        if (error instanceof AuthError)
          return { ok: false, code: error.code, error: error.message, field: error.field }
        console.error('Error administrativo:', error.code ?? error.name)
        return {
          ok: false,
          code: 'INTERNAL_ERROR',
          error: 'No se pudo completar la operación. Intenta nuevamente.'
        }
      }
    }
  }
  return {
    'admin:get-overview': handler(0, (owner) => adminService.getOverview(owner)),
    'admin:list-users': handler(1, (owner, input) => adminService.listUsers(owner, input)),
    'admin:create-user': handler(1, (owner, input) => adminService.createUser(owner, input)),
    'admin:update-user': handler(1, (owner, input) => adminService.updateUser(owner, input)),
    'admin:reset-password': handler(1, (owner, input) => adminService.resetPassword(owner, input)),
    'admin:list-attendance': handler(1, (owner, input) =>
      adminService.listAttendance(owner, input)
    ),
    'admin:correct-attendance': handler(1, (owner, input) =>
      adminService.correctAttendance(owner, input)
    ),
    'admin:list-audit': handler(1, (owner, input) => adminService.listAudit(owner, input)),
    'admin:get-settings': handler(0, (owner) => adminService.getSettings(owner)),
    'admin:save-settings': handler(1, (owner, input) => adminService.saveSettings(owner, input)),
    'admin:create-backup': handler(0, (owner) => backupService.createBackup(owner))
  }
}
