import test from 'node:test'
import assert from 'node:assert/strict'
import { staffAssignment, assertStaffEditTarget } from '../server/staff-assignment.js'
import { dispatch } from '../server/app.js'

const owner = { id: 'owner', role: 'SUPER_ADMIN' }
const form = { name: ' Test Doctor ', phone: '', role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a', 'clinic_b'], primaryClinicId: 'clinic_b' }

test('staff assignments preserve the selected primary clinic and deduplicate memberships', () => {
  const result = staffAssignment(owner, { ...form, clinicIds: [...form.clinicIds, 'clinic_a'] })
  assert.equal(result.name, 'Test Doctor')
  assert.deepEqual(result.clinicIds, ['clinic_a', 'clinic_b'])
  assert.equal(result.primaryClinicId, 'clinic_b')
  assert.equal(result.labId, null)
})

test('staff assignments reject invalid roles, clinics and primary clinic', () => {
  for (const patch of [{ role: 'SHOP_ADMIN' }, { clinicIds: [] },
    { clinicIds: ['unknown'] }, { clinicIds: ['clinic_a'], primaryClinicId: 'clinic_b' }]) {
    assert.throws(() => staffAssignment(owner, { ...form, ...patch }), { status: 400 })
  }
  assert.throws(() => staffAssignment({ role: 'CLINIC_ADMIN' }, form), { status: 403 })
})

test('lab assignments require a lab and clear clinic membership', () => {
  assert.throws(() => staffAssignment(owner, { ...form, role: 'LAB_TECHNICIAN' }), { status: 400 })
  const result = staffAssignment(owner, { ...form, role: 'LAB_TECHNICIAN', labId: 'LAB-1' })
  assert.deepEqual(result.clinicIds, [])
  assert.equal(result.primaryClinicId, null)
  assert.equal(result.labId, 'LAB-1')
})

test('clinic admins cannot edit staff roles through the API', async () => {
  const result = await dispatch({ method: 'PUT', path: '/api/clinic/staff/test', body: form,
    getUser: async () => ({ role: 'CLINIC_ADMIN' }) })
  assert.equal(result.status, 403)
})

test('vendor assignments require an explicit vendor when editing', () => {
  assert.throws(() => staffAssignment(owner, { ...form, role: 'VENDOR' }), { status: 400 })
  const result = staffAssignment(owner, { ...form, role: 'VENDOR', vendorId: ' VND-0001 ' })
  assert.equal(result.vendorId, 'VND-0001')
  assert.equal(result.labId, null)
  assert.throws(() => staffAssignment({ role: 'CLINIC_ADMIN' }, { ...form, role: 'VENDOR', vendorId: 'VND-0001' }), { status: 403 })
})

test('super admins may assign another super admin but cannot demote themselves', () => {
  const result = staffAssignment(owner, { ...form, role: 'SUPER_ADMIN' })
  assert.equal(result.role, 'SUPER_ADMIN')
  assert.doesNotThrow(() => assertStaffEditTarget(owner, { uid: 'other', role: 'SUPER_ADMIN' }, form))
  assert.throws(() => assertStaffEditTarget(owner, { uid: 'owner', role: 'SUPER_ADMIN' }, form), { status: 403 })
  assert.doesNotThrow(() => assertStaffEditTarget(owner, { uid: 'owner', role: 'SUPER_ADMIN' }, result))
  assert.throws(() => assertStaffEditTarget({ role: 'CLINIC_ADMIN' }, { uid: 'other', role: 'SUPER_ADMIN' }, result), { status: 403 })
})
