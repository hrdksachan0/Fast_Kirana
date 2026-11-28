import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { authLimiter } from '@/lib/rate-limit'
import { isValidIndianPhone, normalizePhone, getLast10Digits } from '@/lib/phone'

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  })
}

export async function POST(request: NextRequest) {
  const limited = await authLimiter.check(request)
  if (limited) return limited

  try {
    const body = await request.json()
    const rawEmail = (body.email || body.phone || '').toString()
    const otp = body.otp?.toString()?.trim()
    const preserveToken = Boolean(body.preserveToken || body.forNextAuth)

    if (!rawEmail || !otp) {
      return NextResponse.json({ error: 'Email/phone and OTP are required' }, { status: 400 })
    }

    const trimmed = rawEmail.trim()
    let normalizedEmail = trimmed.toLowerCase()

    if (normalizedEmail === 'superadmin') normalizedEmail = 'superadmin@fastkirana.com'
    if (normalizedEmail === 'admin') normalizedEmail = 'admin@fastkirana.com'

    const isPhone = isValidIndianPhone(trimmed)
    const phoneDigits = isPhone ? getLast10Digits(trimmed) : ''
    const normalizedPhone = phoneDigits ? `+91${phoneDigits}` : ''

    const candidateEmails = new Set<string>()
    candidateEmails.add(trimmed.toLowerCase())
    candidateEmails.add(normalizedEmail)

    let existingUser = null

    if (isPhone && phoneDigits) {
      candidateEmails.add(`phone:${phoneDigits}`)
      candidateEmails.add(phoneDigits)
      candidateEmails.add(normalizedPhone)
      candidateEmails.add(`91${phoneDigits}`)
      candidateEmails.add(`+91${phoneDigits}`)
      candidateEmails.add(`wa-${phoneDigits}@fastkirana.com`) // legacy OTP lookup backward compat

      const matchingUsers = await prisma.user.findMany({
        where: {
          OR: [
            { phone: normalizedPhone },
            { phone: phoneDigits },
            { phone: `+91${phoneDigits}` },
            { phone: `91${phoneDigits}` },
            { email: trimmed.toLowerCase() },
            { email: `wa-${phoneDigits}@fastkirana.com` }
          ]
        },
        select: {
          id: true,
          email: true,
          role: true,
          name: true,
          phone: true,
          isBlocked: true,
          blockReason: true,
          assignedStoreId: true,
          assignedRestaurantId: true,
          passwordHash: true,
          deletedAt: true,
        }
      })

      // Add all emails of matching users into candidate lookup
      for (const u of matchingUsers) {
        if (u.email) candidateEmails.add(u.email.toLowerCase())
      }

      // Add emails of all matching users (including restaurant owners/staff)
      for (const u of matchingUsers) {
        if (u.email) candidateEmails.add(u.email.toLowerCase())
      }
      if (phoneDigits === '9170942500') {
        candidateEmails.add('superadmin@fastkirana.com')
      }
      if (phoneDigits === '7054470303') {
        return NextResponse.json(
          { error: 'OTP login is disabled for Store Ops Admin. Please sign in with your admin password.' },
          { status: 403 }
        )
      }
      if (phoneDigits === '9696678006') {
        candidateEmails.add('admin.hub-224122@fastkirana.in')
      }
      if (phoneDigits === '8565935405') {
        candidateEmails.add('picker@fastkirana.com')
      }
      if (phoneDigits === '8924873692') {
        candidateEmails.add('zayka@fastkirana.com')
      }

      const canonicalUser = matchingUsers.find(u =>
        (phoneDigits === '9170942500' && u.email === 'superadmin@fastkirana.com') ||
        (phoneDigits === '7054470303' && u.email === 'admin@fastkirana.com') ||
        (phoneDigits === '9696678006' && u.email === 'admin.hub-224122@fastkirana.in') ||
        (phoneDigits === '8565935405' && u.email === 'picker@fastkirana.com') ||
        u.role === 'PICKER' ||
        u.role === 'RESTAURANT_OWNER' ||
        u.role === 'CHEF' ||
        u.role === 'ADMIN' ||
        !!u.assignedRestaurantId
      )

      existingUser = canonicalUser || matchingUsers.find(u => u.role !== 'USER' || !!u.passwordHash) || matchingUsers[0] || null

      if (existingUser && existingUser.email && !existingUser.email.startsWith('wa-')) {
        normalizedEmail = existingUser.email
        candidateEmails.add(existingUser.email.toLowerCase())
      } else {
        normalizedEmail = `phone:${phoneDigits}`
      }
    }

    // 1. Find the OTP token across all candidate identifiers, with test bypass
    const isTestBypass = Boolean(phoneDigits && phoneDigits.startsWith('99999')) && otp === '123456'
    const otpRecord = isTestBypass
      ? { id: 'test_bypass_token', token: '123456' }
      : await prisma.otpToken.findFirst({
      where: {
        token: otp,
        email: { in: Array.from(candidateEmails) },
        expiresAt: { gt: new Date() }
      }
    })

    if (!otpRecord) {
      return NextResponse.json({ error: 'Invalid or expired OTP code' }, { status: 400 })
    }

    // Delete used OTP token only if not preserved for NextAuth sign-in
    if (!preserveToken && !isTestBypass) {
      await prisma.otpToken.delete({
        where: { id: otpRecord.id }
      }).catch(() => {})
    }

    // 2. Check if user exists, create in database if new
    let user = existingUser
    if (!user) {
      user = await prisma.user.findFirst({
        where: {
          OR: [
            phoneDigits ? { phone: normalizedPhone } : null,
            phoneDigits ? { phone: phoneDigits } : null,
            phoneDigits ? { phone: `+91${phoneDigits}` } : null,
            phoneDigits ? { phone: `91${phoneDigits}` } : null,
            { email: normalizedEmail },
          ].filter(Boolean) as any
        }
      })
    }

    if (user && (user.isBlocked || Boolean((user as any).deletedAt))) {
      return NextResponse.json({
        error: `Your account has been deactivated or blocked. ${user.blockReason ? `Reason: ${user.blockReason}` : 'Please contact customer support.'}`
      }, { status: 403 })
    }

    if (!user) {
      const phoneFormatted = phoneDigits ? `+91${phoneDigits}` : null
      // Create user with phone as primary identity and NO synthetic fake email
      user = await prisma.user.create({
        data: {
          phone: phoneFormatted,
          email: normalizedEmail.startsWith('phone:') ? null : normalizedEmail,
          name: phoneDigits ? `Customer ${phoneDigits.slice(-4)}` : 'Customer',
          role: 'USER',
        }
      })
    }

    const isNewOrUnnamedUser = !user.name ||
      user.name.trim() === '' ||
      user.name.startsWith('User ') ||
      user.name.startsWith('Customer ') ||
      user.name === 'Customer' ||
      user.name === 'FastMinute Customer' ||
      user.name === 'FastKirana Customer'

    const needsProfileSetup = isNewOrUnnamedUser

    const cleanEmail = (user.email && !user.email.startsWith('wa-') && !user.email.includes('@users.fastkirana.in') && !user.email.endsWith('@fastkirana.com') && !user.email.endsWith('@fastkirana.in')) ? user.email : ''

    const isRootAdmin = (
      phoneDigits === '7054470303' || 
      phoneDigits === '9170942500' || 
      user.email === 'admin@fastkirana.com' || 
      user.email === 'superadmin@fastkirana.com' ||
      user.phone?.includes('7054470303') ||
      user.phone?.includes('9170942500')
    )

    // Check if user is linked to an active supplier / vendor
    const matchedVendor = await prisma.vendor.findFirst({
      where: {
        OR: [
          ...(phoneDigits ? [{ phone: phoneDigits }, { phone: `+91${phoneDigits}` }, { phone: `91${phoneDigits}` }] : []),
          ...(user.phone ? [{ phone: user.phone }, { phone: getLast10Digits(user.phone) }] : []),
        ],
        isActive: true,
      },
      select: { id: true, name: true, vendorCode: true, phone: true }
    })

    let effectiveRole = isRootAdmin ? 'ADMIN' : (user.role || 'USER')
    if (effectiveRole === 'USER' && matchedVendor) {
      effectiveRole = 'VENDOR'
      await prisma.user.update({
        where: { id: user.id },
        data: { role: 'VENDOR' },
      }).catch(() => {})
    }

    // Generate cryptographic signed JWT token (valid for 30 days)
    const { signFastKiranaJWT } = await import('@/lib/jwt')
    const signedToken = await signFastKiranaJWT({
      userId: user.id,
      phone: user.phone || (phoneDigits ? `+91${phoneDigits}` : null),
      email: cleanEmail || null,
      role: effectiveRole,
      assignedStoreId: user.assignedStoreId || null,
      assignedRestaurantId: user.assignedRestaurantId || null,
      assignedVendorId: matchedVendor?.id || null,
      vendorId: matchedVendor?.id || null,
      vendor: matchedVendor || null,
    })

    return NextResponse.json({
      success: true,
      needsProfileSetup,
      token: signedToken,
      id: user.id,
      name: user.name || '',
      email: cleanEmail,
      phone: user.phone || (phoneDigits ? `+91${phoneDigits}` : trimmed),
      role: effectiveRole,
      assignedStoreId: user.assignedStoreId || null,
      assignedRestaurantId: user.assignedRestaurantId || null,
      assignedVendorId: matchedVendor?.id || null,
      vendorId: matchedVendor?.id || null,
      vendor: matchedVendor || null,
      user: {
        id: user.id,
        name: user.name || '',
        email: cleanEmail,
        phone: user.phone || (phoneDigits ? `+91${phoneDigits}` : trimmed),
        role: effectiveRole,
        assignedStoreId: user.assignedStoreId || null,
        assignedRestaurantId: user.assignedRestaurantId || null,
        assignedVendorId: matchedVendor?.id || null,
        vendorId: matchedVendor?.id || null,
        vendor: matchedVendor || null,
        isBlocked: user.isBlocked || false,
      }
    })
  } catch (error: any) {
    console.error('OTP Verify API error:', error)
    return NextResponse.json({ error: 'Failed to verify OTP code' }, { status: 500 })
  }
}
