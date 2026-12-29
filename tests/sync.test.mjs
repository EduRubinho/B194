import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'
import { openDatabase, getDatabasePath } from '../src/main/database/connection.js'
import { migrations } from '../src/main/database/migrations.js'
import { createAuthService } from '../src/main/services/authService.js'
import { createAdminService } from '../src/main/services/adminService.js'
import { createAttendanceService } from '../src/main/services/attendanceService.js'
import { createSyncService } from '../src/main/sync/syncService.js'
import { createSyncRepository } from '../src/main/sync/syncRepository.js'
import {
  createGoogleSheetsClient,
  SYNC_HEADERS,
  syncSheetTitle
} from '../src/main/sync/googleSheetsClient.js'
import { createCredentialVault } from '../src/main/sync/credentialVault.js'
import { validateGoogleCredential, validateSyncSettings } from '../src/main/sync/syncValidation.js'
import { createSyncHandlers } from '../src/main/ipc/syncHandlers.js'
import { createFakeSheets } from './helpers/fakeSheets.mjs'

const password = 'Frase temporal de prueba 2026!'
const spreadsheet = 'Hoja-de-pruebas-000000000000000000'
const fixtures = []
const codeError = (code) => (error) => error.code === code
const hour = 3600000
const credentialEmail = 'fixture@asistencia-pruebas.iam.gserviceaccount.com'
async function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'asistencia-sync-'))
  const database = openDatabase(directory)
  let timestamp = Date.parse('2026-12-28T18:00:00Z'),
    online = true
  const clock = () => timestamp
  const auth = createAuthService({ database, clock, passwordRounds: 4 })
  const admin = await auth.setupInitialAdmin({
    code: 'ADM',
    rank: 'Teniente',
    names: '=Nombre',
    surnames: 'De prueba',
    password,
    confirmPassword: password
  })
  const login = (owner = 1, scope = 'administration') =>
    auth.login(owner, { code: 'ADM', password, scope })
  await login()
  const remote = createFakeSheets(),
    records = createSyncRepository(database)
  const vault = {
    importFile: async () => ({
      canceled: false,
      email: credentialEmail,
      encrypted: 'CREDENCIAL-CIFRADA-DE-PRUEBA'
    }),
    decrypt: async () => ({ client_email: credentialEmail, private_key: 'No es una clave real' })
  }
  const serviceOptions = {
    database,
    authService: auth,
    vault,
    createClient: () => createGoogleSheetsClient({ request: remote.request }),
    isOnline: () => online,
    clock,
    random: () => 0
  }
  const service = createSyncService(serviceOptions)
  const adminService = createAdminService({ database, authService: auth, clock, passwordRounds: 4 })
  fixtures.push({ database, directory, auth, services: [service] })
  async function configure(enabled = false) {
    await service.importCredential(1)
    service.saveSettings(1, {
      spreadsheet,
      enabled,
      expectedVersion: service.getSettings(1).version
    })
  }
  function add(entry = clock() - hour, exit = clock()) {
    const id = randomUUID()
    database
      .prepare(
        'INSERT INTO asistencias (id,usuario_id,entrada_en,salida_en,creado_en,actualizado_en) VALUES (?,?,?,?,?,?)'
      )
      .run(id, admin.id, entry, exit, entry, exit ?? entry)
    return id
  }
  const sheet = () => remote.sheets.get(syncSheetTitle(records.sourceId))
  return {
    directory,
    database,
    clock,
    auth,
    admin,
    login,
    remote,
    service,
    adminService,
    records,
    vault,
    serviceOptions,
    add,
    sheet,
    configure,
    online: (value) => {
      online = value
    },
    advance: (value) => {
      timestamp += value
    },
    anotherService: () => {
      const result = createSyncService(serviceOptions)
      fixtures.at(-1).services.push(result)
      return result
    }
  }
}
afterEach(() => {
  for (const f of fixtures.splice(0)) {
    f.services.forEach((s) => s.dispose())
    f.auth.clear()
    if (f.database.open) f.database.close()
    rmSync(f.directory, { recursive: true, force: true })
  }
})

test('configuración valida enlaces de Google y no acepta URLs ajenas, rutas, claves o campos extra', () => {
  const value = validateSyncSettings({
    spreadsheet: `https://docs.google.com/spreadsheets/d/${spreadsheet}/edit?usp=sharing`,
    enabled: false,
    expectedVersion: 0
  })
  assert.equal(value.spreadsheetId, spreadsheet)
  for (const input of [
    { spreadsheet: 'https://evil.test/spreadsheets/d/' + spreadsheet },
    { spreadsheet: 'file:///private/secret' },
    { spreadsheet: 'https://docs.google.com.evil.test/spreadsheets/d/' + spreadsheet },
    { spreadsheet: '', enabled: true },
    { filePath: '/private/secret' },
    { private_key: 'secret' },
    { expectedVersion: -1 }
  ])
    assert.throws(
      () => validateSyncSettings({ spreadsheet, enabled: false, expectedVersion: 0, ...input }),
      codeError('VALIDATION_ERROR')
    )
})

