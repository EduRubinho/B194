import Database from 'better-sqlite3'
import { normalizeSearch } from '../services/attendanceFilters.js'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { runMigrations } from './migrations.js'

export function getDatabasePath(userDataPath) {
  return join(userDataPath, 'data', 'asistencia.sqlite')
}

export function openDatabase(userDataPath) {
  const databasePath = getDatabasePath(userDataPath)
  mkdirSync(join(userDataPath, 'data'), { recursive: true, mode: 0o700 })
  const database = new Database(databasePath, { timeout: 5000 })

  try {
    const integrity = database.pragma('quick_check(1)', { simple: true })
    if (integrity !== 'ok') throw new Error('La comprobación de integridad de SQLite falló.')

    database.pragma('foreign_keys = ON')
    database.pragma('journal_mode = WAL')
    database.pragma('synchronous = FULL')
    database.function('search_text', { deterministic: true }, normalizeSearch)
    runMigrations(database)
    return database
  } catch (error) {
    database.close()
    // No borrar ni reemplazar archivos si la apertura o la migración falla.
    throw error
  }
}
