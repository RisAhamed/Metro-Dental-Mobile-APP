import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { listItems } from '../server/lists.js'

test('procedure search filters at the database within the requested clinic', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => {
    calls.push({ sql, params })
    return { rows: [{ id: 'proc-1', name: 'Root canal', default_cost: 1200, clinic_id: 'clinic_a', is_active: true }] }
  })
  const result = await listItems('procedures', { user: { role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] },
    query: { clinicId: 'clinic_a', search: 'root_%' } })
  assert.equal(result.items[0].defaultCost, 1200)
  assert.match(calls[0].sql, /name ILIKE \$2/)
  assert.deepEqual(calls[0].params, ['clinic_a', '%root\\_\\%%'])
  await assert.rejects(listItems('procedures', { user: { role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] },
    query: { clinicId: 'clinic_b', search: 'root' } }), { status: 403 })
})
