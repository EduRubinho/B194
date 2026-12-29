import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { openDatabase, getDatabasePath } from '../src/main/database/connection.js'
import { createDashboardRepository } from '../src/main/repositories/dashboardRepository.js'

const fixtures = []

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'asistencia-test-'))
  const db = openDatabase(directory)
  fixtures.push({ directory, db })
  return { directory, db }
}

afterEach(() => {
  for (const { directory, db } of fixtures.splice(0)) {
    if (db.open) db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

function insertUser(db, overrides = {}) {
  // Marcador con formato de hash SOLO para pruebas aisladas; no es una credencial real.
  const user = {
    id: randomUUID(),
    code: randomUUID().slice(0, 8),
    rank: 'Seccionario',
    names: 'Persona',
    surnames: 'De prueba',
    hash: '$2b$12$' + 'x'.repeat(53),
    role: 'BOMBERO',
    active: 1,
    now: Date.now(),
    ...overrides
  }
  db.prepare(
    `INSERT INTO usuarios
    (id, codigo, grado, nombres, apellidos, contrasena_hash, rol, activo, creado_en, actualizado_en)
    VALUES (@id, @code, @rank, @names, @surnames, @hash, @role, @active, @now, @now)`
  ).run(user)
  return user
}

function insertAttendance(db, userId, entry, exit = null) {
  const id = randomUUID()
  db.prepare(
    `INSERT INTO asistencias
    (id, usuario_id, entrada_en, salida_en, creado_en, actualizado_en)
    VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, userId, entry, exit, entry, exit ?? entry)
  return id
}

test('crea cuatro tablas vacías y conserva configuración al reabrir el archivo en userData', () => {
  const { directory, db } = setup()
  assert.equal(db.name, getDatabasePath(directory))
  assert.deepEqual(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => row.name),
    ['asistencias', 'auditoria', 'configuracion', 'usuarios']
  )
  assert.equal(db.pragma('user_version', { simple: true }), 2)
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1)
  assert.equal(db.pragma('journal_mode', { simple: true }), 'wal')
  assert.equal(db.pragma('synchronous', { simple: true }), 2)
  assert.equal(db.prepare('SELECT count(*) AS count FROM usuarios').get().count, 0)
  assert.equal(db.prepare('SELECT count(*) AS count FROM asistencias').get().count, 0)
  db.prepare('INSERT INTO configuracion VALUES (?, ?, ?)').run(
    'compania',
    'Compañía de prueba',
    Date.now()
  )
  db.close()
  const reopened = openDatabase(directory)
  try {
    assert.equal(
      reopened.prepare('SELECT valor FROM configuracion WHERE clave = ?').get('compania').valor,
      'Compañía de prueba'
    )
    assert.equal(
      reopened.prepare('SELECT valor FROM configuracion WHERE clave = ?').get('zona_horaria').valor,
      'America/Lima'
    )
    assert.equal(reopened.pragma('user_version', { simple: true }), 2)
  } finally {
    reopened.close()
  }
})

test('códigos únicos sin distinguir mayúsculas, UUID únicos, rol separado del grado y rechazo de texto plano', () => {
  const { db } = setup()
  const user = insertUser(db, { code: 'B001', rank: 'Teniente', role: 'BOMBERO' })
  insertUser(db, { rank: 'Bombero', role: 'ADMIN' })
  assert.throws(() => insertUser(db, { code: 'b001' }), /UNIQUE/)
  assert.throws(() => insertUser(db, { id: user.id }), /UNIQUE/)
  assert.throws(() => insertUser(db, { role: 'SUPERADMIN' }), /CHECK/)
  assert.throws(() => insertUser(db, { active: 2 }), /CHECK/)
  assert.throws(() => insertUser(db, { hash: 'una-clave-en-texto-plano' }), /CHECK/)
})

test('impide entradas abiertas duplicadas, salidas anteriores al ingreso y referencias inexistentes', () => {
  const { db } = setup()
  const user = insertUser(db)
  const now = Date.now()
  const attendanceId = insertAttendance(db, user.id, now)
  assert.throws(() => insertAttendance(db, user.id, now + 1), /UNIQUE/)
  assert.throws(() => insertAttendance(db, randomUUID(), now), /FOREIGN KEY/)
  assert.throws(
    () =>
      db.prepare('UPDATE asistencias SET salida_en = ? WHERE id = ?').run(now - 1, attendanceId),
    /CHECK/
  )
  assert.throws(() => db.prepare('DELETE FROM usuarios WHERE id = ?').run(user.id), /FOREIGN KEY/)
  db.prepare('UPDATE asistencias SET salida_en = ?, actualizado_en = ? WHERE id = ?').run(
    now + 1000,
    now + 1000,
    attendanceId
  )
  insertAttendance(db, user.id, now + 2000)
  assert.equal(db.prepare('SELECT count(*) AS count FROM asistencias').get().count, 2)
  assert.throws(
    () =>
      db
        .prepare(
          'INSERT INTO asistencias (id, usuario_id, creado_en, actualizado_en) VALUES (?, ?, ?, ?)'
        )
        .run(randomUUID(), user.id, now, now),
    /NOT NULL/
  )
})

test('resumen cuenta límites del día de Lima, guardias de otro día y múltiples turnos sin filtrar presentes desactivados', () => {
  const { db } = setup()
  const user = insertUser(db)
  const overnight = insertUser(db, { code: 'B002', active: 0 })
  const present = insertUser(db, { code: 'B003' })
  const start = Date.parse('2026-12-28T05:00:00.000Z')
  const end = Date.parse('2026-12-29T05:00:00.000Z')
  insertAttendance(db, user.id, start - 1000, start)
  insertAttendance(db, user.id, start, start + 1)
  insertAttendance(db, user.id, end - 2, end - 1)
  insertAttendance(db, user.id, end, end + 1)
  insertAttendance(db, overnight.id, start - 1000)
  insertAttendance(db, present.id, end - 1)
  const summary = createDashboardRepository(db).getSummary(end - 1)
  assert.equal(summary.entriesToday, 3)
  assert.equal(summary.exitsToday, 3)
  assert.deepEqual(
    summary.personnel.map((person) => person.code),
    ['B002', 'B003']
  )
  assert.equal(summary.personnel[0].enteredAt, start - 1000)
  assert.deepEqual(Object.keys(summary.personnel[0]).sort(), [
    'code',
    'enteredAt',
    'id',
    'name',
    'rank'
  ])
  assert.equal(summary.asOf, end - 1)
})

test('auditoría admite cambios JSON y rechaza datos mal formados', () => {
  const { db } = setup()
  const statement = db.prepare(
    `INSERT INTO auditoria (id, accion, entidad, entidad_id, datos_anteriores, datos_nuevos, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
  statement.run(
    randomUUID(),
    'CORREGIR',
    'asistencias',
    randomUUID(),
    '{"salida_en":null}',
    '{"salida_en":1000}',
    Date.now()
  )
  assert.throws(
    () =>
      statement.run(
        randomUUID(),
        'CORREGIR',
        'asistencias',
        randomUUID(),
        'JSON inválido',
        null,
        Date.now()
      ),
    /CHECK/
  )
})

test('una migración fallida se revierte sin borrar tablas previas ni avanzar la versión', () => {
  const { directory, db } = setup()
  db.close()
  const secondPath = join(directory, 'incomplete')
  // Construir un archivo de versión 0 con una tabla que colisiona con la migración.
  mkdirSync(join(secondPath, 'data'), { recursive: true })
  const partial = new Database(getDatabasePath(secondPath))
  partial.exec("CREATE TABLE asistencias (dato TEXT); INSERT INTO asistencias VALUES ('conservar')")
  partial.close()
  assert.throws(() => openDatabase(secondPath), /already exists/)
  const check = new Database(getDatabasePath(secondPath))
  try {
    assert.equal(check.pragma('user_version', { simple: true }), 0)
    assert.equal(check.prepare('SELECT dato FROM asistencias').get().dato, 'conservar')
    assert.equal(
      check.prepare("SELECT count(*) AS count FROM sqlite_master WHERE name = 'usuarios'").get()
        .count,
      0
    )
  } finally {
    check.close()
  }
})

test('rechaza bases de versiones futuras sin degradarlas ni perder datos', () => {
  const { directory, db } = setup()
  db.pragma('user_version = 999')
  db.close()
  assert.throws(() => openDatabase(directory), /versión más reciente/)
  const check = new Database(getDatabasePath(directory))
  try {
    assert.equal(check.pragma('user_version', { simple: true }), 999)
    assert.equal(check.prepare('SELECT count(*) AS count FROM configuracion').get().count, 1)
  } finally {
    check.close()
  }
})
