// Apply the private product-image column migration to DATABASE_URL.
import fs from 'node:fs'
import crypto from 'node:crypto'
import pg from 'pg'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Fill in .env first.')
  process.exit(1)
}

const ledgerSql = fs.readFileSync(new URL('../db/migrations/000_schema_migrations.sql', import.meta.url), 'utf8')
const migrationSql = fs.readFileSync(new URL('../db/migrations/002_private_product_images.sql', import.meta.url), 'utf8')
const checksum = crypto.createHash('sha256').update(migrationSql).digest('hex')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })

await client.connect()
try {
  await client.query('BEGIN')
  await client.query(ledgerSql)
  const existing = await client.query('SELECT checksum FROM schema_migrations WHERE version = $1', ['002_private_product_images'])
  if (existing.rowCount && existing.rows[0].checksum !== checksum) {
    throw new Error('Migration 002_private_product_images already exists with a different checksum')
  }
  if (!existing.rowCount) {
    await client.query(migrationSql)
    await client.query(
      'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
      ['002_private_product_images', 'Private shop product images', checksum],
    )
  }
  await client.query('COMMIT')
  console.log(`${existing.rowCount ? 'Storage migration already recorded' : 'Storage migration applied'}.`)
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error('Storage migration failed; transaction rolled back:', error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
