import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcryptjs'
import { openDatabase } from '../src/main/database/connection.js'
import { createAuthService } from '../src/main/services/authService.js'
import { createAttendanceService } from '../src/main/services/attendanceService.js'
import { createDashboardRepository } from '../src/main/repositories/dashboardRepository.js'
import { createAttendanceHandlers } from '../src/main/ipc/attendanceHandlers.js'

const HOUR = 3600000
const password = 'Frase temporal de prueba 2026!'
const fixtures = []
const isCode = (code) => (error) => error.code === code

async function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'asistencia-movimientos-'))
  const database = openDatabase(directory)
  let now = Date.parse('2026-12-29T03:00:00.000Z') // 22:00 del 28 de diciembre, Lima.
  const clock = () => now
  const auth = createAuthService({ database, clock, passwordRounds: 4 })
  const service = createAttendanceService({ database, authService: auth, clock })
  fixtures.push({ directory, database, auth })
  const admin = await auth.setupInitialAdmin({
    code: 'ADM',
    rank: 'Seccionario',
    names: 'Cuenta',
    surnames: 'De prueba',
    password,
    confirmPassword: password
  })
  const firefighterId = randomUUID()
  database
    .prepare(
      `INSERT INTO usuarios (id, codigo, grado, nombres, apellidos, contrasena_hash, rol, activo, creado_en, actualizado_en)
    VALUES (?, 'B001', 'Teniente', 'Persona', 'De prueba', ?, 'BOMBERO', 1, ?, ?)`
    )
    .run(firefighterId, await bcrypt.hash(password, 4), now, now)
  return {
    directory,
    database,
    auth,
    service,
    admin,
    firefighterId,
    clock,
    setNow: (value) => {
      now = value
    },
    advance: (ms) => {
      now += ms
    },
    login: (owner = 1, code = 'B001', scope = 'attendance') =>
      auth.login(owner, { code, password, scope })
  }
}

