import { open } from 'node:fs/promises'
import { adminError } from '../services/adminValidation.js'
import { validateGoogleCredential } from './syncValidation.js'

export function createCredentialVault({ safeStorage, selectFile }) {
  async function available() {
    const supported = await safeStorage.isAsyncEncryptionAvailable()
    if (
      !supported ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
    )
      adminError(
        'SECURE_STORAGE_UNAVAILABLE',
        'No está disponible el almacén seguro del equipo. Revisa el llavero o el inicio de sesión del sistema.'
      )
  }
  return {
    async importFile() {
      const selected = await selectFile()
      if (selected.canceled || !selected.filePaths?.[0]) return { canceled: true }
      const handle = await open(selected.filePaths[0], 'r')
      let raw
      try {
        const stat = await handle.stat()
        if (!stat.isFile() || stat.size > 65536)
          adminError(
            'INVALID_CREDENTIAL',
            'Selecciona un archivo JSON de cuenta de servicio de hasta 64 KB.'
          )
        const buffer = Buffer.alloc(65537)
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
        if (bytesRead > 65536)
          adminError('INVALID_CREDENTIAL', 'El archivo supera el tamaño permitido.')
        raw = buffer.subarray(0, bytesRead).toString('utf8')
      } finally {
        await handle.close()
      }
      const credential = validateGoogleCredential(raw)
      await available()
      const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(credential))
      return {
        canceled: false,
        encrypted: encrypted.toString('base64'),
        email: credential.client_email
      }
    },
    async decrypt(encrypted) {
      try {
        await available()
        const value = await safeStorage.decryptStringAsync(Buffer.from(encrypted, 'base64'))
        return validateGoogleCredential(value.result)
      } catch {
        adminError(
          'CREDENTIAL_LOCKED',
          'No se pudo abrir la credencial en este equipo. Importa nuevamente el JSON de la cuenta de servicio.'
        )
      }
    }
  }
}
