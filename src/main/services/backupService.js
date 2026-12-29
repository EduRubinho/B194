import { basename } from 'node:path'
import { closeSync, openSync, rmSync } from 'node:fs'
import { createAdminRepository } from '../repositories/adminRepository.js'
import { adminError } from './adminValidation.js'

export function createBackupService({ database, authService, selectFile, clock = Date.now }) {
  const records = createAdminRepository(database)
  let busy = false
  return {
    async createBackup(ownerId) {
      const initial = authService.getAdminSession(ownerId)
      const generation = authService.getSessionGeneration(ownerId)
      const authorize = () => {
        const current = authService.getAdminSession(ownerId)
        if (
          generation !== authService.getSessionGeneration(ownerId) ||
          current.user.id !== initial.user.id
        ) {
          adminError(
            'AUTH_CANCELLED',
            'La sesión cambió. Inicia sesión nuevamente para crear la copia.'
          )
        }
      }
      if (busy) adminError('BUSY', 'Ya hay una copia de seguridad en proceso.')
      busy = true
      let createdPath = null
      let completed = false
      try {
        const selected = await selectFile()
        authorize()
        if (selected.canceled || !selected.filePath) return { canceled: true }
        const destination = /\.sqlite$/i.test(selected.filePath)
          ? selected.filePath
          : selected.filePath + '.sqlite'
        try {
          closeSync(openSync(destination, 'wx', 0o600))
        } catch (error) {
          if (error.code === 'EEXIST')
            adminError(
              'FILE_EXISTS',
              'Este archivo ya existe. Elige un nombre nuevo para conservar las copias anteriores.'
            )
          throw error
        }
        createdPath = destination
        await database.backup(destination, {
          progress() {
            authorize()
            return 100
          }
        })
        authorize()
        const timestamp = clock()
        database
          .transaction(() => {
            authorize()
            records.setSetting('ultima_copia_en', String(timestamp), timestamp)
            records.setSetting('ultima_copia_nombre', basename(destination), timestamp)
            records.audit(
              initial.user.id,
              'CREAR_COPIA_SEGURIDAD',
              'configuracion',
              'backup',
              null,
              { filename: basename(destination), createdAt: timestamp },
              timestamp
            )
          })
          .immediate()
        completed = true
        return { canceled: false, filename: basename(destination), createdAt: timestamp }
      } finally {
        busy = false
        if (createdPath && !completed) rmSync(createdPath, { force: true })
      }
    }
  }
}
