import test from 'node:test'
import assert from 'node:assert/strict'
import { lookupCreate, lookupsList } from '../server/clinical.js'

test('clinical lookup creation validates category and clinic before writing', async () => {
  const user = { role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a'], primaryClinicId: 'clinic_a' }
  await assert.rejects(lookupCreate(user, { category: 'unknown', name: 'Example' }), { status: 400 })
  await assert.rejects(lookupCreate(user, { category: 'diagnosis', name: 'Example', clinicId: 'clinic_b' }), { status: 403 })
  await assert.rejects(lookupsList({ query: { category: 'unknown' } }), { status: 400 })
})
