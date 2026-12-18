import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeTimelinePage } from '../server/timeline-page.js'

test('procedure completion dates determine their page independently of plan creation', () => {
  const sources = [{ source: 'payments', id: 'pay', event_date: '2026-12-05T12:00:00Z' }]
  const plans = [{ plan_id: 'plan', created_at: '2026-01-01T00:00:00Z', procedures: [
    { procedureName: 'Restoration', status: 'COMPLETED', completedAt: '2026-12-10T12:00:00Z' },
  ] }]
  const first = mergeTimelinePage(sources, plans, { offset: 0, size: 1 })
  assert.equal(first.planEvents[0].kind, 'Procedure')
  assert.equal(first.hasMore, true)
  const second = mergeTimelinePage(sources, plans, { offset: 1, size: 1 })
  assert.equal(second.sources[0].id, 'pay')
  const third = mergeTimelinePage(sources, plans, { offset: 2, size: 1 })
  assert.equal(third.planEvents[0].kind, 'Treatment plan')
  assert.equal(third.hasMore, false)
  assert.deepEqual(mergeTimelinePage([], plans, { offset: 0, size: 1 }, 'Procedure').planEvents.map((p) => p.kind), ['Procedure'])
})
