import { createPrivateKey } from 'node:crypto'
import { validateObject } from '../services/authValidation.js'
import { adminError } from '../services/adminValidation.js'

export function validateSyncSettings(input) {
  validateObject(input, ['spreadsheet', 'enabled', 'expectedVersion'])
  if (
    typeof input.spreadsheet !== 'string' ||
    input.spreadsheet.length > 500 ||
    typeof input.enabled !== 'boolean' ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 0
  )
    adminError('VALIDATION_ERROR', 'Revisa la hoja de destino y el estado de sincronización.')
  let id = input.spreadsheet.trim()
  if (id.startsWith('https://')) {
    let url
    try {
      url = new URL(id)
    } catch {
      adminError('VALIDATION_ERROR', 'Revisa el enlace de Google Sheets.')
    }
    if (
      url.origin !== 'https://docs.google.com' ||
      url.username ||
      url.password ||
      !/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/|$)/.test(url.pathname)
    )
      adminError('VALIDATION_ERROR', 'Usa el enlace de una hoja de Google Sheets.')
    id = url.pathname.split('/')[3]
  }
  if (id && !/^[A-Za-z0-9_-]{20,150}$/.test(id))
    adminError('VALIDATION_ERROR', 'Revisa el identificador de la hoja.')
  if (input.enabled && !id)
    adminError('VALIDATION_ERROR', 'Indica la hoja antes de activar la sincronización.')
  return { spreadsheetId: id, enabled: input.enabled, expectedVersion: input.expectedVersion }
}
export function validateGoogleCredential(raw) {
  let input
  try {
    input = JSON.parse(raw)
  } catch {
    adminError('INVALID_CREDENTIAL', 'El archivo no contiene un JSON válido.')
  }
  if (
    !input ||
    input.type !== 'service_account' ||
    typeof input.client_email !== 'string' ||
    !/^[A-Za-z0-9._-]+@[A-Za-z0-9_-]+\.iam\.gserviceaccount\.com$/.test(input.client_email) ||
    typeof input.private_key !== 'string' ||
    input.private_key.length > 20000
  )
    adminError(
      'INVALID_CREDENTIAL',
      'Selecciona el archivo JSON de una cuenta de servicio de Google.'
    )
  try {
    const key = createPrivateKey(input.private_key)
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048)
      throw new Error('Invalid key')
  } catch {
    adminError('INVALID_CREDENTIAL', 'La clave de la cuenta de servicio no es válida.')
  }
  // Ignorar URI de tokens, universos, credenciales externas y campos arbitrarios del archivo.
  return {
    type: 'service_account',
    client_email: input.client_email,
    private_key: input.private_key
  }
}
