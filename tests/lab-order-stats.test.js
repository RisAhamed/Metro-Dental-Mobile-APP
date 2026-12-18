import test from 'node:test'
import assert from 'node:assert/strict'
import { labOrderStats } from '../server/lab-order-stats.js'

test('lab summaries group costs in paise and average completed stage elapsed time', () => {
  const stats = labOrderStats([
    { status: 'IN_PROGRESS', total: 10.10, lab_name: 'Lab A', work_type: 'Crown', created_at: '2026-01-01T00:00:00Z', stages: [
      { status: 'COMPLETED', completedAt: '2026-01-01T02:00:00Z' }, { status: 'PENDING' },
    ] },
    { status: 'COMPLETED', total: 20.20, lab_name: 'Lab A', work_type: 'Crown', created_at: '2026-01-01T00:00:00Z', stages: [
      { status: 'COMPLETED', completedAt: '2026-01-01T04:00:00Z' },
    ] },
  ])
  assert.equal(stats.total, 30.3)
  assert.deepEqual(stats.byLab, [{ name: 'Lab A', count: 2, total: 30.3 }])
  assert.deepEqual(stats.byWorkType, [{ name: 'Crown', count: 2, total: 30.3 }])
  assert.equal(stats.avgStageCompletionHours, 3)
  assert.deepEqual(stats.byStatus, { IN_PROGRESS: 1, COMPLETED: 1 })
})

test('empty and invalid stage dates have no average', () => {
  assert.equal(labOrderStats([]).avgStageCompletionHours, null)
  assert.equal(labOrderStats([{ status: 'PENDING', total: 0, created_at: 'invalid', stages: [{ status: 'COMPLETED', completedAt: 'invalid' }] }]).avgStageCompletionHours, null)
})


test('filtered lab financial totals sum outstanding per order in paise', () => {
  const stats = labOrderStats([
    { status: 'PENDING', total: 10.10, paid: 3.05 },
    { status: 'COMPLETED', total: 20.20, paid: 20.20 },
    { status: 'PENDING', total: 1, paid: 2 },
  ])
  assert.equal(stats.total, 31.30)
  assert.equal(stats.paid, 25.25)
  assert.equal(stats.outstanding, 7.05)
})
