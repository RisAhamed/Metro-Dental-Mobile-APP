import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { rxList, drugsList, templatesList } from '../server/clinical.js'

test('prescription detail is addressed by both patient and prescription ID', async (t) => {
  let call
  t.mock.method(db, 'query', async (sql, args) => { call = { sql, args }; return { rows: [{ prescription_id: 'rx-1', medicines: [] }] } })
  const result = await rxList('p-1', {}, 'rx-1')
  assert.match(call.sql, /r.patient_id = \$1 AND r.prescription_id=\$2/)
  assert.deepEqual(call.args, ['p-1', 'rx-1'])
  assert.equal(result.prescriptions[0].prescription_id, 'rx-1')
})

test('prescriptions, drugs and templates page with stable ordering', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, args) => {
    calls.push({ sql, args })
    return { rows: Array.from({ length: 51 }, (_, i) => ({ id: i, medicines: [] })) }
  })
  const user = { role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a'], primaryClinicId: 'clinic_a' }
  const results = await Promise.all([
    rxList('p-1', { page: 2 }),
    drugsList({ user, query: { clinicId: 'clinic_a', page: 2 } }),
    templatesList({ user, query: { clinicId: 'clinic_a', page: 2 } }),
  ])
  for (const result of results) assert.equal(result.hasMore, true)
  assert.equal(results[0].prescriptions.length, 50)
  assert.equal(results[1].drugs.length, 50)
  assert.equal(results[2].templates.length, 50)
  for (const call of calls) assert.match(call.sql, /LIMIT 51 OFFSET 50/)
})