test('sin configurar no usa Google y el estado público no incluye destino, correo ni credenciales', async () => {
  const f = await setup()
  f.add()
  assert.equal((await f.service.tick()).skipped, true)
  assert.equal(f.remote.calls.length, 0)
  await assert.rejects(f.service.synchronize(1), codeError('SYNC_NOT_CONFIGURED'))
  await f.configure()
  const status = f.service.getPublicStatus()
  assert.equal(status.pending, 1)
  assert.equal(status.state, 'paused')
  assert.ok(!JSON.stringify(status).includes(spreadsheet))
  assert.ok(!JSON.stringify(status).includes(credentialEmail))
  assert.ok(!JSON.stringify(f.service.getSettings(1)).includes('CREDENCIAL-CIFRADA'))
})

test('envío real del adaptador API crea pestaña propia y actualiza por UUID sin enviar contraseñas ni fórmulas', async () => {
  const f = await setup()
  const attendanceId = f.add()
  await f.configure()
  const result = await f.service.synchronize(1)
  assert.equal(result.acknowledged, 1)
  assert.equal(f.records.pendingCount(), 0)
  assert.deepEqual(f.sheet().rows[1], SYNC_HEADERS)
  const row = f.sheet().rows[2]
  assert.equal(row[0], attendanceId)
  assert.equal(row[4], '=Nombre De prueba')
  assert.equal(row[5], '2026-12-28 12:00:00.000')
  assert.equal(row[8], 1)
  assert.equal(row[10], 1)
  const write = f.remote.calls.find((call) => call.path.includes('/values:batchUpdate'))
  assert.equal(write.body.valueInputOption, 'RAW')
  const json = JSON.stringify(f.remote.calls)
  for (const secret of [password, 'contrasena_hash', 'private_key', 'CREDENCIAL-CIFRADA'])
    assert.ok(!json.includes(secret))
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows.length, 3)
})

test('pérdida de respuesta después de escribir se reintenta sin duplicar ni confirmar antes de recibir éxito', async () => {
  const f = await setup()
  f.add()
  await f.configure(true)
  f.remote.afterWrite(() => {
    throw Object.assign(new Error('Respuesta perdida con datos privados'), { code: 'ETIMEDOUT' })
  })
  await assert.rejects(f.service.synchronize(1), codeError('NETWORK_ERROR'))
  assert.equal(f.records.pendingCount(), 1)
  assert.equal(f.sheet().rows.length, 3)
  assert.equal(f.service.getPublicStatus().lastSuccessAt, null)
  f.remote.afterWrite(null)
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows.length, 3)
  assert.equal(f.records.pendingCount(), 0)
})

test('salidas, correcciones y cambios del personal actualizan la misma fila y conservan la revisión pendiente durante el envío', async () => {
  const f = await setup()
  const id = f.add(f.clock() - hour, null)
  await f.configure()
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows[2][6], '')
  f.database
    .prepare('UPDATE asistencias SET salida_en=?,actualizado_en=? WHERE id=?')
    .run(f.clock(), f.clock(), id)
  assert.equal(f.records.pendingCount(), 1)
  f.remote.afterWrite(() => {
    f.database
      .prepare("UPDATE usuarios SET nombres='Nombre actualizado' WHERE id=?")
      .run(f.admin.id)
  })
  const result = await f.service.synchronize(1)
  assert.equal(result.acknowledged, 0)
  assert.equal(f.records.pendingCount(), 1)
  f.remote.afterWrite(null)
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows.length, 3)
  assert.equal(f.sheet().rows[2][4], 'Nombre actualizado De prueba')
  assert.equal(f.sheet().rows[2][7], 'Cerrada')
  f.database.prepare('UPDATE asistencias SET salida_en=NULL WHERE id=?').run(id)
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows[2][6], '')
  assert.equal(f.sheet().rows[2][8], '')
})

