import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { openDatabase } from '../src/main/database/connection.js'
import { createAuthService } from '../src/main/services/authService.js'
import { createAdminService } from '../src/main/services/adminService.js'
import { createReportService, MAX_EXPORT_ROWS } from '../src/main/services/reportService.js'
import { validateAttendanceFilters } from '../src/main/services/attendanceFilters.js'
import { createReportHandlers } from '../src/main/ipc/reportHandlers.js'

const fixtures = []
// ExcelJS interpreta el formato [h]:mm:ss como Date al leer. El XML conserva un número.
const excelNumber = (value) =>
  value instanceof Date ? (value.getTime() - Date.UTC(1899, 11, 30)) / 86400000 : value
const hour = 3600000
const t = (value) => Date.parse(value)
const password = 'Frase temporal de prueba 2026!'
const codeError = (code) => (error) => error.code === code
async function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'asistencia-reports-'))
  const database = openDatabase(directory)
  const clock = () => t('2026-12-28T18:00:00Z')
  const auth = createAuthService({ database, clock, passwordRounds: 4 })
  fixtures.push({ directory, database, auth })
  const admin = await auth.setupInitialAdmin({
    code: 'ADM',
    names: 'Cuenta',
    surnames: 'De prueba',
    rank: 'Teniente',
    password,
    confirmPassword: password
  })
  const login = (owner = 1, scope = 'administration') =>
    auth.login(owner, { code: 'ADM', password, scope })
  await login()
  const adminService = createAdminService({ database, authService: auth, clock, passwordRounds: 4 })
  const { user } = await adminService.createUser(1, {
    code: '001_02',
    names: '=José',
    surnames: 'Muñoz',
    rank: 'Capitán',
    role: 'BOMBERO',
    active: true,
    password,
    confirmPassword: password
  })
  const destination = join(directory, 'reporte.xlsx')
  let chooserCount = 0
  const service = (
    selectFile = async () => {
      chooserCount++
      return { canceled: false, filePath: destination }
    }
  ) => createReportService({ database, authService: auth, clock, selectFile })
  return {
    directory,
    database,
    clock,
    auth,
    admin,
    user,
    login,
    adminService,
    destination,
    service,
    chooserCount: () => chooserCount
  }
}
afterEach(() => {
  for (const f of fixtures.splice(0)) {
    f.auth.clear()
    if (f.database.open) f.database.close()
    rmSync(f.directory, { recursive: true, force: true })
  }
})
function insert(database, user, start, end) {
  const id = randomUUID()
  database
    .prepare(
      'INSERT INTO asistencias (id,usuario_id,entrada_en,salida_en,creado_en,actualizado_en) VALUES (?,?,?,?,?,?)'
    )
    .run(id, user.id, start, end, start, end ?? start)
  return id
}
const period = { fromDate: '2026-12-27', toDate: '2026-12-27' }

test('fechas valida calendario, límites inclusivos de Lima y criterios estrictos', () => {
  const c = validateAttendanceFilters({ fromDate: '2024-02-29', toDate: '2024-02-29' })
  assert.equal(c.start, t('2024-02-29T05:00:00Z'))
  assert.equal(c.end, t('2024-03-01T05:00:00Z'))
  for (const input of [
    { fromDate: '2026-02-29' },
    { toDate: '2026-04-31' },
    { fromDate: '1969-12-31' },
    { fromDate: '2026-12-28', toDate: '2026-12-27' },
    { status: 'invalid' },
    { page: 1.5 },
    { filePath: '/tmp/arbitrary' },
    { name: ['José'] }
  ])
    assert.throws(() => validateAttendanceFilters(input), codeError('VALIDATION_ERROR'))
  assert.throws(() => validateAttendanceFilters({ page: 1 }, false), codeError('VALIDATION_ERROR'))
})

