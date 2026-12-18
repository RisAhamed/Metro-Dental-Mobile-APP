import test from 'node:test'
import assert from 'node:assert/strict'
import { chart, visitCost, visitPaymentStatus, visitPayment } from '../server/clinical.js'

test('visit billing validates currency and derives status', async () => {
  assert.equal(visitCost('1250.50'), 1250.5)
  for (const value of [-1, 'invalid', 1.001, Infinity]) assert.throws(() => visitCost(value))
  assert.equal(visitPaymentStatus(100, 0), 'UNPAID')
  assert.equal(visitPaymentStatus(100, 40), 'PARTIALLY_PAID')
  assert.equal(visitPaymentStatus(100, 100), 'PAID')
  await assert.rejects(visitPayment({}, 'unused', { amount: 0, mode: 'CASH' }))
  await assert.rejects(visitPayment({}, 'unused', { amount: 1, mode: 'UNKNOWN' }))
})

test('visit chart preserves multiple teeth and notes', () => {
  assert.deepEqual(chart([{ region: 'LOWER_JAW', toothNumber: '31, 32, 33, 34', procedureDone: 'Review', notes: 'Follow up' }]), [
    { region: 'LOWER_JAW', toothNumber: '31, 32, 33, 34', procedureDone: 'Review', notes: 'Follow up' },
  ])
  assert.deepEqual(chart([{ toothNumber: '', procedureDone: '' }]), [])
})
