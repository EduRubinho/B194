import { randomUUID } from 'node:crypto'

const PAGE_SIZE = 25
const userColumns = `id, codigo AS code, grado AS rank, nombres AS names, apellidos AS surnames,
  rol AS role, activo AS active, actualizado_en AS updatedAt`
const patternFor = (query) => `%${query.replace(/[\\%_]/g, (char) => '\\' + char)}%`

export function safeAdminUser(row) {
  return row ? { ...row, active: Boolean(row.active), name: `${row.names} ${row.surnames}` } : null
}

function auditData(value) {
  if (value === null) return null
  const redact = (data) => {
    if (Array.isArray(data)) return data.map(redact)
    if (data && typeof data === 'object')
      return Object.fromEntries(
        Object.entries(data)
          .filter(([key]) => !/password|hash|contrasen|contraseñ/i.test(key))
          .map(([key, item]) => [key, redact(item)])
      )
    return data
  }
  return redact(JSON.parse(value))
}

export function createAdminRepository(database) {
  const byId = database.prepare(`SELECT ${userColumns} FROM usuarios WHERE id = ?`)
  const byCode = database.prepare('SELECT id FROM usuarios WHERE codigo = ? COLLATE NOCASE')
  const listWhere = `(codigo LIKE @pattern ESCAPE '\\' OR nombres || ' ' || apellidos LIKE @pattern ESCAPE '\\')`
  const countUsers = database.prepare(`SELECT count(*) AS total FROM usuarios WHERE ${listWhere}`)
  const selectUsers = database.prepare(`SELECT ${userColumns} FROM usuarios WHERE ${listWhere}
    ORDER BY activo DESC, apellidos COLLATE NOCASE, nombres COLLATE NOCASE, codigo COLLATE NOCASE
    LIMIT @limit OFFSET @offset`)
  const activeAdmins = database.prepare(
    "SELECT count(*) AS total FROM usuarios WHERE rol = 'ADMIN' AND activo = 1"
  )
  const openByUser = database.prepare(
    'SELECT id FROM asistencias WHERE usuario_id = ? AND salida_en IS NULL'
  )
  const insertUser = database.prepare(`INSERT INTO usuarios
    (id,codigo,grado,nombres,apellidos,contrasena_hash,rol,activo,creado_en,actualizado_en)
    VALUES (@id,@code,@rank,@names,@surnames,@hash,@role,@active,@now,@now)`)
  const updateUser = database.prepare(`UPDATE usuarios SET codigo=@code,grado=@rank,nombres=@names,
    apellidos=@surnames,rol=@role,activo=@active,actualizado_en=@updatedAt WHERE id=@id`)
  const resetPassword = database.prepare(
    'UPDATE usuarios SET contrasena_hash = ?, actualizado_en = ? WHERE id = ?'
  )
  const userCounts =
    database.prepare(`SELECT count(*) AS totalUsers, coalesce(sum(activo),0) AS activeUsers,
    coalesce(sum(CASE WHEN rol='ADMIN' AND activo=1 THEN 1 ELSE 0 END),0) AS activeAdmins FROM usuarios`)

  const attendanceById = database.prepare(`SELECT id,usuario_id AS userId,entrada_en AS enteredAt,
    salida_en AS exitedAt,actualizado_en AS updatedAt FROM asistencias WHERE id=?`)
  const overlaps = database.prepare(`SELECT id FROM asistencias WHERE usuario_id=@userId AND id<>@id
    AND (salida_en IS NULL OR salida_en>entrada_en)
    AND entrada_en<@end AND coalesce(salida_en,9007199254740991)>@start LIMIT 1`)
  const updateAttendance =
    database.prepare(`UPDATE asistencias SET entrada_en=@enteredAt,salida_en=@exitedAt,
    actualizado_en=@updatedAt,sincronizado_en=NULL WHERE id=@id`)

  const config = database.prepare('SELECT clave,valor,actualizado_en FROM configuracion')
  const setConfig =
    database.prepare(`INSERT INTO configuracion (clave,valor,actualizado_en) VALUES (?,?,?)
    ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor, actualizado_en=excluded.actualizado_en`)
  const insertAudit = database.prepare(`INSERT INTO auditoria
    (id,usuario_id,accion,entidad,entidad_id,datos_anteriores,datos_nuevos,creado_en) VALUES (?,?,?,?,?,?,?,?)`)
  const countAudit = database.prepare('SELECT count(*) AS total FROM auditoria')
  const selectAudit =
    database.prepare(`SELECT a.id,a.accion AS action,a.entidad AS entity,a.entidad_id AS entityId,
    a.creado_en AS createdAt,a.datos_anteriores AS beforeData,a.datos_nuevos AS afterData,
    u.codigo AS actorCode,trim(u.nombres || ' ' || u.apellidos) AS actorName
    FROM auditoria a LEFT JOIN usuarios u ON u.id=a.usuario_id ORDER BY a.creado_en DESC,a.id LIMIT ? OFFSET ?`)

  function pageResult(statement, count, query, page) {
    const pattern = patternFor(query)
    const total = count.get({ pattern }).total
    return {
      rows: statement.all({ pattern, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
      total,
      page,
      pageSize: PAGE_SIZE
    }
  }

  return {
    getUser: (id) => safeAdminUser(byId.get(id)),
    codeOwner: (code) => byCode.get(code)?.id ?? null,
    countActiveAdmins: () => activeAdmins.get().total,
    hasOpenAttendance: (id) => Boolean(openByUser.get(id)),
    getUserCounts: () => userCounts.get(),
    listUsers(query, page) {
      const result = pageResult(selectUsers, countUsers, query, page)
      return { ...result, rows: result.rows.map(safeAdminUser) }
    },
    insertUser: (user) => insertUser.run({ ...user, active: Number(user.active) }),
    updateUser: (user) => updateUser.run({ ...user, active: Number(user.active) }),
    resetPassword: (id, hash, updatedAt) => resetPassword.run(hash, updatedAt, id),
    getAttendance: (id) => attendanceById.get(id) ?? null,
    hasOverlap(record) {
      if (record.exitedAt === record.enteredAt) return false
      return Boolean(
        overlaps.get({
          id: record.id,
          userId: record.userId,
          start: record.enteredAt,
          end: record.exitedAt ?? Number.MAX_SAFE_INTEGER
        })
      )
    },
    updateAttendance: (record) => updateAttendance.run(record),
    getSettings() {
      const rows = config.all()
      const values = Object.fromEntries(rows.map((row) => [row.clave, row.valor]))
      return {
        name: values.compania_nombre ?? 'Compañía de bomberos',
        number: values.compania_numero ?? '',
        timeZone: 'America/Lima',
        updatedAt: Math.max(
          0,
          ...rows
            .filter((row) => ['compania_nombre', 'compania_numero'].includes(row.clave))
            .map((row) => row.actualizado_en)
        ),
        lastBackupAt: Number(values.ultima_copia_en) || null,
        lastBackupName: values.ultima_copia_nombre ?? null
      }
    },
    setSetting: (key, value, updatedAt) => setConfig.run(key, value, updatedAt),
    audit(actorId, action, entity, entityId, before, after, now) {
      insertAudit.run(
        randomUUID(),
        actorId,
        action,
        entity,
        entityId,
        before === null ? null : JSON.stringify(before),
        JSON.stringify(after),
        now
      )
    },
    listAudit(page) {
      return {
        rows: selectAudit
          .all(PAGE_SIZE, (page - 1) * PAGE_SIZE)
          .map(({ beforeData, afterData, ...row }) => ({
            ...row,
            before: auditData(beforeData),
            after: auditData(afterData)
          })),
        total: countAudit.get().total,
        page,
        pageSize: PAGE_SIZE
      }
    }
  }
}
