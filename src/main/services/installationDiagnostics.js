import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'

// Solo se invoca con --diagnostico, después de fijar un perfil temporal nuevo en main.
// Utiliza los mismos IPC de la interfaz y no importa credenciales ni inicia sincronización.
export async function runInstallationDiagnostics({ window, database, safeStorage, version }) {
  const checks = []
  async function evaluate(expression) {
    return window.webContents.executeJavaScript(expression)
  }
  async function api(expression) {
    const response = await evaluate(expression)
    assert.equal(response?.ok, true, response?.code ?? 'IPC sin respuesta')
    return response.data
  }
  const profile = {
    code: 'DIAG',
    rank: 'Seccionario',
    names: 'Cuenta',
    surnames: 'De diagnóstico temporal',
    password: 'Prueba temporal de instalacion 2026!',
    confirmPassword: 'Prueba temporal de instalacion 2026!'
  }
  assert.equal((await api('window.authApi.getSetupStatus()')).needsSetup, true)
  await api(`window.authApi.setupInitialAdmin(${JSON.stringify(profile)})`)
  checks.push('asistente y bcrypt')
  await api(
    `window.authApi.login(${JSON.stringify({ code: profile.code, password: profile.password, scope: 'attendance' })})`
  )
  const entry = await api('window.attendanceApi.registerEntry()')
  assert.equal((await api('window.attendanceApi.getDashboardSummary()')).personnel.length, 1)
  await api(
    `window.authApi.login(${JSON.stringify({ code: profile.code, password: profile.password, scope: 'attendance' })})`
  )
  await api(`window.attendanceApi.registerExit(${JSON.stringify(entry.attendanceId)})`)
  assert.equal((await api('window.attendanceApi.getDashboardSummary()')).personnel.length, 0)
  checks.push('entrada y salida SQLite')
  await api(
    `window.authApi.login(${JSON.stringify({ code: profile.code, password: profile.password, scope: 'administration' })})`
  )
  const history = await api('window.adminApi.listAttendance({page:1})')
  assert.equal(history.total, 1)
  assert.equal((await api('window.reportsApi.getPreview({})')).summary.attendanceCount, 1)
  assert.equal((await api('window.syncApi.getSettings()')).enabled, false)
  checks.push('administración, reportes y cola local')
  const workbook = new ExcelJS.Workbook()
  workbook.addWorksheet('Prueba').addRow(['DIAG', 27])
  assert.ok((await workbook.xlsx.writeBuffer()).byteLength > 1000)
  checks.push('ExcelJS')
  assert.equal(await safeStorage.isAsyncEncryptionAvailable(), true)
  const cipher = await safeStorage.encryptStringAsync('DIAGNOSTICO-SIN-CREDENCIAL')
  assert.equal((await safeStorage.decryptStringAsync(cipher)).result, 'DIAGNOSTICO-SIN-CREDENCIAL')
  checks.push('cifrado del sistema')
  assert.equal(await evaluate('typeof require'), 'undefined')
  assert.equal(await evaluate('typeof process'), 'undefined')
  assert.match(await evaluate('document.documentElement.lang'), /^es(?:-|$)/)
  assert.equal(await evaluate('document.styleSheets.length > 0'), true)
  checks.push('renderer y aislamiento')
  assert.equal(database.pragma('quick_check', { simple: true }), 'ok')
  await api('window.authApi.logout()')
  checks.push('integridad y cierre de sesión')
  const loaded = once(window.webContents, 'did-finish-load')
  window.webContents.reload()
  await loaded
  async function waitFor(expression) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(expression)) return
      await setTimeout(50)
    }
    throw new Error('No se pudo verificar la interfaz de identidad.')
  }
  await waitFor('Boolean(document.querySelector(".system-about-trigger"))')
  assert.equal(await evaluate('window.appInfo.version'), version)
  await waitFor('document.querySelector(".company-symbol").complete')
  assert.equal(await evaluate('document.querySelector(".company-symbol").naturalWidth'), 1105)
  assert.equal(await evaluate('document.querySelector(".company-symbol").naturalHeight'), 1423)
  assert.equal(
    await evaluate('document.querySelector(".system-about-popover").matches(":popover-open")'),
    false
  )
  assert.equal(await evaluate('document.body.innerText.includes("Edu Rubinho Puma Ccama")'), false)
  await evaluate('document.querySelector(".system-about-trigger").click()')
  await waitFor('document.querySelector(".system-about-popover").matches(":popover-open")')
  assert.equal(
    await evaluate('document.querySelector(".system-about-version").textContent'),
    'Versión ' + version
  )
  assert.equal(
    await evaluate('document.querySelector(".system-about-author").textContent'),
    'Edu Rubinho Puma Ccama'
  )
  await evaluate('document.querySelector(".system-about-trigger").click()')
  await waitFor('!document.querySelector(".system-about-popover").matches(":popover-open")')
  checks.push('escudo, créditos y versión del paquete')
  return {
    ok: true,
    platform: process.platform,
    arch: process.arch,
    schema: database.pragma('user_version', { simple: true }),
    checks
  }
}
