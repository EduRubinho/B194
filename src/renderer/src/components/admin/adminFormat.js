import { formatShortDate, formatTime } from '../../utils/dateTime'
const actions = {
  CREAR_ADMIN_INICIAL: 'Primer administrador creado',
  CREAR_USUARIO: 'Integrante creado',
  EDITAR_USUARIO: 'Personal actualizado',
  RESTABLECER_CONTRASENA: 'Contraseña restablecida',
  REGISTRAR_ENTRADA: 'Entrada registrada',
  REGISTRAR_SALIDA: 'Salida registrada',
  CORREGIR_ASISTENCIA: 'Asistencia corregida',
  EDITAR_CONFIGURACION: 'Configuración actualizada',
  CONFIGURAR_SINCRONIZACION: 'Sincronización configurada',
  IMPORTAR_CREDENCIAL_GOOGLE: 'Credencial Google importada',
  QUITAR_CREDENCIAL_GOOGLE: 'Credencial Google retirada',
  SINCRONIZAR_ASISTENCIAS: 'Asistencias sincronizadas',
  EXPORTAR_REPORTE: 'Reporte Excel exportado',
  CREAR_COPIA_SEGURIDAD: 'Copia de seguridad creada'
}
export const actionLabel = (action) => actions[action] ?? action
export const entityLabel = (entity) =>
  ({
    usuarios: 'Personal',
    asistencias: 'Asistencia',
    configuracion: 'Configuración',
    reportes: 'Reporte'
  })[entity] ?? entity
export function auditDetails(value) {
  if (!value || typeof value !== 'object') return [['Detalle', String(value ?? 'Sin datos')]]
  const labels = {
    spreadsheetId: 'Hoja de destino',
    enabled: 'Automática activa',
    email: 'Cuenta de servicio',
    sent: 'Enviadas',
    acknowledged: 'Confirmadas',
    pending: 'Pendientes',
    automatic: 'Automática',
    removed: 'Retirada',
    attendanceCount: 'Asistencias',
    userCount: 'Integrantes',
    fromDate: 'Desde',
    toDate: 'Hasta',
    status: 'Estado',
    query: 'Búsqueda general',
    code: 'Código',
    rank: 'Grado',
    names: 'Nombres',
    surnames: 'Apellidos',
    name: 'Nombre',
    role: 'Rol',
    active: 'Activo',
    updatedAt: 'Actualizado',
    enteredAt: 'Ingreso',
    exitedAt: 'Salida',
    entrada_en: 'Ingreso',
    salida_en: 'Salida',
    createdAt: 'Fecha',
    number: 'Número',
    filename: 'Archivo',
    restablecida: 'Contraseña restablecida'
  }
  const dates = ['updatedAt', 'enteredAt', 'exitedAt', 'entrada_en', 'salida_en', 'createdAt']
  return Object.entries(value)
    .filter(([key]) => !['id', 'userId', 'usuario_id', 'reason'].includes(key))
    .map(([key, item]) => {
      let display =
        item === null
          ? 'Sin salida'
          : typeof item === 'boolean'
            ? item
              ? 'Sí'
              : 'No'
            : typeof item === 'object'
              ? JSON.stringify(item)
              : String(item)
      if (dates.includes(key) && typeof item === 'number')
        display = `${formatShortDate(item)} ${formatTime(item)}`
      if (key === 'status')
        display = { all: 'Todas', open: 'En curso', closed: 'Cerradas' }[item] ?? display
      if (key === 'role') display = item === 'ADMIN' ? 'Administrador' : 'Bombero'
      return [labels[key] ?? key, display]
    })
}
