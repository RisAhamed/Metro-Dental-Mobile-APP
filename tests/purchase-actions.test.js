import test from 'node:test'
import assert from 'node:assert/strict'
import { purchaseActionLines } from '../shared/purchase-actions.js'

test('purchase actions limit deliveries and returns to remaining quantities', () => {
  const order = { status: 'PARTIALLY_DELIVERED', line_items: [
    { itemId: 'a', quantityOrdered: 5, quantityDelivered: 3 },
    { itemId: 'b', quantityOrdered: 2, quantityDelivered: 2 },
  ], returns: [{ itemId: 'a', quantity: 2 }, { itemId: 'b', quantity: 2 }] }
  assert.deepEqual(purchaseActionLines(order, 'receive').map(({ itemId, available }) => [itemId, available]), [['a', 2]])
  assert.deepEqual(purchaseActionLines(order, 'return').map(({ itemId, available }) => [itemId, available]), [['a', 1]])
  assert.deepEqual(purchaseActionLines({ ...order, status: 'CANCELLED' }, 'receive'), [])
})
