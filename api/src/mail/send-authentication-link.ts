import { env } from '@/env'
import { resend } from './client'
import { AuthenticationMagicLinkTemplate } from './templates/authentication-magic-link'

export interface SendAuthenticationEmailInput {
  to: string
  authLink: string
}

export async function sendAuthenticationEmail({
  to,
  authLink,
}: SendAuthenticationEmailInput): Promise<void> {
  await resend.emails.send({
    from: 'Pizza Shop <naoresponda@fala.dev>',
    to,
    subject: '[Pizza Shop] Link para login',
    react: AuthenticationMagicLinkTemplate({ userEmail: to, authLink }),
  })
}