// Uses temporary tables only. The transaction is always rolled back.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import pg from 'pg'
import { insertClinicDefaults, seedGroups } from '../server/clinic-seed.js'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
const tables = ['appointment_categories', 'patient_groups', 'referral_sources', 'medical_conditions', 'surgery_types', 'sunday_tasks', 'inventory_categories', 'lab_work_types', 'lab_stage_templates', 'lab_shades', 'procedures_catalog', 'drugs', 'labs', 'counters']
await client.connect()
try {
  await client.query('BEGIN')
  await client.query('SET LOCAL search_path TO pg_temp, public')
  for (const table of tables) {
    await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP`)
    const { rows } = await client.query('SELECT pg_my_temp_schema() = relnamespace AS temporary FROM pg_class WHERE oid=to_regclass($1)', [table])
    assert.equal(rows[0]?.temporary, true, 'Expected temporary table')
  }
  // Exercise the migration against the original global constraint names.
  for (const [table, constraint] of [['appointment_categories', 'appointment_categories_name_unique'], ['patient_groups', 'patient_groups_name_unique']]) {
    const { rows } = await client.query("SELECT conname FROM pg_constraint WHERE conrelid=to_regclass($1) AND contype='u'", [table])
    for (const row of rows) await client.query(`ALTER TABLE ${table} DROP CONSTRAINT "${row.conname.replaceAll('"', '""')}"`)
    await client.query(`ALTER TABLE ${table} ADD CONSTRAINT ${constraint} UNIQUE(name)`)
  }
  await client.query(fs.readFileSync(new URL('../db/migrations/003_clinic_scoped_list_names.sql', import.meta.url), 'utf8'))
  const keys = Object.values(seedGroups).flat()
  const first = await insertClinicDefaults(client, { id: 'test' }, 'clinic_a', keys)
  const second = await insertClinicDefaults(client, { id: 'test' }, 'clinic_b', keys)
  const repeat = await insertClinicDefaults(client, { id: 'test' }, 'clinic_b', keys)
  assert.ok(first.counts.patientGroups > 0 && first.counts.procedures > 0 && first.counts.drugs > 0)
  assert.ok(second.counts.patientGroups > 0 && second.counts.appointmentCategories > 0)
  assert.equal(second.counts.procedures, 0)
  assert.ok(Object.values(repeat.counts).every((n) => n === 0))
  console.log('Temporary-table migration and default-data checks passed for both clinics and repeat runs.')
} catch (error) {
  console.error('Default-data verification failed:', error.code || error.message)
  process.exitCode = 1
} finally {
  await client.query('ROLLBACK').catch(() => {})
  await client.end()
}