test('sin red registra asistencias localmente; la automática respeta pausa y espera antes de reintentar', async () => {
  const f = await setup()
  await f.configure(true)
  f.online(false)
  await f.login(2, 'attendance')
  const attendance = createAttendanceService({
    database: f.database,
    authService: f.auth,
    clock: f.clock
  })
  attendance.registerEntry(2)
  assert.equal(f.records.pendingCount(), 1)
  const first = await f.service.tick()
  assert.equal(first.errorCode, 'OFFLINE')
  assert.equal(f.remote.calls.length, 0)
  assert.equal(f.service.getSettings(1).nextAttemptAt, f.clock() + 60000)
  assert.equal((await f.service.tick()).skipped, true)
  f.online(true)
  f.advance(60000)
  await f.service.tick()
  assert.equal(f.records.pendingCount(), 0)
  f.service.pause(1)
  assert.equal((await f.service.tick()).skipped, true)
})

test('destino nuevo vuelve a enviar todo y recuperar una pestaña borrada repone los UUID sin borrar otras pestañas', async () => {
  const f = await setup()
  f.add()
  await f.configure()
  f.remote.sheets.set('Otra pestaña', {
    properties: {
      sheetId: 1,
      title: 'Otra pestaña',
      gridProperties: { rowCount: 100, columnCount: 20 }
    },
    rows: [['Conservar']]
  })
  await f.service.synchronize(1)
  f.remote.sheets.delete(syncSheetTitle(f.records.sourceId))
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows.length, 3)
  assert.equal(f.records.pendingCount(), 0)
  f.service.saveSettings(1, {
    spreadsheet: spreadsheet + '-otra',
    enabled: false,
    expectedVersion: f.service.getSettings(1).version
  })
  assert.equal(f.records.pendingCount(), 1)
  assert.equal(f.service.getPublicStatus().lastSuccessAt, null)
  await f.service.synchronize(1)
  assert.deepEqual(f.remote.sheets.get('Otra pestaña').rows, [['Conservar']])
})

test('estructura, origen o UUID duplicados detienen envíos sin sobrescribir filas', async () => {
  const f = await setup()
  const id = f.add()
  await f.configure()
  await f.service.synchronize(1)
  f.database.prepare('UPDATE asistencias SET entrada_en=entrada_en-1 WHERE id=?').run(id)
  const original = structuredClone(f.sheet().rows)
  for (const mutate of [
    (rows) => {
      rows[0][1] = randomUUID()
    },
    (rows) => {
      rows[1][0] = 'Otro encabezado'
    },
    (rows) => {
      rows.push(structuredClone(rows[2]))
    }
  ]) {
    f.sheet().rows = structuredClone(original)
    mutate(f.sheet().rows)
    const beforeWrites = f.remote.calls.filter((c) => c.path.includes('/values:batchUpdate')).length
    await assert.rejects(f.service.synchronize(1), codeError('REMOTE_STRUCTURE'))
    assert.equal(
      f.remote.calls.filter((c) => c.path.includes('/values:batchUpdate')).length,
      beforeWrites
    )
    assert.equal(f.records.pendingCount(), 1)
  }
})

test('batch de 250 no pierde el resto y persiste la cola al recrear el servicio', async () => {
  const f = await setup()
  f.database.transaction(() => {
    for (let i = 0; i < 251; i++) f.add(i, i)
  })()
  await f.configure()
  assert.equal((await f.service.synchronize(1)).acknowledged, 250)
  assert.equal(f.records.pendingCount(), 1)
  f.service.dispose()
  const restarted = f.anotherService()
  assert.equal(restarted.getPublicStatus().pending, 1)
  assert.equal((await restarted.synchronize(1)).acknowledged, 1)
  assert.equal(f.sheet().rows.length, 253)
})

test('revocar la sesión durante el envío conserva pendientes; pausar aborta y no confirma una petición tardía', async () => {
  const f = await setup()
  f.add()
  await f.configure(true)
  f.remote.afterWrite(() => f.auth.logout(1))
  await assert.rejects(f.service.synchronize(1), codeError('SESSION_EXPIRED'))
  assert.equal(f.records.pendingCount(), 1)
  f.remote.afterWrite(null)
  await f.login()
  let release
  f.remote.beforeRequest(
    () =>
      new Promise((resolve) => {
        release = resolve
      })
  )
  const pending = f.service.tick()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(f.service.getSettings(1).busy, true)
  f.service.pause(1)
  release()
  assert.equal((await pending).canceled, true)
  assert.equal(f.records.pendingCount(), 1)
  assert.equal(f.service.getSettings(1).enabled, false)
})

