import { usePollingQuery } from './usePollingQuery'

const loadDashboard = () => window.attendanceApi.getDashboardSummary()

export function useDashboardSummary() {
  const { status, data, error, retry } = usePollingQuery(loadDashboard, {
    errorMessage: 'No se pudo consultar la asistencia. Intenta nuevamente.'
  })
  return { status, summary: data, error, retry }
}
