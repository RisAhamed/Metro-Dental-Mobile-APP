import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { notesList } from '../server/clinical.js'

test('clinical notes and visit notes have independent stable pages', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => {
    calls.push({ sql, params })
    return { rows: Array.from({ length: 51 }, (_, i) => ({ id: i })) }
  })
  const result = await notesList('patient-1', { notePage: '2', visitPage: '3' })
  assert.equal(result.notes.length, 50)
  assert.equal(result.visits.length, 50)
  assert.equal(result.notesHasMore, true)
  assert.equal(result.visitsHasMore, true)
  assert.match(calls[0].sql, /ORDER BY date DESC, note_id DESC LIMIT 51 OFFSET 50/)
  assert.match(calls[1].sql, /ORDER BY visit_date DESC, visit_id DESC LIMIT 51 OFFSET 100/)
  assert.deepEqual(calls.map((call) => call.params), [['patient-1'], ['patient-1']])
  await assert.rejects(notesList('patient-1', { notePage: 0 }), { status: 400 })
})