test('historial y resumen comparten filtros; guardias cruzadas se recortan sin incluir extremos adyacentes', async () => {
  const f = await setup()
  const start = t('2026-12-27T05:00:00Z'),
    end = start + 24 * hour
  const crossing = insert(f.database, f.user, start - 2 * hour, end + 3 * hour)
  insert(f.database, f.user, start - 3 * hour, start)
  insert(f.database, f.user, end, end + hour)
  const zero = insert(f.database, f.user, start, start)
  insert(f.database, f.user, end, end)
  const criteria = {
    ...period,
    code: '001_',
    name: 'jose munoz',
    rank: 'CAPITAN',
    status: 'closed'
  }
  const history = f.adminService.listAttendance(1, criteria)
  const preview = f.service().getPreview(1, criteria)
  assert.deepEqual(new Set(history.rows.map((r) => r.id)), new Set([crossing, zero]))
  assert.equal(history.summary.periodMilliseconds, 24 * hour)
  assert.equal(history.summary.durationMilliseconds, 29 * hour)
  assert.deepEqual(history.summary, preview.summary)
  assert.equal(preview.rows[0].attendanceCount, 2)
  assert.equal(f.adminService.listAttendance(1, { code: '%' }).total, 0)
  assert.equal(f.adminService.listAttendance(1, { name: "' OR 1=1 --" }).total, 0)
  assert.equal(f.adminService.listAttendance(1, { code: '_' }).total, 5)
  assert.equal(f.adminService.listAttendance(1, { ...criteria, rank: 'Teniente' }).total, 0)
  assert.deepEqual(f.service().getFilterOptions(1).ranks.sort(), ['Capitán', 'Teniente'])
})

test('asistencias abiertas usan un corte común; distingue horas del periodo y permanencia completa', async () => {
  const f = await setup()
  insert(f.database, f.user, t('2026-12-26T05:00:00Z'), null)
  const preview = f.service().getPreview(1, { ...period, status: 'open' })
  assert.equal(preview.asOf, f.clock())
  assert.equal(preview.summary.periodMilliseconds, 24 * hour)
  assert.equal(preview.summary.durationMilliseconds, 61 * hour)
  assert.equal(preview.summary.openCount, 1)
  assert.equal(
    f.service().getPreview(1, { ...period, status: 'closed' }).summary.attendanceCount,
    0
  )
})

test('Excel real exporta todas las páginas, conserva códigos/textos, fechas civiles de Lima y horas mayores a 24', async () => {
  const f = await setup()
  const start = t('2026-12-27T05:00:00Z')
  for (let index = 0; index < 27; index++)
    insert(f.database, f.user, start + index * 60000, start + index * 60000 + 30000)
  insert(f.database, f.admin, start - 3 * hour, start + 26 * hour)
  const criteria = { fromDate: '2026-12-27' }
  assert.equal(f.adminService.listAttendance(1, criteria).rows.length, 25)
  const result = await f.service().exportExcel(1, criteria)
  assert.equal(result.attendanceCount, 28)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(f.destination)
  assert.deepEqual(
    workbook.worksheets.map((s) => s.name),
    ['Resumen', 'Asistencias', 'Criterios']
  )
  const detail = workbook.getWorksheet('Asistencias'),
    summary = workbook.getWorksheet('Resumen')
  assert.equal(detail.rowCount, 34)
  const personRow = Array.from({ length: 28 }, (_, i) => detail.getRow(7 + i)).find(
    (r) => r.getCell(1).value === '001_02'
  )
  assert.ok(personRow)
  assert.equal(personRow.getCell(3).value, '=José Muñoz')
  assert.equal(personRow.getCell(3).type, ExcelJS.ValueType.String)
  assert.equal(
    personRow.getCell(4).value.toISOString(),
    new Date(start + 26 * 60000 - 5 * hour).toISOString()
  )
  const adminRow = Array.from({ length: 28 }, (_, i) => detail.getRow(7 + i)).find(
    (r) => r.getCell(1).value === 'ADM'
  )
  assert.equal(adminRow.getCell(7).numFmt, '[h]:mm:ss')
  assert.ok(Math.abs(excelNumber(adminRow.getCell(7).value) * 24 - 29) < 1e-9)
  assert.ok(Math.abs(excelNumber(adminRow.getCell(8).value) * 24 - 26) < 1e-9)
  const total = summary.getRow(summary.rowCount)
  assert.equal(total.getCell(4).value, 28)
  assert.ok(Math.abs(total.getCell(8).value - (26 + 27 / 120)) < 1e-9)
  assert.equal(detail.autoFilter, 'A6:J34')
  const archive = await JSZip.loadAsync(readFileSync(f.destination))
  const xml = await archive.file('xl/worksheets/sheet2.xml').async('string')
  assert.match(xml, /<c r="G34" s="\d+"><v>1\.2083333333333333<\/v><\/c>/)
  assert.ok(!xml.includes('<f>'))
  const audit = f.database
    .prepare("SELECT datos_nuevos FROM auditoria WHERE accion='EXPORTAR_REPORTE'")
    .get().datos_nuevos
  assert.equal(JSON.parse(audit).attendanceCount, 28)
  assert.ok(!audit.includes(password) && !audit.includes('contrasena_hash'))
})

