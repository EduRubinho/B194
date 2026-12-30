import { contextBridge, ipcRenderer } from 'electron'
import { version } from '../../package.json'

// Exponer únicamente información de diagnóstico; nunca el IPC genérico ni Node.js.
contextBridge.exposeInMainWorld('appInfo', {
  version,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  }
})

// Canal de lectura específico; no aceptar SQL ni nombres de canales desde React.
contextBridge.exposeInMainWorld('attendanceApi', {
  getDashboardSummary: () => ipcRenderer.invoke('dashboard:get-summary'),
  getMySummary: () => ipcRenderer.invoke('attendance:get-my-summary'),
  registerEntry: () => ipcRenderer.invoke('attendance:register-entry'),
  registerExit: (attendanceId) => ipcRenderer.invoke('attendance:register-exit', attendanceId)
})

contextBridge.exposeInMainWorld('authApi', {
  getSetupStatus: () => ipcRenderer.invoke('auth:get-setup-status'),
  setupInitialAdmin: (profile) => ipcRenderer.invoke('auth:setup', profile),
  login: (credentials) => ipcRenderer.invoke('auth:login', credentials),
  getSession: () => ipcRenderer.invoke('auth:get-session'),
  getAdminSession: () => ipcRenderer.invoke('auth:get-admin-session'),
  logout: () => ipcRenderer.invoke('auth:logout')
})

contextBridge.exposeInMainWorld('adminApi', {
  getOverview: () => ipcRenderer.invoke('admin:get-overview'),
  listUsers: (filters) => ipcRenderer.invoke('admin:list-users', filters),
  createUser: (profile) => ipcRenderer.invoke('admin:create-user', profile),
  updateUser: (profile) => ipcRenderer.invoke('admin:update-user', profile),
  resetPassword: (input) => ipcRenderer.invoke('admin:reset-password', input),
  listAttendance: (filters) => ipcRenderer.invoke('admin:list-attendance', filters),
  correctAttendance: (input) => ipcRenderer.invoke('admin:correct-attendance', input),
  listAudit: (filters) => ipcRenderer.invoke('admin:list-audit', filters),
  getSettings: () => ipcRenderer.invoke('admin:get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('admin:save-settings', settings),
  createBackup: () => ipcRenderer.invoke('admin:create-backup')
})

contextBridge.exposeInMainWorld('reportsApi', {
  getFilterOptions: () => ipcRenderer.invoke('reports:get-filter-options'),
  getPreview: (filters) => ipcRenderer.invoke('reports:get-preview', filters),
  exportExcel: (filters) => ipcRenderer.invoke('reports:export-excel', filters)
})

contextBridge.exposeInMainWorld('syncApi', {
  getPublicStatus: () => ipcRenderer.invoke('sync:get-public-status'),
  getSettings: () => ipcRenderer.invoke('sync:get-settings'),
  saveSettings: (input) => ipcRenderer.invoke('sync:save-settings', input),
  importCredential: () => ipcRenderer.invoke('sync:import-credential'),
  removeCredential: () => ipcRenderer.invoke('sync:remove-credential'),
  pause: () => ipcRenderer.invoke('sync:pause'),
  synchronize: () => ipcRenderer.invoke('sync:run')
})
