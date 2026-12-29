import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'
import { openDatabase } from '../src/main/database/connection.js'
import { createAuthService } from '../src/main/services/authService.js'
import { createAdminService } from '../src/main/services/adminService.js'
import { createBackupService } from '../src/main/services/backupService.js'
import { createAdminHandlers } from '../src/main/ipc/adminHandlers.js'
import { createDashboardRepository } from '../src/main/repositories/dashboardRepository.js'

const password = 'Frase temporal de prueba 2026!'
const profile = {
  code: 'B001',
  rank: 'Seccionario',
  names: 'Persona',
  surnames: 'De prueba',
  role: 'BOMBERO',
  active: true,
  password,
  confirmPassword: password
}
const fixtures = []
const isCode = (code) => (error) => error.code === code
async function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'asistencia-admin-'))
  const database = openDatabase(directory)
  const clock = () => Date.parse('2026-12-28T18:00:00.000Z')
  const auth = createAuthService({ database, clock, passwordRounds: 4 })
  const service = createAdminService({ database, authService: auth, clock, passwordRounds: 4 })
  fixtures.push({ directory, database, auth })
  const admin = await auth.setupInitialAdmin({
    code: 'ADM',
    rank: 'Teniente',
    names: 'Cuenta',
    surnames: 'De prueba',
    password,
    confirmPassword: password
  })
  const login = (owner = 1, code = 'ADM', scope = 'administration', pass = password) =>
    auth.login(owner, { code, password: pass, scope })
  await login()
  return { directory, database, auth, service, clock, admin, login }
}
afterEach(() => {
  for (const f of fixtures.splice(0)) {
    f.auth.clear()
    if (f.database.open) f.database.close()
    rmSync(f.directory, { recursive: true, force: true })
  }
})
function editable(user, changes = {}) {
  const { id, code, rank, names, surnames, role, active, updatedAt } = user
  return { id, code, rank, names, surnames, role, active, expectedUpdatedAt: updatedAt, ...changes }
}
function insertAttendance(database, userId, entry, exit) {
  const id = randomUUID()
  database
    .prepare(
      'INSERT INTO asistencias (id,usuario_id,entrada_en,salida_en,creado_en,actualizado_en,sincronizado_en) VALUES (?,?,?,?,?,?,?)'
    )
    .run(id, userId, entry, exit, entry, exit ?? entry, exit)
  return { id, enteredAt: entry, exitedAt: exit, updatedAt: exit ?? entry }
}

test('crear y listar personal usa hash real, datos públicos, códigos únicos y rol independiente del grado', async () => {
  const { database, service } = await setup()
  const { user } = await service.createUser(1, profile)
  assert.equal(user.role, 'BOMBERO')
  assert.equal(user.rank, 'Seccionario')
  assert.equal(user.active, true)
  assert.ok(user.id)
  const stored = database
    .prepare('SELECT contrasena_hash FROM usuarios WHERE id=?')
    .get(user.id).contrasena_hash
  assert.equal(await bcrypt.compare(password, stored), true)
  const list = service.listUsers(1, { query: 'b001', page: 1 })
  assert.equal(list.total, 1)
  assert.equal(list.rows[0].id, user.id)
  assert.ok(!JSON.stringify(list).includes(stored))
  await assert.rejects(
    service.createUser(1, { ...profile, code: 'b001' }),
    isCode('DUPLICATE_CODE')
  )
  await assert.rejects(
    service.createUser(1, { ...profile, code: 'B002', role: 'SUPERADMIN' }),
    isCode('VALIDATION_ERROR')
  )
})