test('libro vacío y asistencia abierta exportan sin totales inválidos ni salida inventada', async () => {
  const f = await setup()
  await f.service().exportExcel(1, {})
  let workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(f.destination)
  assert.equal(excelNumber(workbook.getWorksheet('Resumen').getRow(7).getCell(7).value), 0)
  rmSync(f.destination)
  insert(f.database, f.user, f.clock() - hour, null)
  await f.service().exportExcel(1, { status: 'open' })
  workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(f.destination)
  assert.equal(workbook.getWorksheet('Asistencias').getCell('E7').value, null)
  assert.equal(workbook.getWorksheet('Asistencias').getCell('F7').value, 'En curso')
})

test('lectura/exportación requieren ADMIN administrativo y rechazan rutas o paginación en exportación', async () => {
  const f = await setup(),
    reports = f.service()
  const calls = [
    () => reports.getPreview(2, {}),
    () => reports.getFilterOptions(2),
    () => reports.exportExcel(2, {})
  ]
  for (const call of calls)
    await assert.rejects(Promise.resolve().then(call), codeError('SESSION_EXPIRED'))
  await f.login(2, 'attendance')
  for (const call of calls)
    await assert.rejects(Promise.resolve().then(call), codeError('FORBIDDEN'))
  await f.auth.login(2, { code: '001_02', password, scope: 'attendance' })
  for (const call of calls)
    await assert.rejects(Promise.resolve().then(call), codeError('FORBIDDEN'))
  await assert.rejects(
    reports.exportExcel(1, { filePath: f.destination }),
    codeError('VALIDATION_ERROR')
  )
  await assert.rejects(reports.exportExcel(1, { page: 2 }), codeError('VALIDATION_ERROR'))
  assert.equal(f.chooserCount(), 0)
})

test('cancelación y archivos existentes conservan datos y no generan auditoría de exportación', async () => {
  const f = await setup()
  assert.deepEqual(await f.service(async () => ({ canceled: true })).exportExcel(1, {}), {
    canceled: true
  })
  assert.equal(existsSync(f.destination), false)
  writeFileSync(f.destination, 'conservar')
  await assert.rejects(f.service().exportExcel(1, {}), codeError('FILE_EXISTS'))
  assert.equal(readFileSync(f.destination, 'utf8'), 'conservar')
  assert.equal(
    f.database.prepare("SELECT count(*) AS n FROM auditoria WHERE accion='EXPORTAR_REPORTE'").get()
      .n,
    0
  )
})

test('sesión revocada/reemplazada durante selector o generación impide crear el Excel', async () => {
  const f = await setup()
  await assert.rejects(
    f
      .service(async () => {
        f.auth.logout(1)
        return { filePath: f.destination }
      })
      .exportExcel(1, {}),
    codeError('SESSION_EXPIRED')
  )
  assert.equal(existsSync(f.destination), false)
  await f.login()
  await assert.rejects(
    f
      .service(async () => {
        await f.login()
        return { filePath: f.destination }
      })
      .exportExcel(1, {}),
    codeError('AUTH_CANCELLED')
  )
  assert.equal(existsSync(f.destination), false)
  const pending = f.service().exportExcel(1, {})
  setImmediate(() => f.auth.logout(1))
  await assert.rejects(pending, codeError('SESSION_EXPIRED'))
  assert.equal(existsSync(f.destination), false)
})

test('auditoría fallida elimina el archivo creado; solo permite una exportación en curso', async () => {
  const f = await setup()
  let release
  const service = f.service(
    () =>
      new Promise((resolve) => {
        release = resolve
      })
  )
  const pending = service.exportExcel(1, {})
  await assert.rejects(service.exportExcel(1, {}), codeError('BUSY'))
  release({ canceled: true })
  await pending
  f.database.exec(
    "CREATE TRIGGER fail_export_audit BEFORE INSERT ON auditoria BEGIN SELECT RAISE(ABORT, 'audit failure'); END"
  )
  await assert.rejects(f.service().exportExcel(1, {}), /audit failure/)
  assert.equal(existsSync(f.destination), false)
})

