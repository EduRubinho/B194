import { AuthError } from '../services/authErrors.js'
import { createSenderValidator } from './trustedSender.js'

export function createAuthHandlers({ getWindow, rendererUrl, authService }) {
  const validateSender = createSenderValidator({ getWindow, rendererUrl })
  function handler(channel, argCount, action) {
    return async (event, ...args) => {
      validateSender(event)
      if (args.length !== argCount) throw new Error('Operación no permitida.')
      try {
        const data = await action(event.sender.id, ...args)
        validateSender(event)
        return { ok: true, data }
      } catch (error) {
        if (error instanceof AuthError) {
          return { ok: false, code: error.code, error: error.message, field: error.field }
        }
        console.error('Error en operación de autenticación:', channel, error.code ?? error.name)
        return {
          ok: false,
          code: 'INTERNAL_ERROR',
          error: 'No se pudo completar la operación. Intenta nuevamente.'
        }
      }
    }
  }
  return {
    'auth:get-setup-status': handler('status', 0, () => authService.getSetupStatus()),
    'auth:setup': handler('setup', 1, (_owner, input) => authService.setupInitialAdmin(input)),
    'auth:login': handler('login', 1, (owner, input) => authService.login(owner, input)),
    'auth:get-session': handler('session', 0, (owner) => authService.getSession(owner)),
    'auth:get-admin-session': handler('admin-session', 0, (owner) =>
      authService.getAdminSession(owner)
    ),
    'auth:logout': handler('logout', 0, (owner) => {
      authService.logout(owner)
      return null
    })
  }
}
