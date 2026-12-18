import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { filesList } from '../server/files.js'
import { visitOptions } from '../server/clinical.js'

test('file history pages managed and legacy files independently and excludes mirrored files', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, args) => {
    calls.push({ sql, args })
    if (sql.includes('DISTINCT unnest')) return { rows: [{ tag: 'X-ray' }] }
    if (sql.includes('CROSS JOIN LATERAL')) return { rows: Array.from({ length: 51 }, (_, i) => ({ visit_id: 'v-' + i, file: { fileId: 'key-' + i } })) }
    return { rows: Array.from({ length: 51 }, (_, i) => ({ file_id: 'f-' + i })) }
  })
  const result = await filesList('p-1', { page: 2, legacyPage: 3 })
  assert.equal(result.files.length, 50)
  assert.equal(result.legacyFiles.length, 50)
  assert.equal(result.hasMore, true)
  assert.equal(result.legacyHasMore, true)
  assert.equal(result.legacyFiles[0].visit.visit_id, 'v-0')
  assert.match(calls[0].sql, /LIMIT 51 OFFSET 50/)
  assert.match(calls[2].sql, /NOT EXISTS/)
  assert.match(calls[2].sql, /LIMIT 51 OFFSET 100/)
  const filtered = await filesList('p-1', { page: 1, legacyPage: 1, tag: 'X-ray' })
  assert.deepEqual(filtered.legacyFiles, [])
  assert.match(calls[3].sql, /\$2 = ANY\(tags\)/)
  assert.deepEqual(calls[3].args, ['p-1', 'X-ray'])
})

test('session options enforce clinic access before querying', async (t) => {
  let call
  t.mock.method(db, 'query', async (sql, args) => { call = { sql, args }; return { rows: [] } })
  const user = { role: 'RECEPTIONIST', clinicIds: ['clinic_a'] }
  await assert.rejects(visitOptions(user, 'p-1', { clinicId: 'clinic_b' }), { status: 403 })
  assert.equal(call, undefined)
  await visitOptions(user, 'p-1', { clinicId: 'clinic_a', page: 2 })
  assert.deepEqual(call.args, ['p-1', 'clinic_a'])
  assert.match(call.sql, /LIMIT 51 OFFSET 50/)
})

test('session attachments are filtered before paging and linked keys cover every page', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, args) => {
    calls.push({ sql, args })
    if (sql.startsWith('SELECT r2_key')) return { rows: [{ r2_key: 'old-key' }] }
    return { rows: [] }
  })
  const result = await filesList('p-1', { visitId: 'v-1', page: 2 })
  assert.match(calls[0].sql, /visit_id = \$2/)
  assert.match(calls[0].sql, /LIMIT 51 OFFSET 50/)
  assert.deepEqual(calls[0].args, ['p-1', 'v-1'])
  assert.deepEqual(result.linkedKeys, ['old-key'])
  assert.equal(calls.some((call) => call.sql.includes('CROSS JOIN LATERAL')), false)
})
