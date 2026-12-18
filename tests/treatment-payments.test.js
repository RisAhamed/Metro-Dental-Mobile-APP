import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanPayment } from '../server/operations.js'

test('plan payments allocate exact paise in selected order', () => {
  const lines = [{ total: 10.25, amountPaid: 2 }, { total: 20.50, amountPaid: 0 }]
  const result = applyPlanPayment(lines, 12.75, [1, 0])
  assert.equal(result[0].amountPaid, 2)
  assert.equal(result[1].amountPaid, 12.75)
  applyPlanPayment(result, 10)
  assert.deepEqual(result.map((p) => p.amountPaid), [10.25, 14.5])
})

test('plan payments reject overpayment and invalid targets', () => {
  assert.throws(() => applyPlanPayment([{ total: 10 }], 11), /exceeds/)
  assert.throws(() => applyPlanPayment([{ total: 10 }], 1, [9]), /selection/)
})