test('límite de exportación rechaza el exceso antes y después del selector sin truncar resultados', async () => {
  const f = await setup()
  const statement = f.database.prepare(
    'INSERT INTO asistencias (id,usuario_id,entrada_en,salida_en,creado_en,actualizado_en) VALUES (?,?,?,?,?,?)'
  )
  f.database.transaction(() => {
    for (let i = 0; i < MAX_EXPORT_ROWS; i++) statement.run(randomUUID(), f.user.id, i, i, i, i)
  })()
  const service = f.service(async () => {
    statement.run(randomUUID(), f.user.id, 1, 1, 1, 1)
    return { filePath: f.destination }
  })
  await assert.rejects(service.exportExcel(1, {}), codeError('REPORT_TOO_LARGE'))
  assert.equal(existsSync(f.destination), false)
  await assert.rejects(f.service().exportExcel(1, {}), codeError('REPORT_TOO_LARGE'))
  assert.equal(f.chooserCount(), 0)
  assert.equal(f.service().getPreview(1, {}).summary.attendanceCount, MAX_EXPORT_ROWS + 1)
})

test('IPC de reportes valida ventana, frame y argumentos; no expone IPC genérico', async () => {
  const f = await setup()
  const mainFrame = { url: 'file:///app/index.html' }
  const window = { isDestroyed: () => false, webContents: { id: 1, mainFrame } }
  const event = { sender: window.webContents, senderFrame: mainFrame }
  const handlers = createReportHandlers({
    getWindow: () => window,
    rendererUrl: mainFrame.url,
    reportService: f.service(async () => ({ canceled: true }))
  })
  assert.equal((await handlers['reports:get-preview'](event, {})).ok, true)
  await assert.rejects(
    handlers['reports:get-preview']({ ...event, senderFrame: { url: mainFrame.url } }, {}),
    /no permitida/
  )
  await assert.rejects(handlers['reports:export-excel'](event, {}, f.destination), /no permitida/)
  assert.equal(
    (await handlers['reports:export-excel'](event, { filePath: f.destination })).code,
    'VALIDATION_ERROR'
  )
  f.auth.logout(1)
  assert.equal((await handlers['reports:get-filter-options'](event)).code, 'SESSION_EXPIRED')
})

test('fechas Excel permanecen en Lima con otra zona del sistema y se incluye personal desactivado', async () => {
  const f = await setup()
  const entered = t('2026-12-27T04:15:30.125Z')
  insert(f.database, f.user, entered, entered + hour)
  f.database.prepare('UPDATE usuarios SET activo=0 WHERE id=?').run(f.user.id)
  const previousZone = process.env.TZ
  try {
    for (const zone of ['UTC', 'Asia/Tokyo']) {
      process.env.TZ = zone
      await f.service().exportExcel(1, { code: '001_02' })
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.readFile(f.destination)
      assert.equal(
        workbook.getWorksheet('Asistencias').getCell('D7').value.toISOString(),
        '2026-12-26T23:15:30.125Z'
      )
      assert.equal(workbook.getWorksheet('Resumen').getCell('D7').value, 1)
      rmSync(f.destination)
    }
  } finally {
    if (previousZone === undefined) delete process.env.TZ
    else process.env.TZ = previousZone
  }
})

test('resumen pagina integrantes sin duplicados y la exportación conserva a todos', async () => {
  const f = await setup()
  const hash = f.database
    .prepare('SELECT contrasena_hash FROM usuarios WHERE id=?')
    .get(f.user.id).contrasena_hash
  const addUser = f.database.prepare(
    "INSERT INTO usuarios (id,codigo,grado,nombres,apellidos,contrasena_hash,rol,activo,creado_en,actualizado_en) VALUES (?,?,'Seccionario','Persona','De prueba',?,'BOMBERO',1,0,0)"
  )
  f.database.transaction(() => {
    for (let i = 0; i < 26; i++) {
      const user = { id: randomUUID() }
      addUser.run(user.id, 'P' + i, hash)
      insert(f.database, user, f.clock() - hour, f.clock())
    }
  })()
  const service = f.service()
  const first = service.getPreview(1, { page: 1 }),
    second = service.getPreview(1, { page: 2 })
  assert.equal(first.total, 26)
  assert.equal(first.rows.length, 25)
  assert.equal(second.rows.length, 1)
  assert.equal(new Set([...first.rows, ...second.rows].map((row) => row.userId)).size, 26)
  const result = await service.exportExcel(1, {})
  assert.equal(result.userCount, 26)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(f.destination)
  assert.equal(workbook.getWorksheet('Resumen').rowCount, 33)
  assert.equal(workbook.getWorksheet('Resumen').getCell('D33').value, 26)
})
