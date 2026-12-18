import test from 'node:test'
import assert from 'node:assert/strict'
import { purchaseTotal } from '../server/purchase-total.js'

test('purchase total defaults to lines and accepts an explicit invoice amount', () => {
  assert.equal(purchaseTotal(120.5, ''), 120.5)
  assert.equal(purchaseTotal(120.5, '115.25'), 115.25)
  assert.equal(purchaseTotal(120.5, '0'), 0)
})

test('purchase total rejects invalid currency', () => {
  for (const value of [-1, 'abc', 1.001, 10000000000]) assert.throws(() => purchaseTotal(10, value))
})