test('todas las operaciones administrativas exigen ADMIN y alcance administrativo', async () => {
  const { service, auth, login } = await setup()
  await service.createUser(1, profile)
  const operations = [
    () => service.getOverview(2),
    () => service.listUsers(2, {}),
    () => service.createUser(2, profile),
    () => service.updateUser(2, {}),
    () => service.resetPassword(2, {}),
    () => service.listAttendance(2, {}),
    () => service.correctAttendance(2, {}),
    () => service.listAudit(2, {}),
    () => service.getSettings(2),
    () => service.saveSettings(2, {})
  ]
  for (const operation of operations)
    await assert.rejects(Promise.resolve().then(operation), isCode('SESSION_EXPIRED'))
  await login(2, 'B001', 'attendance')
  for (const operation of operations)
    await assert.rejects(Promise.resolve().then(operation), isCode('FORBIDDEN'))
  auth.logout(2)
  await login(2, 'ADM', 'attendance')
  assert.throws(() => service.getOverview(2), isCode('FORBIDDEN'))
})

test('editar usa versión monotónica, invalida sesiones del afectado y rechaza formularios obsoletos', async () => {
  const { service, auth, login } = await setup()
  const { user } = await service.createUser(1, profile)
  await login(2, 'B001', 'attendance')
  const updated = service.updateUser(
    1,
    editable(user, { names: 'Nombre actualizado', role: 'ADMIN' })
  ).user
  assert.ok(updated.updatedAt > user.updatedAt)
  assert.equal(auth.getSession(2), null)
  assert.throws(
    () => service.updateUser(1, editable(user, { rank: 'Capitán' })),
    isCode('CONFLICT')
  )
  assert.equal(service.listUsers(1, { query: 'B001' }).rows[0].names, 'Nombre actualizado')
})

test('no permite desactivar ni degradar al último ADMIN; cambios propios revocan la sesión', async () => {
  const { service, admin, auth } = await setup()
  const first = service.listUsers(1, { query: 'ADM' }).rows[0]
  assert.throws(
    () => service.updateUser(1, editable(first, { active: false })),
    isCode('LAST_ADMIN')
  )
  assert.throws(
    () => service.updateUser(1, editable(first, { role: 'BOMBERO' })),
    isCode('LAST_ADMIN')
  )
  await service.createUser(1, { ...profile, code: 'ADM2', role: 'ADMIN' })
  const result = service.updateUser(1, editable(first, { role: 'BOMBERO' }))
  assert.equal(result.user.id, admin.id)
  assert.equal(result.sessionRevoked, true)
  assert.equal(auth.getSession(1), null)
})

test('desactivar requiere cerrar la asistencia abierta y luego impide autenticación', async () => {
  const { database, service, login, clock } = await setup()
  const { user } = await service.createUser(1, profile)
  const open = insertAttendance(database, user.id, clock() - 3600000, null)
  assert.throws(
    () => service.updateUser(1, editable(user, { active: false })),
    isCode('OPEN_ATTENDANCE')
  )
  service.correctAttendance(1, {
    id: open.id,
    expectedUpdatedAt: open.updatedAt,
    enteredAt: open.enteredAt,
    exitedAt: clock(),
    reason: 'Salida omitida durante la guardia'
  })
  service.updateUser(1, editable(user, { active: false }))
  await assert.rejects(login(2, 'B001', 'attendance'), isCode('INVALID_CREDENTIALS'))
})

test('restablecer contraseña revoca sesiones, rechaza la anterior y no audita secretos', async () => {
  const { database, service, auth, login } = await setup()
  const { user } = await service.createUser(1, profile)
  await login(2, 'B001', 'attendance')
  const next = 'Otra frase temporal de prueba!'
  await service.resetPassword(1, {
    id: user.id,
    expectedUpdatedAt: user.updatedAt,
    password: next,
    confirmPassword: next
  })
  assert.equal(auth.getSession(2), null)
  await assert.rejects(login(2, 'B001', 'attendance'), isCode('INVALID_CREDENTIALS'))
  assert.equal((await login(2, 'B001', 'attendance', next)).user.id, user.id)
  const hash = database
    .prepare('SELECT contrasena_hash FROM usuarios WHERE id=?')
    .get(user.id).contrasena_hash
  const audit = database
    .prepare("SELECT datos_nuevos FROM auditoria WHERE accion='RESTABLECER_CONTRASENA'")
    .get().datos_nuevos
  assert.ok(!audit.includes(password) && !audit.includes(next) && !audit.includes(hash))
})

