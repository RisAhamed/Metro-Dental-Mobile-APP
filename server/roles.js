/**
 * One place that defines WHO can do WHAT in the combined app.
 *
 *   CUSTOMER        - normal user: website + shop + own orders
 *   SHOP_ADMIN      - manages products and paid orders (the old "admin")
 *   SUPER_ADMIN     - the owner: can do everything and creates Clinic Admins
 *   CLINIC_ADMIN    - creates clinic staff accounts, reviews leave, sees attendance
 *   GENERAL_DOCTOR / ASSISTANT_DOCTOR / RECEPTIONIST - clinic staff
 *   LAB_TECHNICIAN / VENDOR - exist in the desktop clinic system, no mobile screens yet
 *
 * Roles live in the Clerk user's PUBLIC metadata ({"role": "..."}). Users can never edit
 * public metadata themselves - only the server (Clerk secret key) or the Clerk dashboard can.
 */
export const CLINICS = [
  { clinicId: 'clinic_a', name: 'Kodambakkam' },
  { clinicId: 'clinic_b', name: 'Mylapore' },
]

export const STAFF_ROLES = ['CLINIC_ADMIN', 'GENERAL_DOCTOR', 'ASSISTANT_DOCTOR', 'RECEPTIONIST']
export const OTHER_CLINIC_ROLES = ['LAB_TECHNICIAN', 'VENDOR']
export const CLINIC_ROLES = ['SUPER_ADMIN', ...STAFF_ROLES]
export const HR_ROLES = STAFF_ROLES // roles that clock in / out and apply for leave
export const CREATABLE_BY_CLINIC_ADMIN = ['GENERAL_DOCTOR', 'ASSISTANT_DOCTOR', 'RECEPTIONIST']

/** Doctors and admins: can write clinical records (notes, visits, prescriptions). Receptionists can only read. */
export const CLINICAL_ROLES = ['SUPER_ADMIN', 'CLINIC_ADMIN', 'GENERAL_DOCTOR', 'ASSISTANT_DOCTOR']

const ACCESS = {
  clinical: CLINICAL_ROLES,
  customer: ['CUSTOMER'],
  shop_admin: ['SHOP_ADMIN', 'SUPER_ADMIN'],
  clinic_staff: CLINIC_ROLES,
  clinic_admin: ['CLINIC_ADMIN', 'SUPER_ADMIN'],
  super_admin: ['SUPER_ADMIN'],
  lab_tech: ['LAB_TECHNICIAN'],
}

/** access = 'public' | 'user' (any logged-in, active account) | one of the keys above */
export function allowed(user, access) {
  if (access === 'public') return true
  if (!user) return false
  if (access === 'user') return true
  return (ACCESS[access] || []).includes(user.role)
}
