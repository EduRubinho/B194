import { randomUUID } from 'node:crypto'
import { createAdminRepository } from '../repositories/adminRepository.js'

const defaults = {
  spreadsheetId: '',
  enabled: false,
  version: 0,
  credentialEmail: '',
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastErrorCode: null,
  nextAttemptAt: null,
  failures: 0
}
export function createSyncRepository(database) {
  const admin = createAdminRepository(database)
  const read = database.prepare('SELECT valor FROM configuracion WHERE clave=?')
  const pending = database.prepare(
    'SELECT count(*) AS count FROM asistencias WHERE version_sincronizada<>version_sincronizacion'
  )
  const batch =
    database.prepare(`SELECT a.id,a.usuario_id AS userId,u.codigo AS code,u.grado AS rank,
    trim(u.nombres || ' ' || u.apellidos) AS name,a.entrada_en AS enteredAt,a.salida_en AS exitedAt,
    a.actualizado_en AS updatedAt,a.version_sincronizacion AS version FROM asistencias a JOIN usuarios u ON u.id=a.usuario_id
    WHERE a.version_sincronizada<>a.version_sincronizacion ORDER BY a.actualizado_en,a.id LIMIT ?`)
  const ack =
    database.prepare(`UPDATE asistencias SET version_sincronizada=@version,sincronizado_en=@now
    WHERE id=@id AND version_sincronizacion=@version`)
  database
    .prepare('INSERT OR IGNORE INTO configuracion VALUES (?,?,?)')
    .run('sincronizacion_origen', randomUUID(), Date.now())
  return {
    sourceId: read.get('sincronizacion_origen').valor,
    getConfig: () => ({ ...defaults, ...JSON.parse(read.get('google_sync')?.valor ?? '{}') }),
    setConfig: (config, now) => admin.setSetting('google_sync', JSON.stringify(config), now),
    getCredential: () => read.get('google_credencial')?.valor ?? null,
    setCredential: (value, now) => admin.setSetting('google_credencial', value, now),
    removeCredential: () =>
      database.prepare("DELETE FROM configuracion WHERE clave='google_credencial'").run(),
    pendingCount: () => pending.get().count,
    getBatch: (limit = 250) => batch.all(limit),
    acknowledge(rows, now) {
      let count = 0
      for (const row of rows) count += ack.run({ id: row.id, version: row.version, now }).changes
      return count
    },
    requeueMissing(remoteIds) {
      const reset = database.prepare(
        'UPDATE asistencias SET version_sincronizada=0,sincronizado_en=NULL WHERE id=?'
      )
      for (const row of database
        .prepare('SELECT id FROM asistencias WHERE version_sincronizada=version_sincronizacion')
        .all()) {
        if (!remoteIds.has(row.id)) reset.run(row.id)
      }
    },
    resetPending: () =>
      database.prepare('UPDATE asistencias SET version_sincronizada=0,sincronizado_en=NULL').run(),
    audit: admin.audit
  }
}
