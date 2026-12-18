import fs from 'node:fs'
import crypto from 'node:crypto'
import pg from 'pg'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const ledger = fs.readFileSync(new URL('../db/migrations/000_schema_migrations.sql', import.meta.url), 'utf8')
const sql = fs.readFileSync(new URL('../db/migrations/004_weekly_attendance_bonus_unique.sql', import.meta.url), 'utf8')
const checksum = crypto.createHash('sha256').update(sql).digest('hex')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  await client.query('BEGIN')
  await client.query(ledger)
  await client.query("SELECT pg_advisory_xact_lock(hashtext('metro_weekly_bonus_migration'))")
  const { rows } = await client.query('SELECT checksum FROM schema_migrations WHERE version=$1', ['004_weekly_attendance_bonus_unique'])
  if (rows.length && rows[0].checksum !== checksum) throw new Error('Migration checksum mismatch')
  if (!rows.length) {
    await client.query(sql)
    await client.query('INSERT INTO schema_migrations (version,name,checksum) VALUES ($1,$2,$3)',
      ['004_weekly_attendance_bonus_unique', 'Weekly attendance bonus uniqueness', checksum])
  }
  await client.query('COMMIT')
  console.log(rows.length ? 'Weekly bonus migration already recorded.' : 'Weekly bonus migration applied.')
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error('Weekly bonus migration rolled back:', error.code || error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
