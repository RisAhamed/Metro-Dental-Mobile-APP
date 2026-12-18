import test from 'node:test'
import assert from 'node:assert/strict'
import { baselineVitals, validateReferringPatient } from '../server/patient-profile.js'

test('baseline vital signs preserve numeric values and omit empty fields', () => {
  assert.deepEqual(baselineVitals({ heightCm: '165.5', weightKg: '', bloodPressure: ' 120/80 ', spo2: '98' }),
    { heightCm: 165.5, spo2: 98, bloodPressure: '120/80' })
  assert.equal(baselineVitals({}), null)
  assert.throws(() => baselineVitals({ spo2: 101 }))
  assert.throws(() => baselineVitals({ pulseRate: 'invalid' }))
})

test('referring patient must exist and cannot be the same patient', async () => {
  const db = { query: async (_, [id]) => ({ rows: id === 'P-2' ? [{ patient_id: id }] : [] }) }
  await validateReferringPatient(db, 'P-1', 'P-2')
  await assert.rejects(validateReferringPatient(db, 'P-1', 'P-1'))
  await assert.rejects(validateReferringPatient(db, 'P-1', 'P-3'))
})
