import { randomUUID } from 'node:crypto'
import { AuthError } from '../services/authErrors.js'

export function toPublicUser(user) {
  return {
    id: user.id,
    code: user.code,
    rank: user.rank,
    names: user.names,
    surnames: user.surnames,
    name: `${user.names} ${user.surnames}`,
    role: user.role
  }
}

export function createUserRepository(database) {
  const columns = `id, codigo AS code, grado AS rank, nombres AS names, apellidos AS surnames,
    contrasena_hash AS passwordHash, rol AS role, activo AS active, actualizado_en AS updatedAt`
  const byCode = database.prepare(`SELECT ${columns} FROM usuarios WHERE codigo = ? COLLATE NOCASE`)
  const byId = database.prepare(`SELECT ${columns} FROM usuarios WHERE id = ?`)
  const count = database.prepare('SELECT count(*) AS total FROM usuarios')
  const insert = database.prepare(`INSERT INTO usuarios
    (id, codigo, grado, nombres, apellidos, contrasena_hash, rol, activo, creado_en, actualizado_en)
    VALUES (@id, @code, @rank, @names, @surnames, @passwordHash, 'ADMIN', 1, @now, @now)`)
  const audit = database.prepare(`INSERT INTO auditoria
    (id, usuario_id, accion, entidad, entidad_id, datos_nuevos, creado_en)
    VALUES (?, ?, 'CREAR_ADMIN_INICIAL', 'usuarios', ?, ?, ?)`)

  const createFirstAdmin = database.transaction((profile, passwordHash, now) => {
    if (count.get().total !== 0) {
      throw new AuthError('SETUP_COMPLETE', 'La cuenta inicial ya fue configurada.')
    }
    const { code, rank, names, surnames } = profile
    const user = { id: randomUUID(), code, rank, names, surnames, role: 'ADMIN' }
    insert.run({ ...user, passwordHash, now })
    audit.run(randomUUID(), user.id, user.id, JSON.stringify(toPublicUser(user)), now)
    return toPublicUser(user)
  })

  return {
    hasUsers: () => count.get().total > 0,
    findByCode: (code) => byCode.get(code),
    findById: (id) => byId.get(id),
    createFirstAdmin: (profile, passwordHash, now) =>
      createFirstAdmin.immediate(profile, passwordHash, now)
  }
}
