import { AuthError } from './authErrors.js'
import { validateObject, validateText, validateCode, validatePassword } from './authValidation.js'

export function adminError(code, message, field = null) {
  throw new AuthError(code, message, field)
}

export function validateId(value) {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  ) {
    adminError('VALIDATION_ERROR', 'El identificador no es válido.')
  }
  return value
}

export function validateVersion(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    adminError('VALIDATION_ERROR', 'La versión del registro no es válida.')
  return value
}

export function validateList(input) {
  validateObject(input, ['query', 'page'])
  const query = input.query ?? ''
  const page = input.page ?? 1
  if (
    typeof query !== 'string' ||
    query.length > 80 ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000000
  ) {
    adminError('VALIDATION_ERROR', 'Revisa la búsqueda y la página solicitada.')
  }
  return { query: query.trim(), page }
}

export function validateUser(input, isNew) {
  validateObject(input, [
    'code',
    'rank',
    'names',
    'surnames',
    'role',
    'active',
    ...(isNew ? ['password', 'confirmPassword'] : ['id', 'expectedUpdatedAt'])
  ])
  if (!['BOMBERO', 'ADMIN'].includes(input.role) || typeof input.active !== 'boolean')
    adminError('VALIDATION_ERROR', 'Revisa el rol y el estado de la cuenta.')
  const profile = {
    code: validateCode(input.code),
    rank: validateText(input.rank, 'rank', 'el grado', 60),
    names: validateText(input.names, 'names', 'los nombres', 80),
    surnames: validateText(input.surnames, 'surnames', 'los apellidos', 100),
    role: input.role,
    active: input.active
  }
  if (isNew) {
    const password = validatePassword(input.password, true)
    if (password !== input.confirmPassword)
      adminError('VALIDATION_ERROR', 'Las contraseñas no coinciden.', 'confirmPassword')
    return { ...profile, password }
  }
  return {
    ...profile,
    id: validateId(input.id),
    expectedUpdatedAt: validateVersion(input.expectedUpdatedAt)
  }
}

export function validateReset(input) {
  validateObject(input, ['id', 'expectedUpdatedAt', 'password', 'confirmPassword'])
  const password = validatePassword(input.password, true)
  if (password !== input.confirmPassword)
    adminError('VALIDATION_ERROR', 'Las contraseñas no coinciden.', 'confirmPassword')
  return {
    id: validateId(input.id),
    expectedUpdatedAt: validateVersion(input.expectedUpdatedAt),
    password
  }
}

export function validateCorrection(input, now) {
  validateObject(input, ['id', 'expectedUpdatedAt', 'enteredAt', 'exitedAt', 'reason'])
  const { enteredAt, exitedAt } = input
  if (
    !Number.isSafeInteger(enteredAt) ||
    enteredAt < 0 ||
    enteredAt > now ||
    (exitedAt !== null &&
      (!Number.isSafeInteger(exitedAt) || exitedAt < enteredAt || exitedAt > now))
  ) {
    adminError(
      'VALIDATION_ERROR',
      'Las fechas deben ser válidas, no futuras, y la salida debe ser igual o posterior al ingreso.'
    )
  }
  const reason = validateText(input.reason, 'reason', 'el motivo de la corrección', 300)
  if (reason.length < 5)
    adminError('VALIDATION_ERROR', 'Describe el motivo con al menos 5 caracteres.', 'reason')
  return {
    id: validateId(input.id),
    expectedUpdatedAt: validateVersion(input.expectedUpdatedAt),
    enteredAt,
    exitedAt,
    reason
  }
}

export function validateSettings(input) {
  validateObject(input, ['name', 'number', 'expectedUpdatedAt'])
  const name = validateText(input.name, 'name', 'el nombre de la compañía', 100)
  if (
    typeof input.number !== 'string' ||
    input.number.length > 12 ||
    !/^[A-Za-z0-9 -]*$/.test(input.number)
  ) {
    adminError('VALIDATION_ERROR', 'Revisa el número de la compañía.', 'number')
  }
  return {
    name,
    number: input.number.trim(),
    expectedUpdatedAt: validateVersion(input.expectedUpdatedAt)
  }
}