afterEach(() => {
  for (const { directory, database, auth } of fixtures.splice(0)) {
    auth.clear()
    if (database.open) database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('una entrada persiste con UUID, actualiza el resumen, se audita y revoca la sesión', async () => {
  const { database, auth, service, login, clock } = await setup()
  await login()
  const receipt = service.registerEntry(1)
  assert.equal(receipt.action, 'entry')
  assert.equal(receipt.user.code, 'B001')
  const row = database.prepare('SELECT * FROM asistencias WHERE id = ?').get(receipt.attendanceId)
  assert.equal(row.entrada_en, clock())
  assert.equal(row.salida_en, null)
  assert.equal(row.sincronizado_en, null)
  assert.equal(auth.getSession(1), null)
  const dashboard = createDashboardRepository(database).getSummary(clock())
  assert.equal(dashboard.personnel.length, 1)
  assert.equal(dashboard.entriesToday, 1)
  assert.equal(dashboard.exitsToday, 0)
  assert.equal(
    database
      .prepare("SELECT count(*) AS count FROM auditoria WHERE accion = 'REGISTRAR_ENTRADA'")
      .get().count,
    1
  )
})

test('salida cierra el mismo registro, conserva entrada, calcula permanencia exacta y vuelve a quedar pendiente de sincronizar', async () => {
  const { database, auth, service, login, advance } = await setup()
  await login()
  const entry = service.registerEntry(1)
  database
    .prepare('UPDATE asistencias SET sincronizado_en = ? WHERE id = ?')
    .run(entry.recordedAt, entry.attendanceId)
  advance(HOUR + 1234)
  await login()
  const exit = service.registerExit(1, entry.attendanceId)
  assert.equal(exit.attendanceId, entry.attendanceId)
  assert.equal(exit.enteredAt, entry.enteredAt)
  assert.equal(exit.durationMilliseconds, HOUR + 1234)
  assert.equal(auth.getSession(1), null)
  const row = database.prepare('SELECT * FROM asistencias').get()
  assert.equal(row.salida_en, exit.recordedAt)
  assert.equal(row.actualizado_en, exit.recordedAt)
  assert.equal(row.sincronizado_en, null)
  const audit = database.prepare("SELECT * FROM auditoria WHERE accion = 'REGISTRAR_SALIDA'").get()
  assert.equal(JSON.parse(audit.datos_anteriores).salida_en, null)
  assert.equal(JSON.parse(audit.datos_nuevos).salida_en, exit.recordedAt)
  await login()
  const summary = service.getMySummary(1)
  assert.equal(summary.openAttendance, null)
  assert.equal(summary.totalMilliseconds, HOUR + 1234)
  assert.equal(summary.todayMilliseconds, HOUR + 1234)
  assert.equal(summary.completedVisits, 1)
})

test('repetir entrada no alterna a salida: un segundo clic pierde autorización y una nueva sesión detecta la entrada abierta', async () => {
  const { database, service, login } = await setup()
  await login()
  service.registerEntry(1)
  assert.throws(() => service.registerEntry(1), isCode('SESSION_EXPIRED'))
  await login()
  assert.throws(() => service.registerEntry(1), isCode('ALREADY_PRESENT'))
  assert.equal(database.prepare('SELECT count(*) AS count FROM asistencias').get().count, 1)
  assert.equal(database.prepare('SELECT salida_en FROM asistencias').get().salida_en, null)
})

test('dos sesiones simultáneas solo pueden crear una entrada abierta', async () => {
  const { database, service, login } = await setup()
  await login(1)
  await login(2)
  const results = await Promise.allSettled([
    Promise.resolve().then(() => service.registerEntry(1)),
    Promise.resolve().then(() => service.registerEntry(2))
  ])
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  assert.equal(
    results.find((result) => result.status === 'rejected').reason.code,
    'ALREADY_PRESENT'
  )
  assert.equal(database.prepare('SELECT count(*) AS count FROM asistencias').get().count, 1)
})

test('una salida sin entrada no crea ni modifica registros', async () => {
  const { database, service, login } = await setup()
  await login()
  assert.throws(() => service.registerExit(1, randomUUID()), isCode('NO_OPEN_ATTENDANCE'))
  assert.equal(database.prepare('SELECT count(*) AS count FROM asistencias').get().count, 0)
})

test('las horas y salidas se limitan a la identidad autenticada, incluido ADMIN', async () => {
  const { database, service, login, advance, firefighterId, admin } = await setup()
  await login(1)
  const firefighterEntry = service.registerEntry(1)
  advance(HOUR)
  await login(2, 'ADM')
  assert.equal(service.getMySummary(2).totalMilliseconds, 0)
  const adminEntry = service.registerEntry(2)
  await login(1)
  assert.equal(service.getMySummary(1).totalMilliseconds, HOUR)
  assert.throws(() => service.registerExit(1, adminEntry.attendanceId), isCode('STATE_CHANGED'))
  const rows = database
    .prepare('SELECT usuario_id, salida_en FROM asistencias ORDER BY entrada_en')
    .all()
  assert.deepEqual(
    rows.map((row) => row.usuario_id),
    [firefighterId, admin.id]
  )
  assert.ok(rows.every((row) => row.salida_en === null))
  assert.equal(service.getMySummary(1).openAttendance.id, firefighterEntry.attendanceId)
})

test('admite varios turnos en un mismo día y suma milisegundos antes de redondear minutos', async () => {
  const { service, login, advance } = await setup()
  for (let index = 0; index < 2; index++) {
    await login()
    const entry = service.registerEntry(1)
    advance(30000)
    await login()
    service.registerExit(1, entry.attendanceId)
  }
  await login()
  const summary = service.getMySummary(1)
  assert.equal(summary.totalMilliseconds, 60000)
  assert.equal(summary.todayMilliseconds, 60000)
  assert.equal(summary.completedVisits, 2)
})

test('una guardia nocturna conserva su ingreso, reparte horas por día de Lima y cuenta la salida en el día correcto', async () => {
  const { database, service, login, setNow } = await setup()
  await login()
  const entry = service.registerEntry(1)
  setNow(Date.parse('2026-12-29T05:00:00.000Z')) // Medianoche de Lima.
  await login()
  assert.equal(service.getMySummary(1).todayMilliseconds, 0)
  assert.equal(service.getMySummary(1).totalMilliseconds, 2 * HOUR)
  setNow(Date.parse('2026-12-29T11:00:00.000Z'))
  await login()
  const receipt = service.registerExit(1, entry.attendanceId)
  assert.equal(receipt.durationMilliseconds, 8 * HOUR)
  await login()
  assert.equal(service.getMySummary(1).todayMilliseconds, 6 * HOUR)
  assert.equal(service.getMySummary(1).totalMilliseconds, 8 * HOUR)
  const dashboard = createDashboardRepository(database).getSummary(receipt.recordedAt)
  assert.equal(dashboard.entriesToday, 0)
  assert.equal(dashboard.exitsToday, 1)
  assert.equal(dashboard.personnel.length, 0)
})

test('las permanencias de más de 24 horas no se reinician al cambiar el día', async () => {
  const { service, login, advance } = await setup()
  await login()
  const entry = service.registerEntry(1)
  advance(49 * HOUR)
  await login()
  const live = service.getMySummary(1)
  assert.equal(live.totalMilliseconds, 49 * HOUR)
  assert.equal(live.todayMilliseconds, 23 * HOUR)
  assert.equal(service.registerExit(1, entry.attendanceId).durationMilliseconds, 49 * HOUR)
})

test('si falla la auditoría se revierten entrada o salida sin revocar una sesión válida', async () => {
  const { database, auth, service, login, advance } = await setup()
  await login()
  database.exec(
    "CREATE TRIGGER fail_attendance_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT, 'audit failure'); END"
  )
  assert.throws(() => service.registerEntry(1), /audit failure/)
  assert.equal(database.prepare('SELECT count(*) AS count FROM asistencias').get().count, 0)
  assert.ok(auth.getSession(1))
  database.exec('DROP TRIGGER fail_attendance_audit')
  const entry = service.registerEntry(1)
  advance(1000)
  await login()
  database.exec(
    "CREATE TRIGGER fail_attendance_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT, 'audit failure'); END"
  )
  assert.throws(() => service.registerExit(1, entry.attendanceId), /audit failure/)
  assert.equal(database.prepare('SELECT salida_en FROM asistencias').get().salida_en, null)
  assert.ok(auth.getSession(1))
})

test('una sesión vencida o administrativa no autoriza movimientos de asistencia', async () => {
  const { database, service, login, advance } = await setup()
  await login()
  advance(120000)
  assert.throws(() => service.registerEntry(1), isCode('SESSION_EXPIRED'))
  await login(2, 'ADM', 'administration')
  assert.throws(() => service.registerEntry(2), isCode('FORBIDDEN'))
  await login(2, 'ADM')
  service.registerEntry(2)
  assert.equal(database.prepare('SELECT count(*) AS count FROM asistencias').get().count, 1)
})

test('una salida con vista obsoleta no cierra una nueva guardia', async () => {
  const { service, login, advance } = await setup()
  await login(1)
  const original = service.registerEntry(1)
  await login(1)
  await login(2)
  advance(1000)
  service.registerExit(2, original.attendanceId)
  await login(2)
  const next = service.registerEntry(2)
  assert.throws(() => service.registerExit(1, original.attendanceId), isCode('STATE_CHANGED'))
  assert.equal(service.getMySummary(1).openAttendance.id, next.attendanceId)
})

test('un reloj atrasado no permite cerrar antes del ingreso ni crear turnos superpuestos', async () => {
  const { service, login, advance } = await setup()
  await login()
  const entry = service.registerEntry(1)
  advance(-1000)
  await login()
  assert.throws(() => service.registerExit(1, entry.attendanceId), isCode('CLOCK_ERROR'))
  advance(2000)
  service.registerExit(1, entry.attendanceId)
  advance(-500)
  await login()
  assert.throws(() => service.registerEntry(1), isCode('CLOCK_ERROR'))
})

test('persisten los turnos abiertos al reiniciar la conexión y se exige autenticación nueva', async () => {
  const { directory, database, service, login, clock } = await setup()
  await login()
  const entry = service.registerEntry(1)
  database.close()
  const reopened = openDatabase(directory)
  const auth = createAuthService({ database: reopened, clock, passwordRounds: 4 })
  const restarted = createAttendanceService({ database: reopened, authService: auth, clock })
  try {
    assert.throws(() => restarted.getMySummary(1), isCode('SESSION_EXPIRED'))
    await auth.login(1, { code: 'B001', password, scope: 'attendance' })
    assert.equal(restarted.getMySummary(1).openAttendance.id, entry.attendanceId)
  } finally {
    auth.clear()
    reopened.close()
  }
})

test('IPC rechaza argumentos y remitentes falsos, IDs ajenos y errores internos sin revelar detalles', async (context) => {
  const { database, auth, service, login } = await setup()
  const mainFrame = { url: 'file:///app/index.html' }
  const window = { isDestroyed: () => false, webContents: { id: 1, mainFrame } }
  const event = { sender: window.webContents, senderFrame: mainFrame }
  const handlers = createAttendanceHandlers({
    getWindow: () => window,
    rendererUrl: mainFrame.url,
    attendanceService: service
  })
  assert.equal(handlers['attendance:register-entry'](event).code, 'SESSION_EXPIRED')
  await login()
  assert.throws(() => handlers['attendance:get-my-summary'](event, 'otro-usuario'), /no permitida/)
  assert.throws(
    () => handlers['attendance:register-entry'](event, { entrada_en: 0 }),
    /no permitida/
  )
  assert.throws(
    () => handlers['attendance:register-entry']({ ...event, senderFrame: { url: mainFrame.url } }),
    /no permitida/
  )
  assert.equal(
    handlers['attendance:register-exit'](event, { usuario_id: 'otro' }).code,
    'VALIDATION_ERROR'
  )
  context.mock.method(console, 'error', () => {})
  database.exec(
    "CREATE TRIGGER fail_attendance_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT, '/ruta/privada falló auditoría'); END"
  )
  const failure = handlers['attendance:register-entry'](event)
  assert.equal(failure.code, 'INTERNAL_ERROR')
  assert.doesNotMatch(failure.error, /ruta|auditoría/)
  assert.ok(auth.getSession(1))
})
