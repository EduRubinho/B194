import { app, BrowserWindow, dialog, ipcMain, session, safeStorage, net } from 'electron'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { runInstallationDiagnostics } from './services/installationDiagnostics.js'
import { pathToFileURL } from 'node:url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { openDatabase } from './database/connection.js'
import { createDashboardRepository } from './repositories/dashboardRepository.js'
import { createDashboardHandler, DASHBOARD_CHANNEL } from './ipc/dashboardHandlers.js'
import { createAuthService } from './services/authService.js'
import { createAuthHandlers } from './ipc/authHandlers.js'
import { createAttendanceService } from './services/attendanceService.js'
import { createAttendanceHandlers } from './ipc/attendanceHandlers.js'
import { createReportService } from './services/reportService.js'
import { createReportHandlers } from './ipc/reportHandlers.js'
import { createAdminService } from './services/adminService.js'
import { createBackupService } from './services/backupService.js'
import { createAdminHandlers } from './ipc/adminHandlers.js'
import { createSyncService } from './sync/syncService.js'
import { createCredentialVault } from './sync/credentialVault.js'
import { createGoogleSheetsClient } from './sync/googleSheetsClient.js'
import { createSyncHandlers } from './ipc/syncHandlers.js'
import appIcon from '../../build/icon.png?asset'

const rendererUrl =
  is.dev && process.env.ELECTRON_RENDERER_URL
    ? process.env.ELECTRON_RENDERER_URL
    : pathToFileURL(join(__dirname, '../renderer/index.html')).href

// Ruta estable: el nombre comercial y la carpeta de instalación no cambian los datos.
const diagnosticMode = process.argv.includes('--diagnostico')
const diagnosticDirectory = diagnosticMode
  ? mkdtempSync(join(tmpdir(), 'asistencia-diagnostico-'))
  : null
const dataDirectory = diagnosticDirectory ?? join(app.getPath('appData'), 'sistema-asistencia')
mkdirSync(dataDirectory, { recursive: true, mode: 0o700 })
app.setPath('userData', dataDirectory)

let mainWindow = null
let database = null
let authService = null
let authChannels = []
let attendanceChannels = []
let adminChannels = []
let reportChannels = []
let syncChannels = []
let syncService = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    title: 'Control de asistencia | Bomberos',
    icon: appIcon,
    backgroundColor: '#f3f4f6',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    if (!diagnosticMode) mainWindow.show()
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault())
  const ownerId = mainWindow.webContents.id
  mainWindow.webContents.on('did-navigate', () => authService?.logout(ownerId))
  mainWindow.webContents.on('render-process-gone', () => authService?.logout(ownerId))
  mainWindow.on('closed', () => {
    authService?.logout(ownerId)
    mainWindow = null
  })

  return mainWindow.loadURL(rendererUrl)
}

