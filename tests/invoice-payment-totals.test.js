import test from 'node:test'
import assert from 'node:assert/strict'
import { invoicePaymentTotals, invoicePaymentReversal } from '../server/invoice-payment-totals.js'
import { reversePlanPayment } from '../server/operations.js'

test('partial and final invoice payments use paise arithmetic', () => {
  assert.deepEqual(invoicePaymentTotals(100.3, 20.1, 10.2), { paid: 30.3, applied: 10.2, credit: 0, status: 'PARTIALLY_PAID' })
  assert.deepEqual(invoicePaymentTotals(100.3, 20.1, 80.2), { paid: 100.3, applied: 80.2, credit: 0, status: 'PAID' })
})

test('excess requires confirmation and remains credit on a paid invoice', () => {
  assert.throws(() => invoicePaymentTotals(100, 80, 30), /Confirm/)
  assert.deepEqual(invoicePaymentTotals(100, 80, 30, true), { paid: 110, applied: 20, credit: 10, status: 'PAID' })
  assert.deepEqual(invoicePaymentTotals(100, 110, 5, true), { paid: 115, applied: 0, credit: 5, status: 'PAID' })
})

test('invalid currency and amounts outside payment precision are rejected', () => {
  for (const amount of [-1, 0, NaN, 1.001, 100000000]) assert.throws(() => invoicePaymentTotals(100, 0, amount, true))
})

test('corrections reverse credit before reopening an invoice balance', () => {
  assert.deepEqual(invoicePaymentReversal(100, 120, 110), { paid: 110, reversed: 10, credit: 10, applied: 0, status: 'PAID' })
  assert.deepEqual(invoicePaymentReversal(100, 120, 70), { paid: 70, reversed: 50, credit: 20, applied: 30, status: 'PARTIALLY_PAID' })
  assert.equal(invoicePaymentReversal(100, 70, 0).status, 'UNPAID')
  assert.throws(() => invoicePaymentReversal(100, 70, 71))
})

test('linked plan corrections unwind allocation without modifying input', () => {
  const lines = [{ total: 50, amountPaid: 50 }, { total: 50, amountPaid: 20 }]
  assert.deepEqual(reversePlanPayment(lines, 30, [0, 1]).map((p) => p.amountPaid), [40, 0])
  assert.deepEqual(lines.map((p) => p.amountPaid), [50, 20])
  assert.throws(() => reversePlanPayment(lines, 80, [0, 1]), /cannot cover/)
})
