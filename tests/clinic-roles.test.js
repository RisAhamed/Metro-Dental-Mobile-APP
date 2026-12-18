import test from 'node:test'
import assert from 'node:assert/strict'
import { dispatch } from '../server/app.js'
import { assertClinic, assertRecordClinic, appointmentUpdate, reminderCreate } from '../server/clinic.js'
import { allowed } from '../server/roles.js'
import { adminDashboard } from '../server/operations.js'
import { visitBilling, visitPayment } from '../server/clinical.js'

const receptionist = { id: 'fixture', role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }
const admin = { id: 'owner', role: 'SUPER_ADMIN', clinicIds: [] }

test('one super admin can manage the shop and clinic', () => {
  for (const access of ['shop_admin', 'clinic_staff', 'clinic_admin', 'super_admin']) {
    assert.equal(allowed(admin, access), true, access)
  }
  assert.equal(allowed({ role: 'SHOP_ADMIN' }, 'clinic_staff'), false)
  assert.equal(allowed({ role: 'CLINIC_ADMIN' }, 'shop_admin'), false)
})

test('admin dashboard rejects non-owners and invalid dates before querying', async () => {
  await assert.rejects(adminDashboard(receptionist, { query: {} }), { status: 403 })
  await assert.rejects(adminDashboard(admin, { query: { date: '2026-02-30' } }), { status: 400 })
})

test('calendar mutations require login and assigned clinic', async () => {
  const anonymous = await dispatch({ method: 'POST', path: '/api/clinic/reminders', getUser: async () => null })
  assert.equal(anonymous.status, 401)
  await assert.rejects(appointmentUpdate(receptionist, 'APT-test', { clinicId: 'clinic_b' }), { status: 403 })
  await assert.rejects(reminderCreate(receptionist, { clinicId: 'clinic_a', title: '', isAllDay: true }), { status: 400 })
})

test('receptionists cannot modify prescriptions or access reports', async () => {
  for (const [method, path] of [
    ['PUT', '/api/clinic/prescriptions/RX-test'],
    ['POST', '/api/clinic/patients/P-test/prescriptions'],
    ['GET', '/api/clinic/operations/reports'],
    ['PUT', '/api/clinic/operations/inventory/ITM-test'],
  ]) {
    const result = await dispatch({ method, path, getUser: async () => receptionist })
    assert.equal(result.status, 403, method + ' ' + path)
  }
})

test('receptionists can access visit billing validation without clinical write access', async () => {
  const getUser = async () => receptionist
  assert.equal(allowed(receptionist, 'clinic_staff'), true)
  await assert.rejects(visitPayment(receptionist, 'VIS-test', { amount: 0, mode: 'CASH' }), { status: 400 })
  await assert.rejects(visitBilling(receptionist, 'VIS-test', { treatmentCost: -1 }), { status: 400 })
  const clinical = await dispatch({ method: 'PUT', path: '/api/clinic/visits/VIS-test', body: {}, getUser })
  assert.equal(clinical.status, 403)
  const shop = await dispatch({ method: 'POST', path: '/api/clinic/visits/VIS-test/payments', body: {}, getUser: async () => ({ role: 'SHOP_ADMIN' }) })
  assert.equal(shop.status, 403)
})
test('unauthenticated clinic requests are denied', async () => {
  const result = await dispatch({ method: 'GET', path: '/api/clinic/patients', getUser: async () => null })
  assert.equal(result.status, 401)
})
test('clinic writes respect assignments and record ownership', async () => {
  assert.doesNotThrow(() => assertClinic(receptionist, 'clinic_a'))
  assert.throws(() => assertClinic(receptionist, 'clinic_b'), { status: 403 })
  assert.doesNotThrow(() => assertClinic(admin, 'clinic_b'))
  const connection = { query: async () => ({ rows: [{ clinic_id: 'clinic_b' }] }) }
  await assert.rejects(assertRecordClinic(receptionist, 'prescriptions', 'prescription_id', 'fixture', connection), { status: 403 })
  await assert.rejects(assertRecordClinic(admin, 'prescriptions', 'prescription_id', 'fixture', { query: async () => ({ rows: [] }) }), { status: 404 })
})