test('auditoría fallida revierte confirmaciones locales y el siguiente intento reutiliza el mismo UUID remoto', async () => {
  const f = await setup()
  f.add()
  await f.configure()
  f.database.exec(
    "CREATE TRIGGER fail_sync_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT,'audit failed'); END"
  )
  await assert.rejects(f.service.synchronize(1), codeError('LOCAL_ERROR'))
  assert.equal(f.records.pendingCount(), 1)
  assert.equal(f.service.getPublicStatus().lastSuccessAt, null)
  f.database.exec('DROP TRIGGER fail_sync_audit')
  await f.service.synchronize(1)
  assert.equal(f.sheet().rows.length, 3)
  assert.equal(f.records.pendingCount(), 0)
})

test('permisos, configuración obsoleta y cambios concurrentes protegen credenciales y el destino', async () => {
  const f = await setup()
  const calls = [
    () => f.service.getSettings(2),
    () => f.service.saveSettings(2, {}),
    () => f.service.importCredential(2),
    () => f.service.removeCredential(2),
    () => f.service.synchronize(2),
    () => f.service.pause(2)
  ]
  for (const call of calls)
    await assert.rejects(Promise.resolve().then(call), codeError('SESSION_EXPIRED'))
  await f.login(2, 'attendance')
  for (const call of calls)
    await assert.rejects(Promise.resolve().then(call), codeError('FORBIDDEN'))
  assert.throws(
    () => f.service.saveSettings(1, { spreadsheet, enabled: true, expectedVersion: 0 }),
    codeError('CREDENTIAL_REQUIRED')
  )
  await f.configure()
  assert.throws(
    () => f.service.saveSettings(1, { spreadsheet, enabled: false, expectedVersion: 0 }),
    codeError('CONFLICT')
  )
  f.vault.importFile = async () => {
    f.auth.logout(1)
    return { canceled: false, email: 'No guardar', encrypted: 'No guardar' }
  }
  await assert.rejects(f.service.importCredential(1), codeError('SESSION_EXPIRED'))
  assert.ok(!f.records.getCredential().includes('No guardar'))
})

test('rechazo de Google se sanitiza; errores de permisos no se repiten automáticamente hasta intervención', async () => {
  const f = await setup()
  f.add()
  await f.configure(true)
  f.remote.beforeRequest(() => {
    throw { response: { status: 403, data: { private_key: 'Nunca mostrar' } } }
  })
  await assert.rejects(f.service.synchronize(1), codeError('GOOGLE_PERMISSION'))
  assert.equal(f.service.getSettings(1).nextAttemptAt, Number.MAX_SAFE_INTEGER)
  assert.ok(!JSON.stringify(f.service.getPublicStatus()).includes('Nunca mostrar'))
  assert.equal((await f.service.tick()).skipped, true)
  f.remote.beforeRequest(() => {
    throw { response: { status: 429 } }
  })
  await assert.rejects(f.service.synchronize(1), codeError('GOOGLE_QUOTA'))
  assert.ok(f.service.getSettings(1).nextAttemptAt < Number.MAX_SAFE_INTEGER)
})

test('retirar credencial pausa sin borrar asistencias y no audita material privado', async () => {
  const f = await setup()
  f.add()
  await f.configure(true)
  f.service.removeCredential(1)
  assert.equal(f.records.getCredential(), null)
  assert.equal(f.service.getSettings(1).enabled, false)
  assert.equal(f.records.pendingCount(), 1)
  assert.equal((await f.service.tick()).skipped, true)
  const audit = JSON.stringify(f.database.prepare('SELECT datos_nuevos FROM auditoria').all())
  assert.ok(!audit.includes('CREDENCIAL-CIFRADA') && !audit.includes('private_key'))
})

test('IPC valida frame/ventana y no permite leer rutas del renderer ni importar JSON por argumentos', async () => {
  const f = await setup()
  const mainFrame = { url: 'file:///app/index.html' },
    window = { isDestroyed: () => false, webContents: { id: 1, mainFrame } }
  const event = { sender: window.webContents, senderFrame: mainFrame }
  const handlers = createSyncHandlers({
    getWindow: () => window,
    rendererUrl: mainFrame.url,
    syncService: f.service
  })
  await assert.rejects(
    handlers['sync:get-settings']({ ...event, senderFrame: { url: mainFrame.url } }),
    /no permitida/
  )
  await assert.rejects(
    handlers['sync:import-credential'](event, '/private/key.json'),
    /no permitida/
  )
  f.auth.logout(1)
  assert.equal((await handlers['sync:get-settings'](event)).code, 'SESSION_EXPIRED')
  assert.equal((await handlers['sync:get-public-status'](event)).ok, true)
})

