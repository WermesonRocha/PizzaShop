import { z } from 'zod'

export const envSchema = z.object({
  API_BASE_URL: z.string().url(),
  AUTH_REDIRECT_URL: z.string().url(),
  DB_URL: z.string().url().min(1),
  JWT_SECRET_KEY: z.string().min(32),
  RESEND_API_KEY: z.string().min(1),
  CORS_ORIGINS: z
    .string()
    .min(1)
    .transform((value) => value.split(',').map((origin) => origin.trim()))
    .refine(
      (origins) =>
        origins.length > 0 &&
        origins.every((origin) => z.string().url().safeParse(origin).success),
      {
        message:
          'CORS_ORIGINS deve ser uma lista de URLs separadas por vírgula',
      },
    ),
  TZ: z.string().default('America/Sao_Paulo'),
})

export const env = envSchema.parse(process.env)

if (!process.env.TZ) {
  process.env.TZ = env.TZ
}
