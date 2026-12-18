import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { patientSection, patientTimeline } from '../server/operations.js'

test('plan pages trim the extra row and load invoice links for the visible plans', async () => {
  const original = db.query
  const calls = []
  db.query = async (sql, args) => {
    calls.push({ sql, args })
    if (sql.includes('FROM treatment_plans t')) return { rows: Array.from({ length: 51 }, (_, i) => ({ plan_id: 'p' + i, procedures: [] })) }
    if (sql.includes('FROM invoices WHERE plan_id')) return { rows: [] }
    throw new Error('Unexpected query')
  }
  try {
    const result = await patientSection('patient', 'treatment-plans', null, '2')
    assert.equal(result.records.length, 50)
    assert.equal(result.hasMore, true)
    assert.deepEqual(calls[0].args, ['patient', 51, 50])
    assert.equal(calls[1].args[0].length, 50)
  } finally { db.query = original }
})

test('timeline filtering pages the matching source and expands only requested events', async () => {
  const original = db.query
  const calls = []
  db.query = async (sql, args) => {
    calls.push({ sql, args })
    if (sql.includes(') events ORDER BY')) return { rows: [{ source: 'visits', id: 'v1' }] }
    if (sql.includes('FROM visits WHERE')) return { rows: [{ visit_id: 'v1', visit_date: '2026-12-01', vital_signs: { pulseRate: 80 }, diagnosis: 'Example' }] }
    throw new Error('Unexpected query')
  }
  try {
    const result = await patientTimeline('patient', '1', 'Vital signs')
    assert.deepEqual(result.records.map((r) => r.kind), ['Vital signs'])
    assert.match(calls[0].sql, /FROM visits WHERE/)
    assert.doesNotMatch(calls[0].sql, /FROM appointments/)
    assert.deepEqual(calls[1].args, ['patient', ['v1']])
    await assert.rejects(patientTimeline('patient', '1', 'invalid'), /Invalid timeline filter/)
  } finally { db.query = original }
})

test('timeline returns completed procedures in completion-date order without rehydrating plans', async () => {
  const original = db.query
  db.query = async (sql) => {
    if (sql.includes(') events ORDER BY')) return { rows: [{ source: 'payments', id: 'pay', event_date: '2026-12-05' }] }
    if (sql.includes('FROM treatment_plans WHERE')) return { rows: [{ plan_id: 'p', created_at: '2026-01-01', procedures: [
      { procedureName: 'Crown', status: 'COMPLETED', completedAt: '2026-12-10' },
    ] }] }
    if (sql.includes('FROM patient_payments WHERE')) return { rows: [{ payment_id: 'pay', date: '2026-12-05' }] }
    throw new Error('Unexpected query')
  }
  try {
    const result = await patientTimeline('patient', '1')
    assert.deepEqual(result.records.map((r) => r.kind), ['Procedure', 'Payment', 'Treatment plan'])
    assert.equal(result.hasMore, false)
  } finally { db.query = original }
})
