const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://docker:docker@localhost:5433/pizzashop_test'

process.env.DB_URL = testDatabaseUrl
process.env.API_BASE_URL = 'http://localhost:3333'
process.env.AUTH_REDIRECT_URL = 'http://localhost:5173'
process.env.JWT_SECRET_KEY = 'test-secret-key-with-at-least-32-chars!!'
process.env.RESEND_API_KEY = 're_test_key'
process.env.CORS_ORIGINS = 'http://localhost:5173'

if (
  !testDatabaseUrl.includes('pizzashop_test') &&
  !testDatabaseUrl.includes(':5433')
) {
  throw new Error(
    'TEST_DATABASE_URL/DB_URL precisa apontar para o banco de teste (pizzashop_test na porta 5433)',
  )
}

const { prepareTestDatabase } = await import('./helpers/db')
await prepareTestDatabase()
