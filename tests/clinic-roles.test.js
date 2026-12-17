import test from 'node:test'
import assert from 'node:assert/strict'
import { dispatch } from '../server/app.js'
import { assertClinic, assertRecordClinic } from '../server/clinic.js'

const receptionist = { id: 'fixture', role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }
const admin = { id: 'owner', role: 'SUPER_ADMIN', clinicIds: [] }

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
