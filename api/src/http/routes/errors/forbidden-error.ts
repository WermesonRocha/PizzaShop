export class ForbiddenError extends Error {
  readonly code = 'FORBIDDEN'

  constructor(message = 'Forbidden.') {
    super(message)
    this.name = 'ForbiddenError'
  }
}
