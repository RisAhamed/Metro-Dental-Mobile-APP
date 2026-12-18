import test from 'node:test'
import assert from 'node:assert/strict'
import { validateVisitPayment } from '../server/clinical.js'

test('initial visit payment is optional and normalizes amount and notes', () => {
  assert.equal(validateVisitPayment({ amount: '', mode: 'CASH' }, { optional: true }), null)
  assert.equal(validateVisitPayment({ amount: 0 }, { optional: true }), null)
  assert.deepEqual(validateVisitPayment({ amount: '125.50', mode: 'GPAY', notes: ' deposit ' }),
    { amount: 125.5, mode: 'GPAY', notes: 'deposit' })
})

test('visit payments reject invalid amounts and modes', () => {
  for (const body of [{ amount: -1, mode: 'CASH' }, { amount: 1.001, mode: 'CASH' },
    { amount: 1, mode: 'INVALID' }, { amount: 'bad', mode: 'CASH' }]) {
    assert.throws(() => validateVisitPayment(body), { status: 400 })
  }
})
