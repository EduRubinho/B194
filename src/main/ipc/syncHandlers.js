import { AuthError } from '../services/authErrors.js'
import { createSenderValidator } from './trustedSender.js'

export function createSyncHandlers({ getWindow, rendererUrl, syncService }) {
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
    'sync:get-public-status': handler(0, () => syncService.getPublicStatus()),
    'sync:get-settings': handler(0, (owner) => syncService.getSettings(owner)),
    'sync:save-settings': handler(1, (owner, input) => syncService.saveSettings(owner, input)),
    'sync:import-credential': handler(0, (owner) => syncService.importCredential(owner)),
    'sync:remove-credential': handler(0, (owner) => syncService.removeCredential(owner)),
    'sync:pause': handler(0, (owner) => syncService.pause(owner)),
    'sync:run': handler(0, (owner) => syncService.synchronize(owner))
  }
}
