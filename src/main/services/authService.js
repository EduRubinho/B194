import bcrypt from 'bcryptjs'
import { randomUUID } from 'node:crypto'
import { createUserRepository, toPublicUser } from '../repositories/userRepository.js'
import { AuthError } from './authErrors.js'
import { validateInitialAdmin, validateLogin } from './authValidation.js'

const SESSION_LENGTH = { attendance: 2 * 60 * 1000, administration: 15 * 60 * 1000 }
const ATTEMPT_WINDOW_MS = 5 * 60 * 1000
const LOCKOUT_MS = 60 * 1000

export function createAuthService({ database, clock = Date.now, passwordRounds = 12 }) {
  const users = createUserRepository(database)
  const sessions = new Map()
  const generations = new Map()
  const attempts = new Map()
  const loginInProgress = new Set()
  let setupInProgress = false
  let dummyHash = null

  function logout(ownerId) {
    sessions.delete(ownerId)
    generations.set(ownerId, (generations.get(ownerId) ?? 0) + 1)
  }

  function attemptFor(code) {
    const now = clock()
    const attempt = attempts.get(code)
    if (
      attempt &&
      (now - attempt.startedAt >= ATTEMPT_WINDOW_MS ||
        (attempt.blockedUntil && now >= attempt.blockedUntil))
    ) {
      attempts.delete(code)
      return null
    }
    return attempt
  }

  function failLogin(code) {
    if (attempts.size >= 200 && !attempts.has(code)) attempts.delete(attempts.keys().next().value)
    const attempt = attemptFor(code) ?? { count: 0, startedAt: clock(), blockedUntil: 0 }
    attempt.count += 1
    if (attempt.count >= 5) attempt.blockedUntil = clock() + LOCKOUT_MS
    attempts.set(code, attempt)
    throw new AuthError(
      'INVALID_CREDENTIALS',
      'Código o contraseña incorrectos, o cuenta no habilitada.'
    )
  }

  function getSession(ownerId) {
    const session = sessions.get(ownerId)
    if (!session) return null
    const user = users.findById(session.userId)
    if (
      clock() >= session.expiresAt ||
      !user?.active ||
      user.updatedAt !== session.userUpdatedAt ||
      user.passwordHash !== session.passwordHash ||
      (session.scope === 'administration' && user.role !== 'ADMIN')
    ) {
      logout(ownerId)
      return null
    }
    return { user: toPublicUser(user), scope: session.scope, expiresAt: session.expiresAt }
  }

  function requireSession(ownerId, scope = null) {
    const session = getSession(ownerId)
    if (!session) throw new AuthError('SESSION_EXPIRED', 'La sesión terminó. Ingresa nuevamente.')
    if (
      scope &&
      (session.scope !== scope || (scope === 'administration' && session.user.role !== 'ADMIN'))
    ) {
      throw new AuthError(
        'FORBIDDEN',
        scope === 'administration'
          ? 'Este acceso requiere una cuenta de administrador.'
          : 'Ingresa desde el acceso de Asistencia.'
      )
    }
    return session
  }

  return {
    getSetupStatus() {
      return { needsSetup: !users.hasUsers() }
    },

    async setupInitialAdmin(input) {
      if (users.hasUsers())
        throw new AuthError('SETUP_COMPLETE', 'La cuenta inicial ya fue configurada.')
      if (setupInProgress)
        throw new AuthError('BUSY', 'La cuenta inicial se está creando. Espera un momento.')
      const profile = validateInitialAdmin(input)
      setupInProgress = true
      try {
        const passwordHash = await bcrypt.hash(profile.password, passwordRounds)
        return users.createFirstAdmin(profile, passwordHash, clock())
      } finally {
        setupInProgress = false
      }
    },

    async login(ownerId, input) {
      // Todo nuevo intento termina la sesión anterior, incluso si las credenciales fallan.
      logout(ownerId)
      const credentials = validateLogin(input)
      if (loginInProgress.has(ownerId))
        throw new AuthError('BUSY', 'Espera a que termine la validación anterior.')
      if (attemptFor(credentials.code)?.blockedUntil > clock()) {
        throw new AuthError(
          'RATE_LIMITED',
          'Demasiados intentos fallidos. Espera un minuto e intenta nuevamente.'
        )
      }
      const generation = generations.get(ownerId)
      loginInProgress.add(ownerId)
      try {
        const user = users.findByCode(credentials.code)
        // Comparar también los códigos inexistentes sin revelar si una cuenta existe.
        if (!user && !dummyHash) dummyHash = bcrypt.hash(randomUUID(), passwordRounds)
        const valid = await bcrypt.compare(
          credentials.password,
          user?.passwordHash ?? (await dummyHash)
        )
        if (generations.get(ownerId) !== generation) {
          throw new AuthError('AUTH_CANCELLED', 'El acceso fue cancelado. Intenta nuevamente.')
        }
        const currentUser = user ? users.findById(user.id) : null
        if (
          !valid ||
          !currentUser?.active ||
          currentUser.passwordHash !== user.passwordHash ||
          currentUser.updatedAt !== user.updatedAt
        ) {
          failLogin(credentials.code)
        }
        attempts.delete(credentials.code)
        if (credentials.scope === 'administration' && currentUser.role !== 'ADMIN') {
          throw new AuthError('FORBIDDEN', 'Este acceso requiere una cuenta de administrador.')
        }
        sessions.set(ownerId, {
          userId: currentUser.id,
          scope: credentials.scope,
          expiresAt: clock() + SESSION_LENGTH[credentials.scope],
          userUpdatedAt: currentUser.updatedAt,
          passwordHash: currentUser.passwordHash
        })
        return getSession(ownerId)
      } finally {
        loginInProgress.delete(ownerId)
      }
    },

    getSession,
    getAdminSession(ownerId) {
      return requireSession(ownerId, 'administration')
    },
    requireSession,
    getSessionGeneration: (ownerId) => generations.get(ownerId) ?? 0,
    revokeUserSessions(userId) {
      for (const [ownerId, session] of sessions) {
        if (session.userId === userId) logout(ownerId)
      }
    },
    logout,
    clear() {
      for (const ownerId of generations.keys()) logout(ownerId)
      sessions.clear()
      attempts.clear()
    }
  }
}
