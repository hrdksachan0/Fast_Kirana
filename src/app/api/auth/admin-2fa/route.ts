import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { normalizePhone, getLast10Digits, isValidIndianPhone } from '@/lib/phone'
import { findCanonicalUser } from '@/lib/superadmin-config'
import { sendOtpEmail } from '@/lib/mail'
import { sendWhatsAppOtp } from '@/lib/whatsapp'
import { isDevBypassActive, getDevBypassPassword } from '@/lib/auth-bypass-config'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    let input = String(body?.email || '').trim()
    const password = String(body?.password || '')

    if (!input || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
    }

    if (input.toLowerCase() === 'superadmin') input = 'yuvrajyadavgtm26@gmail.com'
    if (input.toLowerCase() === 'admin') input = 'hardiksachan26@gmail.com'

    const isPhone = isValidIndianPhone(input)
    const normPhone = normalizePhone(input)
    const cleanPhoneDigits = getLast10Digits(input)

    let user: any = null
    if (isPhone) {
      const matchingUsers = await prisma.user.findMany({
        where: {
          OR: [
            { phone: normPhone },
            { phone: cleanPhoneDigits },
            { phone: `+91${cleanPhoneDigits}` },
            { email: input.toLowerCase() },
          ],
        },
      })
      const canonicalUser = findCanonicalUser(matchingUsers, cleanPhoneDigits)
      user = canonicalUser || matchingUsers.find((u) => u.role !== 'USER' || !!u.passwordHash) || matchingUsers[0]
    } else {
      user = await prisma.user.findUnique({
        where: { email: input.toLowerCase() },
      })
    }

    if (!user || user.isBlocked || user.deletedAt !== null) {
      return NextResponse.json({ error: 'Invalid credentials or account blocked' }, { status: 401 })
    }

    const isBypass = isDevBypassActive() && password === getDevBypassPassword()
    if (!isBypass) {
      if (!user.passwordHash) {
        return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
      }
      const isValid = await bcrypt.compare(password, user.passwordHash)
      if (!isValid) {
        return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
      }
    }

    const roleUpper = String(user.role || 'USER').toUpperCase()
    if (roleUpper !== 'ADMIN' && roleUpper !== 'SUPER_ADMIN') {
      return NextResponse.json({ requires2FA: false })
    }

    const otp = crypto.randomInt(100000, 1000000).toString()
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000)
    const twoFaKey = `2fa:${user.id}`

    await prisma.$transaction([
      prisma.otpToken.deleteMany({ where: { email: twoFaKey } }),
      prisma.otpToken.create({
        data: {
          email: twoFaKey,
          token: otp,
          expiresAt,
        },
      }),
    ])

    const channels: string[] = []
    const userEmail = String(user.email || '').toLowerCase().trim()
    const isInternalEmail =
      !userEmail ||
      userEmail.endsWith('@fastkirana.com') ||
      userEmail.endsWith('@fastkirana.in') ||
      userEmail.endsWith('@users.fastkirana.in')

    if (!isInternalEmail && userEmail.includes('@')) {
      try {
        await sendOtpEmail(userEmail, otp)
        channels.push(userEmail)
      } catch (err) {
        console.warn('[Admin 2FA] Email OTP send failed:', err)
      }
    }

    const userPhoneDigits = getLast10Digits(user.phone || '')
    // Never send 2FA OTP to the shared store phone (8112849854); send to personal WhatsApp or Super Admin fallback
    if (userPhoneDigits.length === 10 && userPhoneDigits !== '8112849854') {
      const sent = await sendWhatsAppOtp(`+91${userPhoneDigits}`, otp).catch(() => false)
      if (sent) {
        channels.push(`+91 ******${userPhoneDigits.slice(-4)}`)
      }
    } else if (channels.length === 0) {
      // Fallback: route 2FA OTP to owner's personal WhatsApp (+917054470303)
      const sent = await sendWhatsAppOtp('+917054470303', otp).catch(() => false)
      if (sent) {
        channels.push('+91 ******0303')
      }
    }

    return NextResponse.json({
      requires2FA: true,
      channelLabel: channels.join(' & ') || 'your registered email / WhatsApp',
    })
  } catch (err) {
    console.error('[Admin 2FA] Error:', err)
    return NextResponse.json({ error: 'Failed to initiate 2FA verification' }, { status: 500 })
  }
}
