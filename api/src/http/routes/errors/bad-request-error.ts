export class BadRequestError extends Error {
  readonly code: string

  constructor(message = 'Bad request.', code = 'BAD_REQUEST') {
    super(message)
    this.name = 'BadRequestError'
    this.code = code
  }
}
