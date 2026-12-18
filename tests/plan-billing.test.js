import test from 'node:test'
import assert from 'node:assert/strict'
import { invoicePlanIndices, invoicedPlanIndices } from '../shared/plan-billing.js'

const lines = [{}, {}, {}]

test('partial invoices reserve only their original procedure positions', () => {
  assert.deepEqual(invoicePlanIndices(lines, [{ planIndex: 2 }, { planIndex: 0 }]), [2, 0])
  assert.deepEqual([...invoicedPlanIndices(lines, [
    { procedures: [{ planIndex: 2 }] }, { procedures: [{ planIndex: 0 }, { planIndex: 2 }] },
  ])].sort(), [0, 2])
  assert.deepEqual([...invoicedPlanIndices(lines, [])], [])
})

test('legacy or invalid invoice references conservatively reserve the full plan', () => {
  for (const invoice of [null, [], [{}], [{ planIndex: 3 }], [{ planIndex: -1 }], [{ planIndex: '1' }]]) {
    assert.deepEqual(invoicePlanIndices(lines, invoice), [0, 1, 2])
  }
})
