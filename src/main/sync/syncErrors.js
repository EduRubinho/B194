export const syncMessages = {
  OFFLINE: 'Sin conexión. Los registros siguen guardados y pendientes en este equipo.',
  NETWORK_ERROR:
    'No se pudo conectar con Google. Los registros continúan pendientes. Reintenta cuando haya conexión.',
  GOOGLE_AUTH: 'Google rechazó la credencial. Revisa o importa nuevamente la cuenta de servicio.',
  GOOGLE_PERMISSION:
    'No hay permiso para escribir. Habilita Sheets API y comparte la hoja como Editor con la cuenta de servicio.',
  GOOGLE_NOT_FOUND:
    'No se encontró la hoja. Revisa el enlace y los permisos de la cuenta de servicio.',
  GOOGLE_QUOTA: 'Google alcanzó su límite temporal. Espera y vuelve a intentar.',
  GOOGLE_UNAVAILABLE: 'Google no está disponible temporalmente. Espera y vuelve a intentar.',
  REMOTE_STRUCTURE:
    'La pestaña de sincronización cambió o contiene UUID duplicados. Revisa su estructura antes de reintentar.',
  REMOTE_LIMIT:
    'La pestaña alcanzó el límite de 100 000 asistencias. Configura otra hoja para continuar.',
  CREDENTIAL_LOCKED: 'No se pudo abrir la credencial en este equipo. Impórtala nuevamente.',
  SYNC_CANCELLED:
    'La sincronización se interrumpió. Los registros sin confirmar continúan pendientes.',
  LOCAL_ERROR:
    'No se pudo confirmar el envío en la base local. Los registros siguen pendientes; reintenta.'
}
export class SyncError extends Error {
  constructor(code, retryable = false) {
    super(syncMessages[code])
    this.name = 'SyncError'
    this.code = code
    this.retryable = retryable
  }
}
export function sanitizeSyncError(error) {
  if (error instanceof SyncError) return error
  if (error?.code === 'CREDENTIAL_LOCKED') return new SyncError('CREDENTIAL_LOCKED')
  const status = Number(error?.response?.status || error?.status)
  if (status === 401 || error?.response?.data?.error === 'invalid_grant')
    return new SyncError('GOOGLE_AUTH')
  if (status === 400) return new SyncError('REMOTE_STRUCTURE')
  if (status === 403) return new SyncError('GOOGLE_PERMISSION')
  if (status === 404) return new SyncError('GOOGLE_NOT_FOUND')
  if (status === 429) return new SyncError('GOOGLE_QUOTA', true)
  if (status >= 500) return new SyncError('GOOGLE_UNAVAILABLE', true)
  return new SyncError('NETWORK_ERROR', true)
}
