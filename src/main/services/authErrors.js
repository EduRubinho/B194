export class AuthError extends Error {
  constructor(code, message, field = null) {
    super(message)
    this.name = 'AuthError'
    this.code = code
    this.field = field
  }
}
