import test from 'node:test'
import assert from 'node:assert/strict'
import { protectedPlanIndices, requiredPlanPrefix } from '../shared/plan-edit.js'

test('protects progressed, paid and invoiced procedure positions', () => {
  const lines = [{ status: 'PENDING' }, { status: 'IN_PROGRESS' }, { amountPaid: 10 }, { status: 'COMPLETED' }, {}]
  assert.deepEqual([...protectedPlanIndices(lines, [{ indices: [0] }])].sort(), [0, 1, 2, 3])
})

test('unknown or invalid legacy invoice positions protect every procedure', () => {
  for (const indices of [null, [4], [-1], ['0']]) {
    assert.deepEqual([...protectedPlanIndices([{}, {}], [{ indices }])], [0, 1])
  }
})

test('unbilled pending lines remain editable', () => {
  assert.equal(protectedPlanIndices([{ status: 'PENDING' }, {}]).size, 0)
})

test('only positions through the last protected procedure must be retained', () => {
  assert.equal(requiredPlanPrefix(new Set()), 0)
  assert.equal(requiredPlanPrefix(new Set([0, 3])), 4)
  assert.equal(requiredPlanPrefix(new Set([2])), 3)
})
