import test from 'node:test'
import assert from 'node:assert/strict'
import { purchasePaymentDate, purchaseOrderPaymentDetails } from '../server/purchase-payment-date.js'

test('purchase payment dates preserve the clinic calendar day', () => {
  assert.equal(purchasePaymentDate('2024-02-29'), '2024-02-29T12:00:00+05:30')
  assert.equal(purchasePaymentDate(null), null)
  for (const value of ['2025-02-29', '2026-13-01', '2026-12-18T00:00:00Z', 'invalid']) {
    assert.throws(() => purchasePaymentDate(value), { status: 400 })
  }
})

test('order payments retain reference, notes and the selected clinic day', () => {
  assert.deepEqual(purchaseOrderPaymentDetails({ paymentDate: '2026-12-18', reference: ' UTR-1 ', notes: ' Part payment ' }),
    { date: '2026-12-18T12:00:00+05:30', reference: 'UTR-1', notes: 'Part payment' })
  assert.deepEqual(purchaseOrderPaymentDetails({}, new Date('2026-12-18T00:00:00Z')),
    { date: '2026-12-18T00:00:00.000Z', reference: null, notes: null })
  assert.throws(() => purchaseOrderPaymentDetails({ reference: 'x'.repeat(201) }), { status: 400 })
  assert.throws(() => purchaseOrderPaymentDetails({ paymentDate: '2026-02-30' }), { status: 400 })
})
