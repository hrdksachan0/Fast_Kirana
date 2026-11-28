import type { NextAuthConfig } from 'next-auth'
import Google from 'next-auth/providers/google'
import { SignJWT, jwtVerify } from 'jose'
import { isRootAdminAccount } from '@/lib/superadmin-config'

// Clean environment variables (removes quotes if copy-pasted with quotes)
const getCleanEnv = (key: string): string => {
  let val = process.env[key] || ''
  val = val.trim()
  if (val.startsWith('"') && val.endsWith('"')) {
    val = val.substring(1, val.length - 1)
  }
  if (val.startsWith("'") && val.endsWith("'")) {
    val = val.substring(1, val.length - 1)
  }
  return val.trim()
}

const googleClientId = getCleanEnv('GOOGLE_CLIENT_ID')
const googleClientSecret = getCleanEnv('GOOGLE_CLIENT_SECRET')

export const authConfig = {
  // trustHost must be set via NEXTAUTH_URL env var, not trustHost: true.
  // Production deployments MUST set NEXTAUTH_URL to validate Host headers.
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      allowDangerousEmailAccountLinking: true,
      authorization: {
        params: {
          prompt: 'select_account',
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session, account }) {
      if (user) {
        const isMasterUser = isRootAdminAccount({
          email: user.email,
          phone: (user as any).phone,
          role: (user as any).role,
        })
        token.role = isMasterUser ? 'ADMIN' : (user as any).role
        token.id = user.id
        token.phone = (user as any).phone
        token.assignedRestaurantId = (user as any).assignedRestaurantId
        token.assignedStoreId = (user as any).assignedStoreId
        
        // If it's a virtual email from WhatsApp login, clean it and set it as the email token field
        if (user.email && user.email.startsWith('wa-') && user.email.includes('@fastkirana.com')) {
          const phoneDigits = user.email.split('@')[0].replace('wa-', '')
          const cleanPhone = phoneDigits.length === 12 && phoneDigits.startsWith('91')
            ? phoneDigits.slice(2)
            : phoneDigits
          token.email = `+91 ${cleanPhone}`
        } else {
          token.email = user.email
        }
      }
      if (trigger === 'update' && session) {
        if (session.name) token.name = session.name
        // Phone and email cannot be updated client-side through session update to prevent privilege escalation
      }

      // Ensure token always has real-time DB role, phone, and assignedStoreId
      // Identity is strictly anchored to token.id (or initial user.id)
      const authenticatedUserId = (token.id || user?.id) as string
      if (authenticatedUserId) {
        try {
          const { prisma } = await import('@/lib/prisma')
          const dbUser = await prisma.user.findUnique({
            where: { id: authenticatedUserId },
            select: { id: true, email: true, role: true, assignedRestaurantId: true, assignedStoreId: true, phone: true, isBlocked: true, passwordHash: true }
          })
          if (dbUser && !dbUser.isBlocked) {
            const dbRole = String(dbUser.role || 'USER').toUpperCase()
            const currentPwdVer = dbUser.passwordHash ? String(dbUser.passwordHash).slice(-10) : null

            if (user) {
              // Fresh login: stamp current password fingerprint & admin login timestamp
              token.pwdVer = currentPwdVer
              if (dbRole === 'ADMIN' || dbRole === 'SUPER_ADMIN') {
                token.adminLoginAt = Date.now()
              }
            } else if (dbRole === 'ADMIN' || dbRole === 'SUPER_ADMIN') {
              // Existing Admin session: immediately invalidate if password was rotated
              if (currentPwdVer && token.pwdVer !== currentPwdVer) {
                return null
              }
              // Auto-expire Admin Web session after 12 hours
              if (!token.adminLoginAt) {
                token.adminLoginAt = Date.now()
              } else if (Date.now() - Number(token.adminLoginAt) > 12 * 60 * 60 * 1000) {
                return null
              }
            }

            token.id = dbUser.id
            token.role = dbUser.role || 'USER'
            token.assignedRestaurantId = dbUser.assignedRestaurantId
            token.assignedStoreId = dbUser.assignedStoreId
            if (dbUser.phone) token.phone = dbUser.phone
            if (dbUser.email) token.email = dbUser.email
          } else {
            token.role = 'USER'
          }
        } catch (e) {
          if (!token.role) token.role = 'USER'
        }
      }

      // Flag users who logged in via Email/Google without an attached phone number
      token.needsPhoneVerification = !token.phone || String(token.phone).trim() === ''

      return token
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string
        const isMaster = isRootAdminAccount({
          email: (token.email || session.user.email) as string,
          phone: (token.phone || (session.user as any)?.phone) as string,
          role: token.role as string,
        })
        session.user.role = isMaster ? 'ADMIN' : (token.role as any)
        session.user.phone = token.phone as string
        session.user.assignedRestaurantId = token.assignedRestaurantId as string
        session.user.assignedStoreId = token.assignedStoreId as string
        session.user.needsPhoneVerification = Boolean(token.needsPhoneVerification)
        ;(session.user as any).pwdVer = (token.pwdVer as string | null) ?? null
        if (token.email) {
          session.user.email = token.email as string
        }

        // Bridge to FastAPI: Generate standard HS256 JWT
        try {
          const secretStr = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || ''
          if (secretStr && token.id) {
            const secret = new TextEncoder().encode(secretStr)
            const fastToken = await new SignJWT({
              id: token.id,
              sub: token.id,
              email: (token.email || session.user.email || null) as string | null,
              role: session.user.role,
              phone: (token.phone || (session.user as any)?.phone || null) as string | null,
              assignedRestaurantId: (token.assignedRestaurantId || null) as string | null,
              assignedStoreId: (token.assignedStoreId || null) as string | null,
              pwdVer: (token.pwdVer || null) as string | null,
            })
              .setProtectedHeader({ alg: 'HS256' })
              .setIssuedAt()
              .setExpirationTime(
                String(session.user.role || '').toUpperCase() === 'ADMIN' ||
                  String(session.user.role || '').toUpperCase() === 'SUPER_ADMIN'
                  ? '12h'
                  : '30d'
              )
              .sign(secret)

            session.fastapiToken = fastToken
            session.user.fastapiToken = fastToken
          }
        } catch (jwtErr) {
          console.error('Error signing FastAPI token in authConfig session:', jwtErr)
        }
      }
      return session
    },
  },
  session: {
    strategy: 'jwt',
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
} satisfies NextAuthConfig
