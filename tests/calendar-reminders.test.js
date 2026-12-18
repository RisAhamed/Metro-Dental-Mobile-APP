import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { istDate, remindersList } from '../server/clinic.js'

test('sidebar reminders use clinic and doctor filters independently of the visible date', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => {
    calls.push({ sql, params })
    return { rows: [{ reminder_id: 'REM-1', total_count: 12 }] }
  })
  const result = await remindersList({ role: 'GENERAL_DOCTOR' }, {
    scope: 'sidebar', clinicId: 'clinic_b', doctorId: 'doctor-1', page: '2', date: '2026-12-18',
  })
  assert.equal(result.total, 12)
  assert.deepEqual(calls[0].params, [['clinic_b'], 'doctor-1', 10, 10])
  assert.match(calls[0].sql, /ORDER BY start_date DESC/)
  await assert.rejects(remindersList({}, { scope: 'sidebar', clinicId: 'unknown' }), { status: 400 })
})

test('server clinic dates use India time at midnight', () => {
  assert.equal(istDate(new Date('2026-12-18T18:30:00Z')), '2026-12-19')
})
