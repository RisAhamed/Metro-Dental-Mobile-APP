import fs from 'node:fs'
import crypto from 'node:crypto'
import pg from 'pg'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const ledger = fs.readFileSync(new URL('../db/migrations/000_schema_migrations.sql', import.meta.url), 'utf8')
const sql = fs.readFileSync(new URL('../db/migrations/003_clinic_scoped_list_names.sql', import.meta.url), 'utf8')
const checksum = crypto.createHash('sha256').update(sql).digest('hex')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  await client.query('BEGIN')
  await client.query(ledger)
  await client.query("SELECT pg_advisory_xact_lock(hashtext('metro_clinic_list_migration'))")
  const { rows } = await client.query('SELECT checksum FROM schema_migrations WHERE version=$1', ['003_clinic_scoped_list_names'])
  if (rows.length && rows[0].checksum !== checksum) throw new Error('Migration checksum mismatch')
  if (!rows.length) {
    await client.query(sql)
    await client.query('INSERT INTO schema_migrations (version,name,checksum) VALUES ($1,$2,$3)', ['003_clinic_scoped_list_names', 'Clinic scoped list names', checksum])
  }
  await client.query('COMMIT')
  console.log(rows.length ? 'Clinic list migration already recorded.' : 'Clinic list migration applied.')
} catch (error) {
  await client.query('ROLLBACK').catch(() => {})
  console.error('Clinic list migration rolled back:', error.code || error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
