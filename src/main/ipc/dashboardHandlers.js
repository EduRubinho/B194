import { createSenderValidator } from './trustedSender.js'

export const DASHBOARD_CHANNEL = 'dashboard:get-summary'

export function createDashboardHandler({ getWindow, rendererUrl, dashboardRepository }) {
  const validateSender = createSenderValidator({ getWindow, rendererUrl })
  return (event, ...args) => {
    validateSender(event)
    if (args.length !== 0) throw new Error('Operación no permitida.')
    // Este resumen es público por diseño. No exponer consultas SQL, rutas ni hashes.
    try {
      return { ok: true, data: dashboardRepository.getSummary() }
    } catch (error) {
      console.error('No se pudo consultar el resumen local:', error)
      return { ok: false, error: 'No se pudo consultar la asistencia. Intenta nuevamente.' }
    }
  }
}
