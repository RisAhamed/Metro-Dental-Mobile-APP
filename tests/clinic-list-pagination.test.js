import test from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../server/db.js'
import { listPage, pageRows } from '../server/list-page.js'
import { listOrders } from '../server/purchase-order-service.js'
import { inventory, vendorDetail, notifications } from '../server/operations.js'

const user = { id: 'u1', role: 'CLINIC_ADMIN', clinicIds: ['clinic_a'] }

test('list pages validate input and trim the lookahead row', () => {
  assert.equal(listPage(2).clause, 'LIMIT 101 OFFSET 100')
  for (const value of [0, -1, 1.5, 'invalid', 100001]) assert.throws(() => listPage(value), { status: 400 })
  assert.deepEqual(pageRows([1, 2], listPage(1)), { rows: [1, 2], hasMore: false })
  assert.equal(pageRows(Array(101).fill(1), listPage(1)).rows.length, 100)
})

test('orders and inventory filter before paging within assigned clinics', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => {
    calls.push({ sql, params })
    return { rows: Array.from({ length: 101 }, (_, i) => ({ order_id: 'o' + i, item_id: 'i' + i })) }
  })
  const orders = await listOrders(user, { page: 2, status: 'PENDING', clinicId: 'clinic_a' })
  const items = await inventory(user, { query: { page: 2, search: 'glove', active: 'true' } })
  assert.equal(orders.orders.length, 100)
  assert.equal(items.items.length, 100)
  assert.ok(orders.hasMore && items.hasMore)
  assert.match(calls[0].sql, /status=\$2[\s\S]*LIMIT 101 OFFSET 100/)
  assert.deepEqual(calls[0].params, [['clinic_a'], 'PENDING'])
  assert.match(calls[1].sql, /is_active=true[\s\S]*LIMIT 101 OFFSET 100/)
  await assert.rejects(listOrders(user, { status: 'INVALID' }), { status: 400 })
  await assert.rejects(inventory(user, { query: { clinicId: 'clinic_b', page: 1 } }))
})

test('vendor history and notifications return paged results', async (t) => {
  const calls = []
  t.mock.method(db, 'query', async (sql, params) => {
    calls.push({ sql, params })
    if (/SELECT \* FROM vendors/.test(sql)) return { rows: [{ vendor_id: 'v1' }] }
    if (/COALESCE\(sum/.test(sql)) return { rows: [{ purchased: 0 }] }
    if (/count\(\*\)/.test(sql)) return { rows: [{ unread: 4 }] }
    return { rows: Array.from({ length: 101 }, (_, i) => ({ purchase_id: 'p' + i })) }
  })
  const vendor = await vendorDetail(user, 'v1', { page: 3 })
  const notices = await notifications(user, { query: { page: 2, unread: 'true' } })
  assert.equal(vendor.purchases.length, 100)
  assert.equal(notices.notifications.length, 100)
  assert.ok(vendor.hasMore && notices.hasMore)
  assert.ok(calls.some((c) => /LIMIT 101 OFFSET 200/.test(c.sql)))
  assert.ok(calls.some((c) => /LIMIT 101 OFFSET 100/.test(c.sql) && c.params[0] === 'u1' && c.params[1] === true))
})
