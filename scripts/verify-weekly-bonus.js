// Exercise the job on temporary tables only. All changes are rolled back.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import pg from 'pg'
import { completedAttendanceWeek, runWeeklyAttendanceBonus } from '../server/weekly-attendance-bonus.js'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  await client.query('BEGIN')
  await client.query('SET LOCAL search_path TO pg_temp, public')
  for (const table of ['users', 'clinic_settings', 'attendance_records', 'incentive_records', 'notifications', 'counters']) {
    await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP`)
    const { rows } = await client.query('SELECT pg_my_temp_schema()=relnamespace AS temporary FROM pg_class WHERE oid=to_regclass($1)', [table])
    assert.equal(rows[0]?.temporary, true)
  }
  await client.query(fs.readFileSync(new URL('../db/migrations/004_weekly_attendance_bonus_unique.sql', import.meta.url), 'utf8'))
  const now = new Date('2026-12-20T00:05:00+05:30')
  const { dates } = completedAttendanceWeek(now)
  await client.query(`INSERT INTO users (uid,name,email,role,primary_clinic_id,clinic_ids,is_active,created_by)
    VALUES ('test-assistant','Test Assistant','test@example.invalid','ASSISTANT_DOCTOR','clinic_a',ARRAY['clinic_a'],true,'test')`)
  await client.query("INSERT INTO clinic_settings (clinic_id,assistant_daily_work_hours,weekly_attendance_bonus_amount) VALUES ('clinic_a',8,650)")
  for (const date of dates) {
    await client.query(`INSERT INTO attendance_records
      (record_id,user_id,user_name,user_role,clinic_id,date,date_string,hours_worked,status,recorded_by)
      VALUES ($1,'test-assistant','Test Assistant','ASSISTANT_DOCTOR','clinic_a',$2,$3,8,'PRESENT','test')`,
    ['test-' + date, date + 'T12:00:00+05:30', date])
  }
  const transaction = (fn) => fn(client)
  assert.equal((await runWeeklyAttendanceBonus(now, client, transaction)).credited, 1)
  assert.equal((await runWeeklyAttendanceBonus(now, client, transaction)).credited, 0)
  const { rows: [bonus] } = await client.query('SELECT amount,week_start_date,week_end_date FROM incentive_records')
  assert.equal(Number(bonus.amount), 650)
  assert.equal(bonus.week_start_date, dates[0])
  assert.equal(bonus.week_end_date, dates[5])
  assert.equal((await client.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n, 1)
  console.log('Weekly bonus migration, credit and repeat-run checks passed on temporary tables.')
} catch (error) {
  console.error('Weekly bonus verification failed:', error.code || error.message)
  process.exitCode = 1
} finally {
  await client.query('ROLLBACK').catch(() => {})
  await client.end()
}
