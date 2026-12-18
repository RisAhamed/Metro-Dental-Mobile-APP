import test from 'node:test'
import assert from 'node:assert/strict'
import { inventoryDefaults } from '../server/inventory-defaults.js'

test('inventory creation preserves supplied defaults and accepts zero', () => {
  assert.deepEqual(inventoryDefaults({}), { reorder: 10, price: 0 })
  assert.deepEqual(inventoryDefaults({ reorderLevel: '0', unitPrice: '12.35' }), { reorder: 0, price: 12.35 })
})

test('inventory creation rejects invalid stock thresholds and prices', () => {
  for (const body of [{ reorderLevel: -1 }, { reorderLevel: 1.5 }, { unitPrice: -1 }, { unitPrice: 1.001 }, { unitPrice: Infinity }])
    assert.throws(() => inventoryDefaults(body))
})
