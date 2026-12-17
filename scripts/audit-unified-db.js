// Read-only audit for the unified development database.
import fs from 'node:fs'
import pg from 'pg'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Fill in .env first.')
  process.exit(1)
}

const baseline = fs.readFileSync(new URL('../db/clinic-baseline.sql', import.meta.url), 'utf8')
const expectedClinicTables = [...baseline.matchAll(/^CREATE TABLE "([^"]+)"/gm)].map((m) => m[1])
const expectedShopTables = ['shop_customers', 'products', 'orders', 'order_items', 'order_events']

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  const { rows: tableRows } = await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  )
  const actual = new Set(tableRows.map((r) => r.table_name))
  const missingClinic = expectedClinicTables.filter((name) => !actual.has(name))
  const missingShop = expectedShopTables.filter((name) => !actual.has(name))

  const { rows: migrationRows } = await client.query(
    'SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version',
  )
  const { rows: fkRows } = await client.query(
    `SELECT tc.constraint_name, tc.table_name, kcu.column_name, ccu.table_name AS foreign_table_name, ccu.column_name AS foreign_column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
     WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
       AND tc.table_name IN ('orders', 'order_items', 'order_events')
     ORDER BY tc.table_name, tc.constraint_name`,
  )

  const counts = {}
  for (const name of [...expectedClinicTables, ...expectedShopTables]) {
    if (actual.has(name)) {
      const result = await client.query(`SELECT count(*)::int AS count FROM "${name}"`)
      counts[name] = result.rows[0].count
    }
  }

  const report = {
    readOnly: true,
    publicTableCount: tableRows.length,
    expectedClinicTableCount: expectedClinicTables.length,
    missingClinicTables: missingClinic,
    missingShopTables: missingShop,
    migrations: migrationRows.map(({ version, name, checksum, applied_at }) => ({ version, name, checksumLength: checksum.length, applied_at })),
    shopForeignKeys: fkRows,
    rowCounts: counts,
    status: missingClinic.length || missingShop.length ? 'FAIL' : 'PASS',
  }
  console.log(JSON.stringify(report, null, 2))
  if (report.status !== 'PASS') process.exitCode = 1
} finally {
  await client.end()
}
