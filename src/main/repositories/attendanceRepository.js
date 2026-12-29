import { randomUUID } from 'node:crypto'

export function createAttendanceRepository(database) {
  const selectOpen = database.prepare(`
    SELECT id, entrada_en AS enteredAt FROM asistencias
    WHERE usuario_id = ? AND salida_en IS NULL
  `)
  const selectLastExit = database.prepare(`
    SELECT max(salida_en) AS lastExitAt FROM asistencias WHERE usuario_id = ?
  `)
  const selectHours = database.prepare(`
    SELECT
      coalesce(sum(max(0, min(coalesce(salida_en, @now), @now) - entrada_en)), 0)
        AS totalMilliseconds,
      coalesce(sum(max(0,
        min(coalesce(salida_en, @now), @now, @dayEnd) - max(entrada_en, @dayStart)
      )), 0) AS todayMilliseconds,
      count(salida_en) AS completedVisits
    FROM asistencias WHERE usuario_id = @userId
  `)
  const insertEntry = database.prepare(`
    INSERT INTO asistencias (id, usuario_id, entrada_en, creado_en, actualizado_en)
    VALUES (@attendanceId, @userId, @now, @now, @now)
  `)
  const updateExit = database.prepare(`
    UPDATE asistencias SET salida_en = @now, actualizado_en = @now, sincronizado_en = NULL
    WHERE id = @attendanceId AND usuario_id = @userId AND salida_en IS NULL
  `)
  const insertAudit = database.prepare(`
    INSERT INTO auditoria
      (id, usuario_id, accion, entidad, entidad_id, datos_anteriores, datos_nuevos, creado_en)
    VALUES (?, ?, ?, 'asistencias', ?, ?, ?, ?)
  `)

  return {
    findOpen: (userId) => selectOpen.get(userId) ?? null,
    getLastExitAt: (userId) => selectLastExit.get(userId).lastExitAt,
    insertEntry: (record) => insertEntry.run(record),
    closeAttendance: (record) => updateExit.run(record).changes,
    getSummary(userId, now, dayStart, dayEnd) {
      return {
        openAttendance: selectOpen.get(userId) ?? null,
        lastExitAt: selectLastExit.get(userId).lastExitAt,
        ...selectHours.get({ userId, now, dayStart, dayEnd }),
        asOf: now,
        dayStart,
        dayEnd
      }
    },
    audit(userId, action, attendanceId, before, after, now) {
      insertAudit.run(
        randomUUID(),
        userId,
        action,
        attendanceId,
        before ? JSON.stringify(before) : null,
        JSON.stringify(after),
        now
      )
    }
  }
}
