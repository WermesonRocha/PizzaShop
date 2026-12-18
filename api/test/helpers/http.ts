import { Elysia } from 'elysia'

export async function requestJson<
  T extends { handle: (request: Request) => any },
>(
  app: T,
  path: string,
  init?: RequestInit & { cookie?: string },
): Promise<Response> {
  const headers: Record<string, string> = {}

  if (init?.headers) {
    const h = new Headers(init.headers as any)
    h.forEach((value: string, key: string) => {
      headers[key] = value
    })
  }

  if (init?.body !== undefined && !('content-type' in headers)) {
    headers['content-type'] = 'application/json'
  }

  if (init?.cookie) {
    headers.cookie = init.cookie
  }

  const request = new Request(`http://localhost${path}`, {
    method: init?.method,
    headers,
    body: init?.body as any,
  })

  return app.handle(request)
}
