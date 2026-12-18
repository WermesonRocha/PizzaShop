export class NotFoundError extends Error {
  readonly code = 'NOT_FOUND'

  constructor(message = 'Not found.') {
    super(message)
    this.name = 'NotFoundError'
  }
}
