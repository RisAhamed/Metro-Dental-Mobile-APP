import test from 'node:test'
import assert from 'node:assert/strict'
import { publicPurchase } from '../server/operations.js'

test('staff purchase details omit financial data at every level', () => {
  const result = publicPurchase({
    purchase_id: 'PUR-1', total_amount: 50, amount_paid: 10, balance_due: 40, payment_status: 'PARTIALLY_PAID',
    line_items: [{ itemName: 'Gloves', quantity: 2, unitPrice: 25, totalPrice: 50, unit_price: 25, total_price: 50 }],
  })
  assert.deepEqual(result, { purchase_id: 'PUR-1', line_items: [{ itemName: 'Gloves', quantity: 2 }] })
})