test('migración versión 1 conserva usuarios/asistencias y agrega revisiones de sincronización', async () => {
  const f = await setup()
  f.service.dispose()
  f.database.close()
  const db = new Database(getDatabasePath(f.directory))
  db.exec(
    'DROP TRIGGER personal_cambio_sync; DROP TRIGGER asistencia_cambio_sync; DROP INDEX idx_asistencias_pendientes; ALTER TABLE asistencias DROP COLUMN version_sincronizada; ALTER TABLE asistencias DROP COLUMN version_sincronizacion; PRAGMA user_version=1;'
  )
  const id = randomUUID()
  db.prepare(
    'INSERT INTO asistencias(id,usuario_id,entrada_en,salida_en,sincronizado_en,creado_en,actualizado_en) VALUES(?,?,?,?,?,?,?)'
  ).run(id, f.admin.id, 1, 2, 3, 1, 2)
  db.close()
  const reopened = openDatabase(f.directory)
  try {
    assert.equal(reopened.pragma('user_version', { simple: true }), 2)
    assert.equal(reopened.prepare('SELECT count(*) AS n FROM usuarios').get().n, 1)
    const row = reopened.prepare('SELECT * FROM asistencias WHERE id=?').get(id)
    assert.equal(row.entrada_en, 1)
    assert.equal(row.salida_en, 2)
    assert.equal(row.version_sincronizacion, 1)
    assert.equal(row.version_sincronizada, 0)
    assert.equal(row.sincronizado_en, null)
  } finally {
    reopened.close()
  }
  assert.equal(migrations.length, 2)
})

test('vault valida el JSON antes de cifrar y nunca acepta credenciales externas ni endpoints arbitrarios', async () => {
  const f = await setup()
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
    publicKeyEncoding: { format: 'pem', type: 'spki' }
  })
  const file = join(f.directory, 'credencial-fixture.json')
  const json = {
    type: 'service_account',
    client_email: credentialEmail,
    private_key: privateKey,
    token_uri: 'https://evil.test/token'
  }
  writeFileSync(file, JSON.stringify(json), { mode: 0o600 })
  const valid = validateGoogleCredential(JSON.stringify(json))
  assert.equal(valid.token_uri, undefined)
  assert.throws(
    () => validateGoogleCredential('{"type":"external_account"}'),
    codeError('INVALID_CREDENTIAL')
  )
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (value) => Buffer.from(value).reverse(),
    decryptStringAsync: async (value) => ({ result: Buffer.from(value).reverse().toString() })
  }
  const vault = createCredentialVault({
    safeStorage,
    selectFile: async () => ({ filePaths: [file] })
  })
  const result = await vault.importFile()
  assert.ok(!result.encrypted.includes('PRIVATE KEY'))
  assert.deepEqual(await vault.decrypt(result.encrypted), valid)
  safeStorage.isAsyncEncryptionAvailable = async () => false
  await assert.rejects(vault.importFile(), codeError('SECURE_STORAGE_UNAVAILABLE'))
  await assert.rejects(vault.decrypt(result.encrypted), codeError('CREDENTIAL_LOCKED'))
  writeFileSync(file, 'x'.repeat(65537))
  await assert.rejects(vault.importFile(), codeError('INVALID_CREDENTIAL'))
})

test('crecer la pestaña preserva filas existentes y el límite remoto bloquea nuevas altas sin truncarlas', async () => {
  const f = await setup()
  const id = f.add()
  await f.configure()
  await f.service.synchronize(1)
  f.sheet().properties.gridProperties.rowCount = 3
  f.add(f.clock() - 3 * hour, f.clock() - 2 * hour)
  await f.service.synchronize(1)
  assert.ok(f.sheet().properties.gridProperties.rowCount > 3)
  assert.equal(f.sheet().rows[2][0], id)
  assert.equal(f.sheet().rows.length, 4)
  f.sheet().properties.gridProperties.rowCount = 100003
  f.database.prepare('UPDATE asistencias SET entrada_en=entrada_en-1 WHERE id=?').run(id)
  await assert.rejects(f.service.synchronize(1), codeError('REMOTE_LIMIT'))
  assert.equal(f.records.pendingCount(), 1)
})

test('cerrar el servicio durante la red impide cualquier escritura posterior sobre una base cerrada', async () => {
  const f = await setup()
  f.add()
  await f.configure(true)
  let release
  f.remote.beforeRequest(
    () =>
      new Promise((resolve) => {
        release = resolve
      })
  )
  const pending = f.service.tick()
  await new Promise((resolve) => setImmediate(resolve))
  f.service.dispose()
  f.database.close()
  release()
  assert.equal((await pending).canceled, true)
})
