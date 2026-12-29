import { AuthError } from './authErrors.js'

function invalid(message, field = null) {
  throw new AuthError('VALIDATION_ERROR', message, field)
}

export function validateObject(value, allowedKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Datos no válidos.')
  if (Object.keys(value).some((key) => !allowedKeys.includes(key))) invalid('Datos no válidos.')
}

export function validateText(value, field, label, maxLength) {
  if (typeof value !== 'string') invalid(`Completa ${label}.`, field)
  const result = value.normalize('NFC').trim()
  if (
    !result ||
    result.length > maxLength ||
    Array.from(result).some((char) => char.charCodeAt(0) < 32)
  ) {
    invalid(`Revisa ${label}; usa entre 1 y ${maxLength} caracteres.`, field)
  }
  return result
}

export function validateCode(value) {
  if (typeof value !== 'string') invalid('Ingresa tu código.', 'code')
  const code = value.trim().toUpperCase()
  if (!/^[A-Z0-9_-]{1,20}$/.test(code)) {
    invalid('El código debe tener hasta 20 letras, números, guiones o guiones bajos.', 'code')
  }
  return code
}

export function validatePassword(value, isNew = false) {
  if (typeof value !== 'string' || !value.length) invalid('Ingresa tu contraseña.', 'password')
  if (Buffer.byteLength(value, 'utf8') > 72) {
    invalid(
      'La contraseña es demasiado larga. Acórtala, especialmente si usas acentos o símbolos.',
      'password'
    )
  }
  if (isNew && (Array.from(value).length < 12 || !value.trim())) {
    invalid('Usa una contraseña de al menos 12 caracteres.', 'password')
  }
  return value
}

export function validateInitialAdmin(input) {
  validateObject(input, ['code', 'rank', 'names', 'surnames', 'password', 'confirmPassword'])
  const password = validatePassword(input.password, true)
  if (password !== input.confirmPassword)
    invalid('Las contraseñas no coinciden.', 'confirmPassword')
  return {
    code: validateCode(input.code),
    rank: validateText(input.rank, 'rank', 'el grado', 60),
    names: validateText(input.names, 'names', 'los nombres', 80),
    surnames: validateText(input.surnames, 'surnames', 'los apellidos', 100),
    password
  }
}

export function validateLogin(input) {
  validateObject(input, ['code', 'password', 'scope'])
  if (!['attendance', 'administration'].includes(input.scope))
    invalid('Selecciona un acceso válido.')
  return {
    code: validateCode(input.code),
    password: validatePassword(input.password),
    scope: input.scope
  }
}