test('cerrar sesión mientras bcrypt trabaja cancela la escritura administrativa pendiente', async () => {
  const { database, service, auth } = await setup()
  const pending = service.createUser(1, profile)
  auth.logout(1)
  await assert.rejects(pending, (error) =>
    ['SESSION_EXPIRED', 'AUTH_CANCELLED'].includes(error.code)
  )
  assert.equal(database.prepare('SELECT count(*) AS count FROM usuarios').get().count, 1)
})

test('un restablecimiento pendiente no sobrescribe una edición concurrente del usuario', async () => {
  const { database, service } = await setup()
  const { user } = await service.createUser(1, profile)
  const pending = service.resetPassword(1, {
    id: user.id,
    expectedUpdatedAt: user.updatedAt,
    password: 'Nueva frase temporal de prueba',
    confirmPassword: 'Nueva frase temporal de prueba'
  })
  service.updateUser(1, editable(user, { rank: 'Capitán' }))
  await assert.rejects(pending, isCode('CONFLICT'))
  const stored = database
    .prepare('SELECT contrasena_hash FROM usuarios WHERE id=?')
    .get(user.id).contrasena_hash
  assert.equal(await bcrypt.compare(password, stored), true)
})

test('correcciones conservan identidad, exigen motivo, restablecen sincronización y auditan antes/después', async () => {
  const { database, service, clock } = await setup()
  const { user } = await service.createUser(1, profile)
  const record = insertAttendance(database, user.id, clock() - 3 * 3600000, clock() - 2 * 3600000)
  const input = {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    enteredAt: clock() - 4 * 3600000,
    exitedAt: record.exitedAt,
    reason: 'Ingreso anotado con una hora de diferencia'
  }
  assert.throws(
    () => service.correctAttendance(1, { ...input, reason: ' ' }),
    isCode('VALIDATION_ERROR')
  )
  const after = service.correctAttendance(1, input)
  assert.equal(after.userId, user.id)
  assert.equal(
    database.prepare('SELECT sincronizado_en FROM asistencias WHERE id=?').get(record.id)
      .sincronizado_en,
    null
  )
  const audit = database.prepare("SELECT * FROM auditoria WHERE accion='CORREGIR_ASISTENCIA'").get()
  assert.equal(JSON.parse(audit.datos_anteriores).enteredAt, record.enteredAt)
  assert.equal(JSON.parse(audit.datos_nuevos).reason, input.reason)
  assert.throws(() => service.correctAttendance(1, input), isCode('CONFLICT'))
})

test('corrige intervalos adyacentes pero rechaza solapamientos, fechas futuras y salidas anteriores', async () => {
  const { database, service, clock } = await setup()
  const { user } = await service.createUser(1, profile)
  const first = insertAttendance(database, user.id, clock() - 4 * 3600000, clock() - 3 * 3600000)
  const second = insertAttendance(database, user.id, clock() - 2 * 3600000, clock() - 3600000)
  const input = {
    id: first.id,
    expectedUpdatedAt: first.updatedAt,
    enteredAt: first.enteredAt,
    exitedAt: first.exitedAt,
    reason: 'Revisión del horario de guardia'
  }
  assert.throws(
    () => service.correctAttendance(1, { ...input, exitedAt: clock() - 90 * 60000 }),
    isCode('OVERLAP')
  )
  assert.throws(
    () => service.correctAttendance(1, { ...input, exitedAt: clock() + 1 }),
    isCode('VALIDATION_ERROR')
  )
  assert.throws(
    () => service.correctAttendance(1, { ...input, exitedAt: first.enteredAt - 1 }),
    isCode('VALIDATION_ERROR')
  )
  assert.throws(() => service.correctAttendance(1, { ...input, exitedAt: null }), isCode('OVERLAP'))
  assert.equal(
    service.correctAttendance(1, { ...input, exitedAt: second.enteredAt }).exitedAt,
    second.enteredAt
  )
})

