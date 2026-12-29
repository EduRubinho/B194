import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcryptjs'
import { openDatabase } from '../src/main/database/connection.js'
import { createAuthService } from '../src/main/services/authService.js'
import { createAuthHandlers } from '../src/main/ipc/authHandlers.js'

const fixtures = []
const password = 'Frase de prueba segura 2026!'
const profile = {
  code: 'ADM001',
  rank: 'Seccionario',
  names: 'Cuenta',
  surnames: 'De prueba',
  password,
  confirmPassword: password
}
const credentials = (code = 'ADM001', scope = 'administration') => ({ code, password, scope })

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'asistencia-auth-'))
  const database = openDatabase(directory)
  let now = Date.now()
  const service = createAuthService({ database, clock: () => now, passwordRounds: 4 })
  fixtures.push({ directory, database, service })
  return {
    database,
    service,
    advance: (ms) => {
      now += ms
    }
  }
}

afterEach(() => {
  for (const { directory, database, service } of fixtures.splice(0)) {
    service.clear()
    if (database.open) database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

async function addUser(database, { code = 'B001', role = 'BOMBERO', active = 1 } = {}) {
  const id = randomUUID()
  const hash = await bcrypt.hash(password, 4)
  const now = Date.now()
  database
    .prepare(
      `INSERT INTO usuarios
    (id, codigo, grado, nombres, apellidos, contrasena_hash, rol, activo, creado_en, actualizado_en)
    VALUES (?, ?, 'Teniente', 'Persona', 'De prueba', ?, ?, ?, ?, ?)`
    )
    .run(id, code, hash, role, active, now, now)
  return id
}

const isCode = (code) => (error) => error.code === code

test('crea un único administrador con UUID y hash bcrypt, audita sin secretos y no inicia sesión', async () => {
  const { database, service } = setup()
  assert.deepEqual(service.getSetupStatus(), { needsSetup: true })
  const user = await service.setupInitialAdmin({ ...profile, code: ' adm001 ' })
  assert.equal(user.role, 'ADMIN')
  assert.equal(user.code, 'ADM001')
  assert.match(user.id, /^[0-9a-f-]{36}$/)
  assert.equal(user.passwordHash, undefined)
  const stored = database.prepare('SELECT contrasena_hash FROM usuarios').get().contrasena_hash
  assert.notEqual(stored, password)
  assert.equal(await bcrypt.compare(password, stored), true)
  const audit = database.prepare('SELECT datos_nuevos FROM auditoria').get().datos_nuevos
  assert.ok(!audit.includes(password) && !audit.includes(stored))
  assert.equal(service.getSession(1), null)
  assert.deepEqual(service.getSetupStatus(), { needsSetup: false })
  await assert.rejects(service.setupInitialAdmin(profile), isCode('SETUP_COMPLETE'))
})

test('valida en main campos extra, código, contraseña mínima, confirmación y límite UTF-8 sin truncar', async () => {
  const { database, service } = setup()
  for (const changes of [
    { role: 'ADMIN' },
    { code: 'un código inválido' },
    { names: '' },
    { password: 'corta', confirmPassword: 'corta' },
    { confirmPassword: 'otra' },
    { password: 'á'.repeat(37), confirmPassword: 'á'.repeat(37) }
  ])
    await assert.rejects(
      service.setupInitialAdmin({ ...profile, ...changes }),
      isCode('VALIDATION_ERROR')
    )
  assert.equal(database.prepare('SELECT count(*) AS total FROM usuarios').get().total, 0)
})

test('dos solicitudes simultáneas no crean dos administradores', async () => {
  const { database, service } = setup()
  const results = await Promise.allSettled([
    service.setupInitialAdmin(profile),
    service.setupInitialAdmin({ ...profile, code: 'ADM002' })
  ])
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  assert.equal(database.prepare('SELECT count(*) AS total FROM usuarios').get().total, 1)
})

test('si falla la auditoría se revierte también el usuario inicial', async () => {
  const { database, service } = setup()
  database.exec(
    "CREATE TRIGGER fail_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT, 'audit failure'); END"
  )
  await assert.rejects(service.setupInitialAdmin(profile), /audit failure/)
  assert.deepEqual(service.getSetupStatus(), { needsSetup: true })
  assert.equal(database.prepare('SELECT count(*) AS total FROM usuarios').get().total, 0)
})

test('la presencia de cualquier usuario impide reabrir el asistente incluso si no hay ADMIN activo', async () => {
  const { database, service } = setup()
  await addUser(database, { active: 0 })
  assert.equal(service.getSetupStatus().needsSetup, false)
  await assert.rejects(service.setupInitialAdmin(profile), isCode('SETUP_COMPLETE'))
})

test('ADMIN puede acceder a ambos módulos; BOMBERO solo al acceso personal, independientemente del grado', async () => {
  const { database, service } = setup()
  await service.setupInitialAdmin(profile)
  await addUser(database)
  assert.equal((await service.login(1, credentials())).user.role, 'ADMIN')
  assert.equal(service.getAdminSession(1).user.code, 'ADM001')
  assert.equal((await service.login(1, credentials('ADM001', 'attendance'))).scope, 'attendance')
  assert.throws(() => service.getAdminSession(1), isCode('FORBIDDEN'))
  const firefighter = await service.login(2, credentials('b001', 'attendance'))
  assert.equal(firefighter.user.rank, 'Teniente')
  assert.equal(firefighter.user.role, 'BOMBERO')
  assert.equal(service.requireSession(2, 'attendance').user.role, 'BOMBERO')
  assert.equal(firefighter.passwordHash, undefined)
  await assert.rejects(service.login(2, credentials('B001')), isCode('FORBIDDEN'))
  assert.equal(service.getSession(2), null)
})

test('credenciales incorrectas, código desconocido y cuenta inactiva producen el mismo error', async () => {
  const { database, service } = setup()
  await service.setupInitialAdmin(profile)
  await addUser(database, { active: 0 })
  for (const input of [
    credentials('NOEXISTE', 'attendance'),
    credentials('B001', 'attendance'),
    { ...credentials(), password: 'incorrecta' }
  ]) {
    await assert.rejects(
      service.login(1, input),
      (error) =>
        error.code === 'INVALID_CREDENTIALS' &&
        error.message === 'Código o contraseña incorrectos, o cuenta no habilitada.'
    )
  }
  assert.equal(service.getSession(1), null)
})

test('sesiones pertenecen a la ventana, vencen y se revocan al cerrar sesión o cambiar la cuenta', async () => {
  const { database, service, advance } = setup()
  const admin = await service.setupInitialAdmin(profile)
  await service.login(10, credentials())
  assert.equal(service.getSession(11), null)
  advance(15 * 60 * 1000)
  assert.equal(service.getSession(10), null)
  await service.login(10, credentials('ADM001', 'attendance'))
  advance(2 * 60 * 1000)
  assert.equal(service.getSession(10), null)
  await service.login(10, credentials())
  service.logout(10)
  assert.equal(service.getSession(10), null)
  await service.login(10, credentials())
  database.prepare('UPDATE usuarios SET activo = 0 WHERE id = ?').run(admin.id)
  assert.equal(service.getSession(10), null)
})

test('los permisos se vuelven a comprobar si cambia el rol o la contraseña', async () => {
  const { database, service } = setup()
  const user = await service.setupInitialAdmin(profile)
  await service.login(1, credentials())
  database.prepare("UPDATE usuarios SET rol = 'BOMBERO' WHERE id = ?").run(user.id)
  assert.throws(() => service.getAdminSession(1), isCode('SESSION_EXPIRED'))
  database.prepare("UPDATE usuarios SET rol = 'ADMIN' WHERE id = ?").run(user.id)
  await service.login(1, credentials())
  database
    .prepare('UPDATE usuarios SET contrasena_hash = ? WHERE id = ?')
    .run(await bcrypt.hash('Otra frase segura para prueba', 4), user.id)
  assert.equal(service.getSession(1), null)
})

test('cinco fallos bloquean temporalmente el código y una autenticación fallida elimina la sesión anterior', async () => {
  const { service, advance } = setup()
  await service.setupInitialAdmin(profile)
  await service.login(1, credentials())
  for (let index = 0; index < 5; index++) {
    await assert.rejects(
      service.login(1, { ...credentials(), password: 'incorrecta' }),
      isCode('INVALID_CREDENTIALS')
    )
  }
  assert.equal(service.getSession(1), null)
  await assert.rejects(service.login(1, credentials()), isCode('RATE_LIMITED'))
  advance(60001)
  assert.equal((await service.login(1, credentials())).user.role, 'ADMIN')
})

test('cerrar o recargar durante bcrypt impide que una respuesta tardía vuelva a iniciar sesión', async () => {
  const { service } = setup()
  await service.setupInitialAdmin(profile)
  const pending = service.login(1, credentials())
  service.logout(1)
  await assert.rejects(pending, isCode('AUTH_CANCELLED'))
  assert.equal(service.getSession(1), null)
})

test('IPC rechaza orígenes, argumentos e identidades inyectadas y exige autorización real para ADMIN', async () => {
  const { service } = setup()
  await service.setupInitialAdmin(profile)
  const mainFrame = { url: 'file:///app/index.html' }
  const window = { isDestroyed: () => false, webContents: { id: 1, mainFrame } }
  const event = { sender: window.webContents, senderFrame: mainFrame }
  const handlers = createAuthHandlers({
    getWindow: () => window,
    rendererUrl: mainFrame.url,
    authService: service
  })
  assert.equal((await handlers['auth:get-admin-session'](event)).code, 'SESSION_EXPIRED')
  await assert.rejects(handlers['auth:get-session'](event, 99), /no permitida/)
  await assert.rejects(
    handlers['auth:login']({ ...event, senderFrame: { url: mainFrame.url } }, credentials()),
    /no permitida/
  )
  assert.equal(
    (await handlers['auth:login'](event, { ...credentials(), role: 'ADMIN', userId: 99 })).code,
    'VALIDATION_ERROR'
  )
  assert.equal((await handlers['auth:login'](event, credentials())).data.user.role, 'ADMIN')
  assert.equal((await handlers['auth:get-admin-session'](event)).ok, true)
  await handlers['auth:logout'](event)
  assert.equal((await handlers['auth:get-session'](event)).data, null)
})
