// Apply the unified shop schema to the DATABASE_URL target.
// Use this first on the disposable Neon development branch, then reuse the same SQL on production.
import fs from 'node:fs'
import crypto from 'node:crypto'
import pg from 'pg'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Fill in .env first.')
  process.exit(1)
}

const ledgerSql = fs.readFileSync(new URL('../db/migrations/000_schema_migrations.sql', import.meta.url), 'utf8')
const migrationSql = fs.readFileSync(new URL('../db/migrations/001_shop_tables.sql', import.meta.url), 'utf8')
const checksum = crypto.createHash('sha256').update(migrationSql).digest('hex')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })

await client.connect()
try {
  await client.query('BEGIN')
  await client.query(ledgerSql)
  const existing = await client.query('SELECT checksum FROM schema_migrations WHERE version = $1', ['001_shop_tables'])
  if (existing.rowCount && existing.rows[0].checksum !== checksum) {
    throw new Error('Migration 001_shop_tables already exists with a different checksum')
  }
  if (!existing.rowCount) {
    await client.query(migrationSql)
    await client.query(
      'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
      ['001_shop_tables', 'Unified shop tables', checksum],
    )
  }
  await client.query('COMMIT')
  const { rows } = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('shop_customers', 'products', 'orders', 'order_items', 'order_events')
    ORDER BY table_name
  `)
  console.log(`${existing.rowCount ? 'Shop schema already recorded' : 'Shop schema applied'}. Tables present: ${rows.map((r) => r.table_name).join(', ')}`)
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error('Shop migration failed; transaction rolled back:', error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
