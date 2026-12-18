import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { templatesList } from '../server/clinical.js'

test('template search is scoped to an assigned clinic and sent as a parameter', async (t) => {
  let captured
  t.mock.method(db, 'query', async (sql, params) => {
    captured = { sql, params }
    return { rows: [{ template_id: 'fixture' }] }
  })
  const user = { role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a'] }
  const result = await templatesList({ user, query: { clinicId: 'clinic_a', search: 'test%_' } })
  assert.equal(result.templates[0].template_id, 'fixture')
  assert.match(captured.sql, /clinic_id = \$1/)
  assert.match(captured.sql, /name ILIKE \$2 OR description ILIKE \$2/)
  assert.deepEqual(captured.params, ['clinic_a', '%test' + String.fromCharCode(92) + '%' + String.fromCharCode(92) + '_%'])
  await assert.rejects(templatesList({ user, query: { clinicId: 'clinic_b', search: 'test' } }), { status: 403 })
})
