import bcrypt from 'bcryptjs'
import { validateAttendanceFilters } from './attendanceFilters.js'
import { createAttendanceReportRepository } from '../repositories/attendanceReportRepository.js'
import { randomUUID } from 'node:crypto'
import { createAdminRepository } from '../repositories/adminRepository.js'
import { createDashboardRepository } from '../repositories/dashboardRepository.js'
import {
  adminError,
  validateList,
  validateUser,
  validateReset,
  validateCorrection,
  validateSettings
} from './adminValidation.js'

export function createAdminService({
  database,
  authService,
  clock = Date.now,
  passwordRounds = 12
}) {
  const records = createAdminRepository(database)
  const reports = createAttendanceReportRepository(database)
  const dashboard = createDashboardRepository(database)
  const busyOwners = new Set()

  function capture(ownerId) {
    const { user } = authService.getAdminSession(ownerId)
    return { actorId: user.id, generation: authService.getSessionGeneration(ownerId) }
  }
  function authorize(ownerId, original = null) {
    const actor = capture(ownerId)
    if (
      original &&
      (actor.actorId !== original.actorId || actor.generation !== original.generation)
    ) {
      adminError('AUTH_CANCELLED', 'La sesión cambió. Ingresa nuevamente antes de guardar.')
    }
    return actor.actorId
  }
  function now() {
    const value = clock()
    if (!Number.isSafeInteger(value) || value < 0)
      adminError('CLOCK_ERROR', 'Revisa la hora del equipo.')
    return value
  }
  function checkVersion(record, expected) {
    if (!record) adminError('NOT_FOUND', 'El registro ya no está disponible.')
    if (record.updatedAt !== expected)
      adminError(
        'CONFLICT',
        'El registro cambió. Cierra el formulario y vuelve a abrirlo para revisar los datos actuales.'
      )
  }
  function checkCode(code, id = null) {
    const owner = records.codeOwner(code)
    if (owner && owner !== id)
      adminError('DUPLICATE_CODE', 'Este código ya está registrado.', 'code')
  }
  async function hashOperation(ownerId, operation) {
    if (busyOwners.has(ownerId)) adminError('BUSY', 'Espera a que termine la operación anterior.')
    busyOwners.add(ownerId)
    try {
      return await operation()
    } finally {
      busyOwners.delete(ownerId)
    }
  }
  const read = (action) =>
    database.transaction((ownerId, ...args) => {
      authorize(ownerId)
      return action(...args)
    })
  const overview = read(() => ({
    ...records.getUserCounts(),
    attendance: dashboard.getSummary(now()),
    company: records.getSettings(),
    recentAudit: records.listAudit(1).rows.slice(0, 5)
  }))
  const listUsers = read((input) => {
    const { query, page } = validateList(input)
    return records.listUsers(query, page)
  })
  const listAttendance = read((input) => {
    return reports.snapshot(validateAttendanceFilters(input), now())
  })
  const listAudit = read((input) => {
    const { page } = validateList(input)
    return records.listAudit(page)
  })
  const settings = read(() => records.getSettings())

  const create = database.transaction((ownerId, original, profile, hash) => {
    const actorId = authorize(ownerId, original)
    checkCode(profile.code)
    const id = randomUUID()
    const timestamp = now()
    records.insertUser({ ...profile, id, hash, now: timestamp })
    const user = records.getUser(id)
    records.audit(actorId, 'CREAR_USUARIO', 'usuarios', id, null, user, timestamp)
    return { user, sessionRevoked: false }
  })
  const update = database.transaction((ownerId, profile) => {
    const actorId = authorize(ownerId)
    const before = records.getUser(profile.id)
    checkVersion(before, profile.expectedUpdatedAt)
    checkCode(profile.code, profile.id)
    if (
      before.active &&
      before.role === 'ADMIN' &&
      (!profile.active || profile.role !== 'ADMIN') &&
      records.countActiveAdmins() <= 1
    ) {
      adminError('LAST_ADMIN', 'Debe permanecer al menos un administrador activo.')
    }
    if (!profile.active && before.active && records.hasOpenAttendance(before.id)) {
      adminError(
        'OPEN_ATTENDANCE',
        'Registra o corrige la salida antes de desactivar a esta persona.'
      )
    }
    const timestamp = now()
    records.updateUser({ ...profile, updatedAt: Math.max(timestamp, before.updatedAt + 1) })
    const user = records.getUser(profile.id)
    records.audit(actorId, 'EDITAR_USUARIO', 'usuarios', profile.id, before, user, timestamp)
    return { user, sessionRevoked: actorId === profile.id }
  })
  const reset = database.transaction((ownerId, original, input, hash) => {
    const actorId = authorize(ownerId, original)
    const before = records.getUser(input.id)
    checkVersion(before, input.expectedUpdatedAt)
    const timestamp = now()
    records.resetPassword(input.id, hash, Math.max(timestamp, before.updatedAt + 1))
    records.audit(
      actorId,
      'RESTABLECER_CONTRASENA',
      'usuarios',
      input.id,
      null,
      { restablecida: true, code: before.code },
      timestamp
    )
    return { user: records.getUser(input.id), sessionRevoked: actorId === input.id }
  })
  const correct = database.transaction((ownerId, input) => {
    const actorId = authorize(ownerId)
    const timestamp = now()
    const correction = validateCorrection(input, timestamp)
    const before = records.getAttendance(correction.id)
    checkVersion(before, correction.expectedUpdatedAt)
    if (correction.exitedAt === null && !records.getUser(before.userId)?.active) {
      adminError(
        'INACTIVE_USER',
        'Una cuenta desactivada no puede quedar con una asistencia abierta.'
      )
    }
    const after = {
      ...before,
      enteredAt: correction.enteredAt,
      exitedAt: correction.exitedAt,
      updatedAt: Math.max(timestamp, before.updatedAt + 1)
    }
    if (records.hasOverlap(after))
      adminError('OVERLAP', 'Las fechas se superponen con otra asistencia de esta persona.')
    records.updateAttendance(after)
    records.audit(
      actorId,
      'CORREGIR_ASISTENCIA',
      'asistencias',
      before.id,
      before,
      { ...after, reason: correction.reason },
      timestamp
    )
    return after
  })
  const saveSettings = database.transaction((ownerId, input) => {
    const actorId = authorize(ownerId)
    const values = validateSettings(input)
    const before = records.getSettings()
    checkVersion(before, values.expectedUpdatedAt)
    const timestamp = now()
    const version = Math.max(timestamp, before.updatedAt + 1)
    records.setSetting('compania_nombre', values.name, version)
    records.setSetting('compania_numero', values.number, version)
    records.audit(
      actorId,
      'EDITAR_CONFIGURACION',
      'configuracion',
      'compania',
      { name: before.name, number: before.number },
      { name: values.name, number: values.number },
      timestamp
    )
    return records.getSettings()
  })

  return {
    getOverview: (owner) => overview(owner),
    listUsers: (owner, input) => listUsers(owner, input),
    listAttendance: (owner, input) => listAttendance(owner, input),
    listAudit: (owner, input) => listAudit(owner, input),
    getSettings: (owner) => settings(owner),
    async createUser(owner, input) {
      const original = capture(owner)
      const profile = validateUser(input, true)
      checkCode(profile.code)
      return hashOperation(owner, async () =>
        create.immediate(
          owner,
          original,
          profile,
          await bcrypt.hash(profile.password, passwordRounds)
        )
      )
    },
    updateUser(owner, input) {
      authorize(owner)
      const result = update.immediate(owner, validateUser(input, false))
      authService.revokeUserSessions(result.user.id)
      return result
    },
    async resetPassword(owner, input) {
      const original = capture(owner)
      const values = validateReset(input)
      checkVersion(records.getUser(values.id), values.expectedUpdatedAt)
      const result = await hashOperation(owner, async () =>
        reset.immediate(owner, original, values, await bcrypt.hash(values.password, passwordRounds))
      )
      authService.revokeUserSessions(values.id)
      return result
    },
    correctAttendance: (owner, input) => correct.immediate(owner, input),
    saveSettings: (owner, input) => saveSettings.immediate(owner, input)
  }
}
