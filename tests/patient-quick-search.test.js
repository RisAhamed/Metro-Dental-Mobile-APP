import test from 'node:test'
import assert from 'node:assert/strict'
import { patientSearch, patientsList } from '../server/clinic.js'

test('quick search is global by default and supports authorized clinic filters', async () => {
  const calls = []
  const connection = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] } } }
  const user = { role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a'] }
  assert.deepEqual(await patientSearch({ user, query: { search: 'a' } }, connection), { patients: [] })
  assert.equal(calls.length, 0)
  await patientSearch({ user, query: { search: 'test' } }, connection)
  assert.doesNotMatch(calls[0].sql, /appointments/)
  assert.match(calls[0].sql, /LIMIT 8/)
  assert.deepEqual(calls[0].params, ['%test%'])
  await patientSearch({ user, query: { search: 'test', clinicId: 'clinic_a' } }, connection)
  assert.match(calls[1].sql, /appointments/)
  assert.match(calls[1].sql, /visits/)
  assert.deepEqual(calls[1].params, ['%test%', ['clinic_a']])
  await assert.rejects(patientSearch({ user, query: { search: 'test', clinicId: 'clinic_b' } }, connection), { status: 403 })
  assert.equal(calls.length, 2)
})

test('patient directory does not implicitly filter the reference-wide patient list', async () => {
  const calls = []
  const connection = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ n: 0 }] } } }
  await patientsList({ user: { role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }, query: {} }, connection)
  assert.doesNotMatch(calls[0].sql, /registered_clinic_id = ANY/)
  assert.deepEqual(calls[0].params, [])
})


test('patient group selection respects the group clinic and shared patient visits', async () => {
  const calls = []
  const connection = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ n: 0 }] } } }
  const user = { role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }
  await patientsList({ user, query: { group: 'EXTRACTION', groupClinic: 'clinic_a' } }, connection)
  assert.match(calls[0].sql, /EXISTS \(SELECT 1 FROM appointments/)
  assert.match(calls[0].sql, /EXISTS \(SELECT 1 FROM visits/)
  assert.deepEqual(calls[0].params, ['EXTRACTION', ['clinic_a']])
  await assert.rejects(patientsList({ user, query: { group: 'EXTRACTION', groupClinic: 'clinic_b' } }, connection), { status: 403 })
  assert.equal(calls.length, 2)
})
