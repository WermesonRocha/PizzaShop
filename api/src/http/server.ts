import { buildApp } from './app'

const app = buildApp()

app.listen({ port: 3333, idleTimeout: 255 })

console.log(
  `🔥 HTTP server running at ${app.server?.hostname}:${app.server?.port}`,
)
