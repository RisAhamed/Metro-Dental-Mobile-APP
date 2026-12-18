import test from 'node:test'
import assert from 'node:assert/strict'
import { profileVisitPatch } from '../server/clinical.js'

test('profile visit edits only the requested clinical fields', () => {
  assert.deepEqual(profileVisitPatch({ diagnosis: '  Review  ', injectionGiven: false }), { diagnosis: 'Review', injection_given: false })
  const patch = profileVisitPatch({ vitalSigns: { bloodPressure: '120/80', pulseRate: '72', spo2: 98 } })
  assert.deepEqual(JSON.parse(patch.vital_signs), { age: null, weight: null, bloodPressure: '120/80', bloodSugar: null, pulseRate: 72, spo2: 98 })
  assert.deepEqual(Object.keys(patch), ['vital_signs'])
})

test('profile visit edits reject financial, status and invalid vital fields', () => {
  for (const body of [{}, { status: 'DRAFT' }, { treatmentCost: 1 }, { vitalSigns: { spo2: 101 } },
    { vitalSigns: { pulseRate: 'invalid' } }, { injectionGiven: 'yes' }, { diagnosis: 'x'.repeat(1001) }]) {
    assert.throws(() => profileVisitPatch(body))
  }
})
