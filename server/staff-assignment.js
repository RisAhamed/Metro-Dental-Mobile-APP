import { CLINICS, CREATABLE_BY_CLINIC_ADMIN } from './roles.js'
import { ApiError, bad } from './util.js'

export function staffAssignment(actor, body) {
  if (actor.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only a Super Admin can edit staff assignments')
  const role = body.role
  if (![...CREATABLE_BY_CLINIC_ADMIN, 'SUPER_ADMIN', 'CLINIC_ADMIN', 'LAB_TECHNICIAN', 'VENDOR'].includes(role)) throw bad('Choose a valid staff role')
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  if (name.length < 2 || name.length > 100) throw bad('Enter a full name')
  if (phone && !/^[+\d][\d\s()-]{6,19}$/.test(phone)) throw bad('Enter a valid phone number')
  const clinicIds = role === 'LAB_TECHNICIAN' ? [] : [...new Set(Array.isArray(body.clinicIds) ? body.clinicIds : [])]
  if (role !== 'LAB_TECHNICIAN' && (!clinicIds.length || clinicIds.some((id) => !CLINICS.some((c) => c.clinicId === id)))) throw bad('Choose valid clinics')
  const primaryClinicId = role === 'LAB_TECHNICIAN' ? null : body.primaryClinicId || clinicIds[0]
  if (primaryClinicId && !clinicIds.includes(primaryClinicId)) throw bad('Primary clinic must be assigned')
  const labId = role === 'LAB_TECHNICIAN' && typeof body.labId === 'string' ? body.labId.trim() : null
  if (role === 'LAB_TECHNICIAN' && !labId) throw bad('Choose an active lab')
  const vendorId = role === 'VENDOR' && typeof body.vendorId === 'string' ? body.vendorId.trim() : null
  if (role === 'VENDOR' && !vendorId) throw bad('Choose an active vendor')
  return { name, phone, role, clinicIds, primaryClinicId, labId, vendorId }
}

export function assertStaffEditTarget(actor, target, form) {
  if (actor.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only a Super Admin can edit staff assignments')
  if (target.uid === actor.id && form.role !== 'SUPER_ADMIN') throw new ApiError(403, 'You cannot demote your own account')
  if (![...CREATABLE_BY_CLINIC_ADMIN, 'SUPER_ADMIN', 'CLINIC_ADMIN', 'LAB_TECHNICIAN', 'VENDOR'].includes(target.role)) {
    throw new ApiError(403, 'This account cannot be edited here')
  }
}
