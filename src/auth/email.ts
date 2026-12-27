import {
  GetPasswordResetEmailContentFn,
  GetVerificationEmailContentFn,
} from 'wasp/server/auth'
import { emailLayout } from '../lib/email-layout'

export const getVerificationEmailContent: GetVerificationEmailContentFn = ({
  verificationLink,
}) => ({
  subject: 'Welcome to steg - Verify Your Email',
  text: `Welcome to steg! Please verify your email by clicking this link: ${verificationLink}`,
  html: emailLayout({
    heading: 'Verify your email',
    text: 'Thanks for signing up! Please verify your email address to start tracking your progress.',
    link: { url: verificationLink, label: 'verify email' },
    note: "If you didn't create an account with steg, you can safely ignore this email.",
  }),
})

export const getPasswordResetEmailContent: GetPasswordResetEmailContentFn = ({
  passwordResetLink,
}) => ({
  subject: 'Reset Your steg Password',
  text: `Reset your steg password by clicking this link: ${passwordResetLink}`,
  html: emailLayout({
    heading: 'Reset your password',
    text: 'We received a request to reset your password. Click the button below to choose a new one.',
    link: { url: passwordResetLink, label: 'reset password' },
    note: "If you didn't request a password reset, you can safely ignore this email.",
  }),
})
