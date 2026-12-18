import test from 'node:test'
import assert from 'node:assert/strict'
import { purchaseSearchQuery } from '../server/purchase-search.js'

test('purchase filters and sorting apply before the result limit', () => {
  const result = purchaseSearchQuery(['clinic_a'], { vendorId: 'VND-1', payment: 'PAID', from: '2026-01-01',
    to: '2026-01-31', search: "O'Brien", sort: 'highest' }, true)
  assert.deepEqual(result.params, [['clinic_a'], 'VND-1', 'PAID', '2026-01-01', '2026-01-31', "o'brien"])
  assert.match(result.sql, /ORDER BY total_amount DESC,purchase_id LIMIT 500/)
  assert.match(result.sql, /jsonb_array_elements/)
  assert.doesNotMatch(result.sql, /O'Brien/)
})

test('non-financial users cannot filter or sort by financial data', () => {
  const result = purchaseSearchQuery(['clinic_b'], { payment: 'PAID', sort: 'highest', search: '100' })
  assert.doesNotMatch(result.sql, /payment_status=/)
  assert.doesNotMatch(result.sql, /ORDER BY total_amount/)
  assert.doesNotMatch(result.sql, /total_amount::text/)
  assert.deepEqual(result.params, [['clinic_b'], '100'])
})

test('purchase date and status validation rejects invalid filters', () => {
  for (const query of [{ from: '2026-02-30' }, { from: '2026-03-01', to: '2026-02-01' }, { payment: 'bad' }]) {
    assert.throws(() => purchaseSearchQuery(['clinic_a'], query, true), { status: 400 })
  }
})

test('purchase history pages after filtering and rejects invalid page numbers', () => {
  const result = purchaseSearchQuery(['clinic_a'], { search: 'gloves', page: '3' }, true)
  assert.match(result.sql, /ORDER BY purchase_date DESC,purchase_id LIMIT 101 OFFSET 200/)
  assert.deepEqual(result.params, [['clinic_a'], 'gloves'])
  for (const page of ['0', '-1', '1.5', '100001', 'invalid']) {
    assert.throws(() => purchaseSearchQuery(['clinic_a'], { page }), { status: 400 })
  }
})
