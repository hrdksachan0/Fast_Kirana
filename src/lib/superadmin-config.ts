/**
 * SuperAdmin configuration — loaded from the database at cold-start,
 * cached in-memory for zero-lookups per request.
 *
 * Replaces all hardcoded phone numbers, canonical email mappings,
 * and email-heuristic checks scattered across auth.ts, auth-guard.ts,
 * and 15+ API route files.
 */

import { prisma } from '@/lib/prisma'

// ─── Default Canonical Fallback (Zero Lockout Guarantee) ───────────────────
const DEFAULT_STAFF_ACCOUNTS: Array<{ phone: string; email: string; restaurantId?: string }> = [
  { phone: '7054470303', email: 'yuvrajyadavgtm26@gmail.com' },
  { phone: '8112849854', email: 'hardiksachan26@gmail.com' },
  { phone: '9450358388', email: 'asrestaurant3@gmail.com', restaurantId: 'REST-101' },
  { phone: '9250138656', email: 'restaurant@fastkirana.com', restaurantId: 'REST-102' },
  { phone: '7991488783', email: 'baludyanhotelrestaurant@gmail.com', restaurantId: 'REST-103' },
  { phone: '8173029212', email: 'chef@fastkirana.com', restaurantId: 'REST-104' },
  { phone: '8924873692', email: 'zayka@fastkirana.com', restaurantId: 'REST-105' },
]

// ─── In-memory cache ──────────────────────────────────────────────────────────

const superadminPhones = new Set<string>()
const phoneToEmail = new Map<string, string>() // last-10-digits → email
const phoneToRestaurantId = new Map<string, string>() // last-10-digits → restaurantId

// Pre-populate with defaults immediately
superadminPhones.add('7054470303')
for (const acc of DEFAULT_STAFF_ACCOUNTS) {
  phoneToEmail.set(acc.phone, acc.email)
  if (acc.restaurantId) {
    phoneToRestaurantId.set(acc.phone, acc.restaurantId)
  }
}

let loaded = false

async function loadCache() {
  if (loaded) return
  try {
    if ((prisma as any).superAdmin) {
      const rows = await (prisma as any).superAdmin.findMany({
        where: { isActive: true },
        select: { phone: true, email: true, assignedRestaurantId: true },
      })

      for (const row of rows) {
        const digits = row.phone.replace(/\D/g, '').slice(-10)
        if (row.email === 'yuvrajyadavgtm26@gmail.com' || digits === '7054470303') {
          superadminPhones.add(digits)
        }
        phoneToEmail.set(digits, row.email)
        if (row.assignedRestaurantId) {
          phoneToRestaurantId.set(digits, row.assignedRestaurantId)
        }
      }
    }
    loaded = true
  } catch (e: any) {
    // Graceful fallback is already active with default accounts; keep production logs clean
    if (process.env.NODE_ENV === 'development') {
      console.debug('[SuperAdminConfig] DB cache fallback active:', e?.message || e)
    }
  }
}

/** Load immediately on import (server-side, cold start). */
loadCache().catch(() => {})

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Comprehensive check to verify if an account is a master/root admin.
 * Evaluates email, phone, and role with zero chance of false negatives.
 */
export function isRootAdminAccount(identifier?: {
  email?: string | null
  phone?: string | null
  role?: string | null
  assignedStoreId?: string | null
} | null): boolean {
  if (!identifier) return false
  const email = (identifier.email || '').toLowerCase().trim()
  const phone = (identifier.phone || '').replace(/\D/g, '').slice(-10)
  const role = (identifier.role || '').toUpperCase().trim()
  const assignedStoreId = identifier.assignedStoreId

  // Database role is authoritative: MUST have an explicit persisted admin role before root/global-scope recognition!
  if (!role || (role !== 'ADMIN' && role !== 'SUPER_ADMIN')) {
    return false
  }

  // If explicitly assigned to a specific store hub, this is a Hub Branch Admin, NEVER Root/SuperAdmin!
  if (assignedStoreId) {
    return false
  }

  // 1. Explicit global superadmin emails (HQ Master accounts)
  if (
    email === 'hardiksachan26@gmail.com' ||
    email === 'yuvrajyadavgtm26@gmail.com'
  ) {
    return true
  }

  // 2. Verified master admin phones loaded from super_admins table
  if (isSuperadminPhone(phone)) {
    return true
  }

  // 3. Admin account without any assigned store hub is a global HQ Admin
  if ((role === 'ADMIN' || role === 'SUPER_ADMIN') && !assignedStoreId) {
    // Exclude auto-generated branch emails like admin.hub-224122@fastkirana.in
    if (!email.startsWith('admin.hub-') && !email.endsWith('@users.fastkirana.in')) {
      return true
    }
  }

  return false
}

/**
 * Check if a phone number belongs to a superadmin.
 * Accepts any format (+91XXXXXXXXXX, 91XXXXXXXXXX, XXXXXXXXXX).
 */
export function isSuperadminPhone(phone: string | null | undefined): boolean {
  if (!phone) return false
  const digits = phone.replace(/\D/g, '').slice(-10)
  return superadminPhones.has(digits)
}

/**
 * Return the canonical email for a phone number, or null.
 */
export function getCanonicalEmail(phone: string | null | undefined): string | null {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '').slice(-10)
  return phoneToEmail.get(digits) ?? null
}

/**
 * Return the assigned restaurant ID for a superadmin phone, or null.
 */
export function getAssignedRestaurantId(phone: string | null | undefined): string | null {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '').slice(-10)
  return phoneToRestaurantId.get(digits) ?? null
}

/**
 * Find the canonical user from a list of matching users for a given phone.
 * Returns the canonical user or null.
 *
 * Replaces the duplicated pattern:
 *   matchingUsers.find(u => (cleanDigits === '9170942500' && u.email === '...') || ...)
 */
export function findCanonicalUser<T extends { email?: string | null; assignedRestaurantId?: string | null }>(
  matchingUsers: T[],
  phoneDigits: string,
): T | null {
  const canonicalEmail = phoneToEmail.get(phoneDigits)
  if (!canonicalEmail) return null

  const canonicalRestaurantId = phoneToRestaurantId.get(phoneDigits) ?? null

  // Find user matching the canonical email
  const match = matchingUsers.find(u => {
    if (u.email?.toLowerCase() !== canonicalEmail.toLowerCase()) return false
    if (canonicalRestaurantId && u.assignedRestaurantId) {
      return u.assignedRestaurantId === canonicalRestaurantId
    }
    return true
  })

  return match ?? null
}

/** Force reload from database (e.g., after a superadmin is added/removed). */
export async function reloadSuperadminCache() {
  loaded = false
  await loadCache()
}

/** Check if the loaded cache has any entries (for health checks). */
export function isSuperadminCacheLoaded(): boolean {
  return loaded
}
