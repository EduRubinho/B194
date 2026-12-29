export class AttendanceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'AttendanceError'
    this.code = code
  }
}