test('configuración persiste con control de versión y solo publica nombre/número', async () => {
  const { database, service, clock } = await setup()
  const before = service.getSettings(1)
  const saved = service.saveSettings(1, {
    name: 'Compañía de prueba',
    number: '123',
    expectedUpdatedAt: before.updatedAt
  })
  assert.equal(saved.name, 'Compañía de prueba')
  assert.throws(
    () =>
      service.saveSettings(1, {
        name: 'Otro nombre',
        number: '',
        expectedUpdatedAt: before.updatedAt
      }),
    isCode('CONFLICT')
  )
  assert.throws(
    () =>
      service.saveSettings(1, {
        name: 'Otro nombre',
        number: '',
        expectedUpdatedAt: saved.updatedAt,
        googleSecret: 'privado'
      }),
    isCode('VALIDATION_ERROR')
  )
  assert.deepEqual(createDashboardRepository(database).getSummary(clock()).company, {
    name: 'Compañía de prueba',
    number: '123'
  })
})

test('errores de auditoría revierten cambios en usuario, configuración y asistencia', async () => {
  const { database, service, clock } = await setup()
  const { user } = await service.createUser(1, profile)
  const record = insertAttendance(database, user.id, clock() - 3600000, null)
  database.exec(
    "CREATE TRIGGER fail_admin_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT, 'audit failure'); END"
  )
  assert.throws(
    () => service.updateUser(1, editable(user, { names: 'No guardar' })),
    /audit failure/
  )
  assert.throws(
    () => service.saveSettings(1, { name: 'No guardar', number: '', expectedUpdatedAt: 0 }),
    /audit failure/
  )
  assert.throws(
    () =>
      service.correctAttendance(1, {
        id: record.id,
        expectedUpdatedAt: record.updatedAt,
        enteredAt: record.enteredAt,
        exitedAt: clock(),
        reason: 'No debe persistir sin auditoría'
      }),
    /audit failure/
  )
  assert.equal(service.listUsers(1, { query: 'B001' }).rows[0].names, profile.names)
  assert.equal(service.getSettings(1).updatedAt, 0)
  assert.equal(
    database.prepare('SELECT salida_en FROM asistencias WHERE id=?').get(record.id).salida_en,
    null
  )
})

test('auditoría se pagina y oculta claves de contraseñas o hashes incluso en datos heredados', async () => {
  const { database, service, admin, clock } = await setup()
  database
    .prepare(
      'INSERT INTO auditoria (id,usuario_id,accion,entidad,entidad_id,datos_nuevos,creado_en) VALUES (?,?,?,?,?,?,?)'
    )
    .run(
      randomUUID(),
      admin.id,
      'LEGADO',
      'usuarios',
      admin.id,
      JSON.stringify({
        password: 'secreto',
        nested: { passwordHash: 'hash-privado' },
        reason: 'Revisión'
      }),
      clock() + 1
    )
  const json = JSON.stringify(service.listAudit(1, { page: 1 }))
  assert.ok(!json.includes('secreto') && !json.includes('hash-privado'))
  assert.ok(json.includes('Revisión'))
})

test('backup crea una SQLite íntegra, conserva los datos y registra metadatos', async () => {
  const { directory, database, service, auth, clock } = await setup()
  await service.createUser(1, profile)
  const destination = join(directory, 'copia.sqlite')
  const backup = createBackupService({
    database,
    authService: auth,
    clock,
    selectFile: async () => ({ canceled: false, filePath: destination })
  })
  const result = await backup.createBackup(1)
  assert.equal(result.filename, 'copia.sqlite')
  const copy = new Database(destination, { readonly: true, fileMustExist: true })
  try {
    assert.equal(copy.pragma('quick_check', { simple: true }), 'ok')
    assert.equal(copy.prepare('SELECT count(*) AS count FROM usuarios').get().count, 2)
  } finally {
    copy.close()
  }
  assert.equal(service.getSettings(1).lastBackupName, 'copia.sqlite')
})

