// Database-only shop smoke test. All writes are rolled back.
import pg from 'pg'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Fill in .env first.')
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  await client.query('BEGIN')
  await client.query(`INSERT INTO shop_customers (id, name, email) VALUES ('phase1-smoke-user', 'Phase 1 Smoke', 'phase1-smoke@example.invalid')`)
  const product = await client.query(`INSERT INTO products (name, price, stock, category) VALUES ('Phase 1 Smoke Product', 1.00, 1, 'Smoke') RETURNING id`)
  const order = await client.query(
    `INSERT INTO orders (user_id, status, payment_status, total_amount, shipping_name, shipping_phone, shipping_address, shipping_city, shipping_state, shipping_pincode)
     VALUES ('phase1-smoke-user', 'PENDING', 'UNPAID', 1.00, 'Phase 1 Smoke', '0000000000', 'Test', 'Test', 'Test', '000000') RETURNING id`,
  )
  await client.query(`INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity) VALUES ($1, $2, 'Phase 1 Smoke Product', 1.00, 1)`, [order.rows[0].id, product.rows[0].id])
  await client.query(`INSERT INTO order_events (order_id, status, note) VALUES ($1, 'PENDING', 'Phase 1 smoke')`, [order.rows[0].id])
  const check = await client.query(
    `SELECT o.id, c.id AS customer_id, count(oi.id)::int AS item_count, count(oe.id)::int AS event_count
     FROM orders o
     JOIN shop_customers c ON c.id = o.user_id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     LEFT JOIN order_events oe ON oe.order_id = o.id
     WHERE o.id = $1 GROUP BY o.id, c.id`,
    [order.rows[0].id],
  )
  if (!check.rowCount || check.rows[0].item_count !== 1 || check.rows[0].event_count !== 1) {
    throw new Error('Shop relationship smoke test returned unexpected results')
  }
  await client.query('ROLLBACK')
  console.log('Shop database smoke test passed; transaction rolled back with no test rows retained.')
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error('Shop database smoke test failed:', error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
