import { createClerkClient, verifyToken } from '@clerk/backend'
import { db } from './db.js'
import { ApiError } from './util.js'
import { CLINICS, OTHER_CLINIC_ROLES, STAFF_ROLES } from './roles.js'
import { DEMO_ENABLED, demoUserFromRequest } from './demo.js'

let clerk
const cache = new Map() // clerk user id -> { at, user }
const TTL_MS = 60_000

/** true / false = row found in the clinic `users` table (active or not), null = no row / table missing */
async function clinicRowActive(userId) {
  try {
    const { rows } = await db.query('SELECT is_active FROM users WHERE uid = $1', [userId])
    return rows.length ? rows[0].is_active === true : null
  } catch {
    return null
  }
}

/**
 * Reads the Clerk session token from "Authorization: Bearer ...", verifies it with Clerk and returns
 * { id, name, email, phone, role, clinicIds, primaryClinicId } - or null when nobody is logged in.
 *
 * role comes ONLY from Clerk public metadata. Clinic staff must ALSO have an active row in the clinic
 * `users` table, so a clinic admin can switch an account off (role becomes DISABLED).
 */
export async function getUserFromRequest(req) {
  if (DEMO_ENABLED) return demoUserFromRequest(req) // local demo: no Clerk
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return null

  let userId
  try {
    const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY })
    userId = payload.sub
  } catch {
    return null
  }
  if (!userId) return null

  const hit = cache.get(userId)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.user

  clerk ??= createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })
  let cu
  try {
    cu = await clerk.users.getUser(userId)
  } catch {
    throw new ApiError(401, 'Authentication required')
  }
  const primary = cu.emailAddresses.find((e) => e.id === cu.primaryEmailAddressId) || cu.emailAddresses[0]
  const email = (primary?.emailAddress || '').toLowerCase()
  const verified = primary?.verification?.status === 'verified'
  const phone = cu.phoneNumbers.find((p) => p.id === cu.primaryPhoneNumberId)?.phoneNumber || ''
  const name =
    [cu.firstName, cu.lastName].filter(Boolean).join(' ').trim() || cu.username || email.split('@')[0] || 'Customer'

  const meta = cu.publicMetadata || {}
  const wanted = typeof meta.role === 'string' ? meta.role : ''
  let role = 'CUSTOMER'
  if (wanted === 'SHOP_ADMIN' || wanted === 'admin') role = verified ? 'SHOP_ADMIN' : 'CUSTOMER' // "admin" = old name
  else if (wanted === 'SUPER_ADMIN') role = verified ? 'SUPER_ADMIN' : 'CUSTOMER'
  else if (STAFF_ROLES.includes(wanted) || OTHER_CLINIC_ROLES.includes(wanted)) role = wanted

  if (role === 'SUPER_ADMIN') {
    if ((await clinicRowActive(userId)) === false) role = 'DISABLED'
  } else if (STAFF_ROLES.includes(role) || OTHER_CLINIC_ROLES.includes(role)) {
    if ((await clinicRowActive(userId)) !== true) role = 'DISABLED' // no row, switched off, or clinic tables missing
  }
  if (meta.isActive === false) role = 'DISABLED'

  const known = new Set(CLINICS.map((c) => c.clinicId))
  const clinicIds = (Array.isArray(meta.clinicIds) ? meta.clinicIds : []).filter((id) => known.has(id))
  const primaryClinicId = known.has(meta.primaryClinicId) ? meta.primaryClinicId : clinicIds[0] || null

  const user = { id: userId, name, email, phone, role, clinicIds, primaryClinicId }
  cache.set(userId, { at: Date.now(), user })
  return user
}

/** Forget a cached user (used right after an admin switches an account on or off). */
export const forgetUser = (userId) => cache.delete(userId)
