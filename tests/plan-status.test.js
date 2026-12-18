import test from 'node:test'
import assert from 'node:assert/strict'
import { planStatusFor } from '../server/plan-status.js'

test('an empty plan cannot be explicitly completed', () => {
  assert.throws(() => planStatusFor([], 'COMPLETED'), { status: 400 })
})

test('a plan cannot be completed while procedures remain pending', () => {
  assert.throws(() => planStatusFor([{ status: 'PENDING' }], 'COMPLETED'), { status: 400 })
  assert.equal(planStatusFor([{ status: 'COMPLETED' }], 'COMPLETED'), 'COMPLETED')
})

test('procedure progress updates the plan status', () => {
  assert.equal(planStatusFor([{ status: 'IN_PROGRESS' }, { status: 'PENDING' }], undefined, 'DRAFT', false), 'ACTIVE')
  assert.equal(planStatusFor([{ status: 'COMPLETED' }], undefined, 'ACTIVE', false), 'COMPLETED')
  assert.equal(planStatusFor([{ status: 'IN_PROGRESS' }], undefined, 'PAUSED', false), 'PAUSED')
  assert.throws(() => planStatusFor([], 'INVALID'), { status: 400 })
})
