import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPatientTimeline } from '../server/patient-timeline.js'

test('timeline includes visit details, completed procedures and payments in date order', () => {
  const rows = buildPatientTimeline({
    visits: [{ visit_id: 'v', clinic_id: 'clinic_a', visit_date: '2026-12-01', vital_signs: { pulseRate: 0 },
      diagnosis: 'Recorded diagnosis', treatment_cost: 100, amount_paid: 25 }],
    plans: [{ plan_id: 'p', created_at: '2026-12-02', procedures: [
      { procedureName: 'Procedure', status: 'COMPLETED', completedAt: '2026-12-03', toothNumbers: [11] },
      { procedureName: 'Pending', status: 'PENDING' },
    ] }],
    payments: [{ payment_id: 'pay', date: '2026-12-04', amount: 25, mode: 'CASH' }],
  })
  assert.equal(rows[0].kind, 'Payment')
  assert.equal(rows.find((r) => r.kind === 'Procedure').details.teeth, '11')
  assert.equal(rows.find((r) => r.kind === 'Visit billing').details.paid, 25)
  assert.ok(rows.some((r) => r.kind === 'Vital signs'))
  assert.ok(rows.some((r) => r.kind === 'Visit notes'))
  assert.equal(rows.filter((r) => r.kind === 'Procedure').length, 1)
})

test('timeline skips records with unusable dates', () => {
  assert.deepEqual(buildPatientTimeline({ payments: [{ payment_id: 'p', date: 'invalid' }] }), [])
})
