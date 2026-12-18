import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { listItems, listCreate } from '../server/lists.js'

test('settings pages use a stable order and expose the next page', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => {
    calls.push({ sql, params })
    return { rows: Array.from({ length: 101 }, (_, i) => ({ id: `p${i}`, name: `Procedure ${i}`, clinic_id: 'clinic_a', is_active: true })) }
  })
  const user = { role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] }
  const result = await listItems('procedures', { user, query: { clinicId: 'clinic_a', page: '2' } })
  assert.equal(result.items.length, 100)
  assert.equal(result.hasMore, true)
  assert.match(calls[0].sql, /ORDER BY name, id LIMIT 101 OFFSET 100/)
  assert.deepEqual(calls[0].params, ['clinic_a'])
  await assert.rejects(listItems('procedures', { user, query: { page: '-1' } }), { status: 400 })
})

test('surgery type creation requires the super admin', async () => {
  await assert.rejects(listCreate({ role: 'CLINIC_ADMIN' }, 'surgery-types', { name: 'Test' }), { status: 403 })
})