async function initializeApp() {
  await app.whenReady()
  electronApp.setAppUserModelId('pe.bomberos.asistencia')
  if (process.platform === 'darwin') app.dock?.setIcon(appIcon)

  // Esta fase no utiliza cámara, micrófono, ubicación ni otros permisos web.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })
  session.defaultSession.setPermissionCheckHandler(() => false)

  app.on('browser-window-created', (_event, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  database = openDatabase(app.getPath('userData'))
  authService = createAuthService({ database })
  const dashboardRepository = createDashboardRepository(database)
  ipcMain.handle(
    DASHBOARD_CHANNEL,
    createDashboardHandler({ getWindow: () => mainWindow, rendererUrl, dashboardRepository })
  )

  const authHandlers = createAuthHandlers({ getWindow: () => mainWindow, rendererUrl, authService })
  authChannels = Object.keys(authHandlers)
  for (const [channel, handler] of Object.entries(authHandlers)) ipcMain.handle(channel, handler)

  const attendanceService = createAttendanceService({ database, authService })
  const attendanceHandlers = createAttendanceHandlers({
    getWindow: () => mainWindow,
    rendererUrl,
    attendanceService
  })
  attendanceChannels = Object.keys(attendanceHandlers)
  for (const [channel, handler] of Object.entries(attendanceHandlers))
    ipcMain.handle(channel, handler)

  const adminService = createAdminService({ database, authService })
  const backupService = createBackupService({
    database,
    authService,
    selectFile: () =>
      dialog.showSaveDialog(mainWindow, {
        title: 'Guardar copia de seguridad',
        defaultPath: join(
          app.getPath('documents'),
          `asistencia-${new Date().toISOString().replaceAll(':', '-')}.sqlite`
        ),
        buttonLabel: 'Guardar copia',
        filters: [{ name: 'Base de datos SQLite', extensions: ['sqlite'] }]
      })
  })
  const adminHandlers = createAdminHandlers({
    getWindow: () => mainWindow,
    rendererUrl,
    adminService,
    backupService
  })
  adminChannels = Object.keys(adminHandlers)
  for (const [channel, handler] of Object.entries(adminHandlers)) ipcMain.handle(channel, handler)

  const reportService = createReportService({
    database,
    authService,
    selectFile: () =>
      dialog.showSaveDialog(mainWindow, {
        title: 'Exportar reporte de asistencias',
        defaultPath: join(
          app.getPath('documents'),
          `reporte-asistencia-${new Date().toISOString().replaceAll(':', '-')}.xlsx`
        ),
        buttonLabel: 'Exportar Excel',
        filters: [{ name: 'Libro de Excel', extensions: ['xlsx'] }]
      })
  })
  const reportHandlers = createReportHandlers({
    getWindow: () => mainWindow,
    rendererUrl,
    reportService
  })
  reportChannels = Object.keys(reportHandlers)
  for (const [channel, handler] of Object.entries(reportHandlers)) ipcMain.handle(channel, handler)

  const vault = createCredentialVault({
    safeStorage,
    selectFile: () =>
      dialog.showOpenDialog(mainWindow, {
        title: 'Importar cuenta de servicio de Google',
        buttonLabel: 'Importar credencial',
        properties: ['openFile'],
        filters: [{ name: 'Cuenta de servicio (JSON)', extensions: ['json'] }]
      })
  })
  syncService = createSyncService({
    database,
    authService,
    vault,
    createClient: createGoogleSheetsClient,
    isOnline: () => net.isOnline()
  })
  const syncHandlers = createSyncHandlers({ getWindow: () => mainWindow, rendererUrl, syncService })
  syncChannels = Object.keys(syncHandlers)
  for (const [channel, handler] of Object.entries(syncHandlers)) ipcMain.handle(channel, handler)

  await createWindow()
  if (diagnosticMode) {
    const result = await runInstallationDiagnostics({
      window: mainWindow,
      database,
      safeStorage,
      version: app.getVersion()
    })
    await new Promise((resolve) =>
      process.stdout.write(
        'ASISTENCIA_DIAGNOSTICO=' +
          JSON.stringify({ ...result, temporaryProfile: diagnosticDirectory }) +
          '\n',
        resolve
      )
    )
    app.quit()
    return
  }
  syncService.start()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!mainWindow) {
      if (app.isReady() && database?.open) createWindow()
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  initializeApp().catch((error) => {
    if (diagnosticMode) {
      console.error('Falló el diagnóstico de instalación:', error.message)
      app.exit(1)
      return
    }
    console.error('Error al iniciar la aplicación:', error)
    dialog.showErrorBox(
      'No se pudo iniciar el control de asistencia',
      'No se pudo abrir la base de datos local. Comprueba el espacio disponible y los permisos de la carpeta de datos. No borres la base de datos; contacta con el administrador.'
    )
    app.quit()
  })
} else {
  app.quit()
}

app.on('will-quit', () => {
  ipcMain.removeHandler(DASHBOARD_CHANNEL)
  for (const channel of authChannels) ipcMain.removeHandler(channel)
  for (const channel of attendanceChannels) ipcMain.removeHandler(channel)
  for (const channel of adminChannels) ipcMain.removeHandler(channel)
  for (const channel of reportChannels) ipcMain.removeHandler(channel)
  for (const channel of syncChannels) ipcMain.removeHandler(channel)
  syncService?.dispose()
  authService?.clear()
  if (database?.open) database.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
