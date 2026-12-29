import { createSyncRepository } from './syncRepository.js'
import { validateSyncSettings } from './syncValidation.js'
import { syncSheetTitle } from './googleSheetsClient.js'
import { sanitizeSyncError, SyncError, syncMessages } from './syncErrors.js'
import { adminError } from '../services/adminValidation.js'

export function createSyncService({
  database,
  authService,
  vault,
  createClient,
  isOnline = () => true,
  clock = Date.now,
  random = Math.random
}) {
  const records = createSyncRepository(database)
  let busy = false,
    configuring = false,
    disposed = false,
    epoch = 0,
    controller = null
  let timer = null,
    initialTimer = null,
    cachedClient = null,
    cachedCredential = null
  const now = () => {
    const value = clock()
    if (!Number.isSafeInteger(value) || value < 0)
      adminError('CLOCK_ERROR', 'Revisa la hora del equipo.')
    return value
  }
  function capture(owner) {
    const { user } = authService.getAdminSession(owner)
    return { id: user.id, generation: authService.getSessionGeneration(owner) }
  }
  function authorize(owner, original) {
    const actor = capture(owner)
    if (original && (original.id !== actor.id || original.generation !== actor.generation))
      adminError('AUTH_CANCELLED', 'La sesión cambió. Ingresa nuevamente.')
    return actor.id
  }
  const ready = (config) =>
    Boolean(config.spreadsheetId && config.credentialEmail && records.getCredential())
  function publicStatus() {
    const config = records.getConfig()
    const configured = ready(config)
    return {
      state: !configured
        ? 'unconfigured'
        : busy
          ? 'syncing'
          : config.lastErrorCode
            ? 'error'
            : config.enabled
              ? 'active'
              : 'paused',
      pending: records.pendingCount(),
      lastSuccessAt: config.lastSuccessAt,
      errorCode: config.lastErrorCode,
      message: config.lastErrorCode
        ? (syncMessages[config.lastErrorCode] ?? syncMessages.LOCAL_ERROR)
        : null
    }
  }
  function settings(owner) {
    authorize(owner)
    const config = records.getConfig()
    return {
      ...config,
      ...publicStatus(),
      configured: ready(config),
      busy: busy || configuring,
      sheetTitle: syncSheetTitle(records.sourceId)
    }
  }
  function invalidate() {
    epoch++
    controller?.abort()
    cachedClient = null
    cachedCredential = null
  }
  function checkVersion(config, version) {
    if (config.version !== version)
      adminError('CONFLICT', 'La configuración cambió. Actualiza los datos antes de guardar.')
  }
  function ensureIdle() {
    if (busy || configuring)
      adminError('BUSY', 'Espera a que termine la sincronización o la configuración en curso.')
  }
  const save = database.transaction((owner, input) => {
    const actor = authorize(owner),
      values = validateSyncSettings(input),
      before = records.getConfig()
    checkVersion(before, values.expectedVersion)
    if (configuring || (busy && (values.enabled || values.spreadsheetId !== before.spreadsheetId)))
      ensureIdle()
    if (values.enabled && !records.getCredential())
      adminError(
        'CREDENTIAL_REQUIRED',
        'Importa la credencial de la cuenta de servicio antes de activar.'
      )
    const changedTarget = before.spreadsheetId !== values.spreadsheetId
    const config = {
      ...before,
      spreadsheetId: values.spreadsheetId,
      enabled: values.enabled,
      version: before.version + 1,
      lastErrorCode: null,
      failures: 0,
      nextAttemptAt: null,
      ...(changedTarget ? { lastSuccessAt: null, lastAttemptAt: null } : {})
    }
    records.setConfig(config, now())
    if (changedTarget) records.resetPending()
    records.audit(
      actor,
      'CONFIGURAR_SINCRONIZACION',
      'configuracion',
      'google-sync',
      { spreadsheetId: before.spreadsheetId, enabled: before.enabled },
      { spreadsheetId: config.spreadsheetId, enabled: config.enabled },
      now()
    )
    return config
  })
  async function run(owner = null) {
    const actor = owner === null ? null : capture(owner)
    if (disposed) throw new SyncError('SYNC_CANCELLED')
    if (busy || configuring) {
      if (actor) adminError('BUSY', 'Ya hay una sincronización o configuración en curso.')
      return { skipped: true }
    }
    const config = records.getConfig()
    if (!ready(config)) {
      if (actor)
        adminError('SYNC_NOT_CONFIGURED', 'Configura la hoja e importa una cuenta de servicio.')
      return { skipped: true }
    }
    if (
      !actor &&
      (!config.enabled || (config.nextAttemptAt !== null && config.nextAttemptAt > now()))
    )
      return { skipped: true }
    busy = true
    const originalEpoch = epoch
    controller = new AbortController()
    const signal = controller.signal
    const verify = () => {
      if (disposed || epoch !== originalEpoch || signal.aborted)
        throw new SyncError('SYNC_CANCELLED')
      if (actor) authorize(owner, actor)
    }
    let sentRows = []
    try {
      verify()
      records.setConfig({ ...config, lastAttemptAt: now() }, now())
      if (!isOnline()) throw new SyncError('OFFLINE', true)
      const encrypted = records.getCredential()
      if (cachedCredential !== encrypted || !cachedClient) {
        const credential = await vault.decrypt(encrypted)
        verify()
        cachedClient = createClient({ credential })
        cachedCredential = encrypted
      }
      await cachedClient.upsert({
        spreadsheetId: config.spreadsheetId,
        sourceId: records.sourceId,
        signal,
        verify,
        selectRows: database.transaction((remoteIds) => {
          verify()
          records.requeueMissing(remoteIds)
          sentRows = records.getBatch()
          return sentRows
        })
      })
      verify()
      const acknowledged = database
        .transaction(() => {
          verify()
          const timestamp = now(),
            count = records.acknowledge(sentRows, timestamp)
          records.setConfig(
            {
              ...records.getConfig(),
              lastSuccessAt: timestamp,
              lastErrorCode: null,
              failures: 0,
              nextAttemptAt: timestamp + 60000
            },
            timestamp
          )
          if (actor || sentRows.length)
            records.audit(
              actor?.id ?? null,
              'SINCRONIZAR_ASISTENCIAS',
              'asistencias',
              'google-sync',
              null,
              {
                sent: sentRows.length,
                acknowledged: count,
                pending: records.pendingCount(),
                automatic: !actor,
                createdAt: timestamp
              },
              timestamp
            )
          return count
        })
        .immediate()
      return {
        sent: sentRows.length,
        acknowledged,
        pending: records.pendingCount()
      }
    } catch (error) {
      if (disposed || epoch !== originalEpoch) {
        if (actor) adminError('SYNC_CANCELLED', syncMessages.SYNC_CANCELLED)
        return { canceled: true }
      }
      if (['SESSION_EXPIRED', 'FORBIDDEN', 'AUTH_CANCELLED'].includes(error.code)) throw error
      const safeError = error.code?.startsWith('SQLITE_')
        ? new SyncError('LOCAL_ERROR', true)
        : sanitizeSyncError(error)
      const current = records.getConfig()
      const failures = current.failures + 1
      const retryDelay =
        Math.min(3600000, 60000 * 2 ** Math.min(6, failures - 1)) + Math.floor(random() * 10000)
      records.setConfig(
        {
          ...current,
          lastErrorCode: safeError.code,
          failures,
          nextAttemptAt: safeError.retryable ? now() + retryDelay : Number.MAX_SAFE_INTEGER
        },
        now()
      )
      if (actor) adminError(safeError.code, safeError.message)
      return { errorCode: safeError.code }
    } finally {
      busy = false
      controller = null
    }
  }
  return {
    getPublicStatus: publicStatus,
    getSettings: settings,
    saveSettings(owner, input) {
      save.immediate(owner, input)
      invalidate()
      return settings(owner)
    },
    async importCredential(owner) {
      const actor = capture(owner)
      ensureIdle()
      const initialVersion = records.getConfig().version
      configuring = true
      try {
        const result = await vault.importFile()
        authorize(owner, actor)
        if (result.canceled) return { canceled: true }
        database
          .transaction(() => {
            const actorId = authorize(owner, actor),
              config = records.getConfig()
            checkVersion(config, initialVersion)
            records.setCredential(result.encrypted, now())
            records.setConfig(
              {
                ...config,
                credentialEmail: result.email,
                enabled: false,
                version: config.version + 1,
                lastErrorCode: null,
                nextAttemptAt: null,
                failures: 0
              },
              now()
            )
            records.audit(
              actorId,
              'IMPORTAR_CREDENCIAL_GOOGLE',
              'configuracion',
              'google-sync',
              null,
              { email: result.email },
              now()
            )
          })
          .immediate()
        invalidate()
        return { canceled: false, credentialEmail: result.email }
      } finally {
        configuring = false
      }
    },
    removeCredential(owner) {
      authorize(owner)
      ensureIdle()
      database
        .transaction(() => {
          const actor = authorize(owner),
            config = records.getConfig()
          records.removeCredential()
          records.setConfig(
            {
              ...config,
              enabled: false,
              credentialEmail: '',
              version: config.version + 1,
              lastErrorCode: null,
              nextAttemptAt: null
            },
            now()
          )
          records.audit(
            actor,
            'QUITAR_CREDENCIAL_GOOGLE',
            'configuracion',
            'google-sync',
            null,
            { removed: true },
            now()
          )
        })
        .immediate()
      invalidate()
      return settings(owner)
    },
    pause(owner) {
      const config = settings(owner)
      return this.saveSettings(owner, {
        spreadsheet: config.spreadsheetId,
        enabled: false,
        expectedVersion: config.version
      })
    },
    synchronize: (owner) => run(owner),
    tick: () => run(),
    start() {
      if (timer || disposed) return
      const attempt = () => {
        run().catch(() => {
          /* El estado persiste; no registrar errores con credenciales. */
        })
      }
      initialTimer = setTimeout(attempt, 3000)
      timer = setInterval(attempt, 15000)
    },
    dispose() {
      disposed = true
      invalidate()
      clearTimeout(initialTimer)
      clearInterval(timer)
      timer = null
    }
  }
}
