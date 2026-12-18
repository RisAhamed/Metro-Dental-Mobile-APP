import test from 'node:test'
import assert from 'node:assert/strict'
import { seedRows, seedGroups, seedClinicDefaults } from '../server/clinic-seed.js'

test('defaults have stable IDs and clinic-specific identifiers', () => {
  for (const key of Object.values(seedGroups).flat().filter((k) => k !== 'labs')) {
    const rows = seedRows(key, 'clinic_a', 'owner')
    assert.ok(rows.length > 0, key)
    assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, key)
    assert.deepEqual(rows, seedRows(key, 'clinic_a', 'owner'))
  }
  for (const key of ['patientGroups', 'appointmentCategories']) {
    assert.notEqual(seedRows(key, 'clinic_a', 'owner')[0].id, seedRows(key, 'clinic_b', 'owner')[0].id)
  }
  assert.equal(seedRows('procedures', 'clinic_a', 'owner')[0].clinic_id, null)
})

test('default setup rejects unauthorized roles and invalid input before connecting', async () => {
  await assert.rejects(seedClinicDefaults({ role: 'CLINIC_ADMIN' }, {}), /super admin/)
  await assert.rejects(seedClinicDefaults({ role: 'SUPER_ADMIN' }, { clinicId: 'unknown', groups: ['settings'] }), /valid clinic/)
  await assert.rejects(seedClinicDefaults({ role: 'SUPER_ADMIN' }, { clinicId: 'clinic_a', groups: ['unknown'] }), /catalog/)
})