test('backup no sobrescribe archivos existentes y cancelar no genera una copia', async () => {
  const { directory, database, auth } = await setup()
  const destination = join(directory, 'existente.sqlite')
  writeFileSync(destination, 'conservar')
  const backup = createBackupService({
    database,
    authService: auth,
    selectFile: async () => ({ canceled: false, filePath: destination })
  })
  await assert.rejects(backup.createBackup(1), isCode('FILE_EXISTS'))
  assert.equal(readFileSync(destination, 'utf8'), 'conservar')
  const canceled = createBackupService({
    database,
    authService: auth,
    selectFile: async () => ({ canceled: true })
  })
  assert.deepEqual(await canceled.createBackup(1), { canceled: true })
})

test('backup vuelve a verificar la sesión tras el selector y elimina la copia incompleta si se revoca', async (context) => {
  const { directory, database, auth, login } = await setup()
  const destination = join(directory, 'cancelada.sqlite')
  const before = createBackupService({
    database,
    authService: auth,
    selectFile: async () => {
      auth.logout(1)
      return { canceled: false, filePath: destination }
    }
  })
  await assert.rejects(before.createBackup(1), isCode('SESSION_EXPIRED'))
  assert.equal(existsSync(destination), false)
  await login()
  const original = database.backup.bind(database)
  context.mock.method(database, 'backup', async (...args) => {
    const result = await original(...args)
    auth.logout(1)
    return result
  })
  const during = createBackupService({
    database,
    authService: auth,
    selectFile: async () => ({ canceled: false, filePath: destination })
  })
  await assert.rejects(during.createBackup(1), isCode('SESSION_EXPIRED'))
  assert.equal(existsSync(destination), false)
})

test('IPC administrativo rechaza remitentes y argumentos falsos y no permite rutas de backup del renderer', async () => {
  const { service, auth, database } = await setup()
  const mainFrame = { url: 'file:///app/index.html' }
  const window = { isDestroyed: () => false, webContents: { id: 1, mainFrame } }
  const event = { sender: window.webContents, senderFrame: mainFrame }
  const handlers = createAdminHandlers({
    getWindow: () => window,
    rendererUrl: mainFrame.url,
    adminService: service,
    backupService: createBackupService({
      database,
      authService: auth,
      selectFile: async () => ({ canceled: true })
    })
  })
  await assert.rejects(
    handlers['admin:list-users']({ ...event, senderFrame: { url: mainFrame.url } }, { page: 1 }),
    /no permitida/
  )
  await assert.rejects(handlers['admin:create-backup'](event, '/ruta/no/permitida'), /no permitida/)
  assert.equal((await handlers['admin:get-overview'](event)).ok, true)
  auth.logout(1)
  assert.equal((await handlers['admin:list-users'](event, {})).code, 'SESSION_EXPIRED')
})

test('paginación evita duplicados entre páginas y la búsqueda trata guiones bajos y porcentajes como texto', async () => {
  const { database, service, clock } = await setup()
  const hash = database
    .prepare("SELECT contrasena_hash FROM usuarios WHERE codigo='ADM'")
    .get().contrasena_hash
  const insert = database.prepare(
    "INSERT INTO usuarios (id,codigo,grado,nombres,apellidos,contrasena_hash,rol,activo,creado_en,actualizado_en) VALUES (?,?,'Seccionario','Cuenta','De prueba',?,'BOMBERO',1,?,?)"
  )
  database.transaction(() => {
    for (let index = 0; index < 26; index++)
      insert.run(randomUUID(), `P_${String(index).padStart(2, '0')}`, hash, clock(), clock())
  })()
  const first = service.listUsers(1, { page: 1 })
  const second = service.listUsers(1, { page: 2 })
  assert.equal(first.rows.length, 25)
  assert.equal(second.rows.length, 2)
  assert.equal(new Set([...first.rows, ...second.rows].map((row) => row.id)).size, 27)
  assert.equal(service.listUsers(1, { query: '_' }).total, 26)
  assert.equal(service.listUsers(1, { query: '%' }).total, 0)
})
