import { AuthError } from '../services/authErrors.js'
import { createSenderValidator } from './trustedSender.js'

export function createReportHandlers({ getWindow, rendererUrl, reportService }) {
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
    'reports:get-filter-options': handler(0, (owner) => reportService.getFilterOptions(owner)),
    'reports:get-preview': handler(1, (owner, input) => reportService.getPreview(owner, input)),
    'reports:export-excel': handler(1, (owner, input) => reportService.exportExcel(owner, input))
  }
}
