import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { db } from '../server/db.js'
import { listItems, listRemove } from '../server/lists.js'

test('deleting a patient group removes its scoped patient labels transactionally', async (t) => {
  const previous = process.env.DATABASE_URL
  process.env.DATABASE_URL = 'postgresql://test:test@localhost/test'
  t.after(() => { if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous })
  t.mock.method(db, 'query', async () => ({ rows: [{ clinic_id: 'clinic_a' }] }))
  const calls = []
  t.mock.method(pg.Pool.prototype, 'connect', async () => ({
    query: async (sql, params) => {
      calls.push({ sql, params })
      if (sql.includes('FOR UPDATE')) return { rows: [{ name: 'GROUP A', clinic_id: 'clinic_a' }] }
      return { rows: [], rowCount: 1 }
    }, release() {},
  }))
  await listRemove({ role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] }, 'patient-groups', 'g1')
  assert.equal(calls[0].sql, 'BEGIN')
  assert.match(calls[2].sql, /array_remove/)
  assert.deepEqual(calls[2].params, ['GROUP A', ['clinic_a'], false, 'g1'])
  assert.match(calls[3].sql, /DELETE FROM patient_groups/)
  assert.equal(calls[4].sql, 'COMMIT')
})

test('a clinic admin cannot delete another clinic group', async (t) => {
  t.mock.method(db, 'query', async () => ({ rows: [{ clinic_id: 'clinic_b' }] }))
  await assert.rejects(listRemove({ role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] }, 'patient-groups', 'g2'), { status: 403 })
})

test('patient group search applies before pagination and retains clinic scope', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => { calls.push({ sql, params }); return { rows: [] } })
  const result = await listItems('patient-groups', { user: { role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] }, query: { clinicId: 'clinic_a', search: 'implant', page: 2 } })
  assert.deepEqual(result, { items: [], hasMore: false })
  assert.match(calls[0].sql, /name ILIKE \$2[\s\S]*LIMIT 101 OFFSET 100/)
  assert.deepEqual(calls[0].params, ['clinic_a', '%implant%'])
})
