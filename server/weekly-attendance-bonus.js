import { createHash, timingSafeEqual } from 'node:crypto'
import { db, tx } from './db.js'
import { istDate, nextId } from './clinic.js'
import { ApiError } from './util.js'

export function verifyCronAuthorization(header, secret = process.env.CRON_SECRET) {
  if (!secret || typeof header !== 'string') return false
  const digest = (s) => createHash('sha256').update(s).digest()
  return timingSafeEqual(digest(header), digest('Bearer ' + secret))
}

// Last fully completed Monday–Saturday, using the clinic's calendar.
export function completedAttendanceWeek(now = new Date()) {
  const today = new Date(istDate(now) + 'T12:00:00Z')
  const daysSinceSaturday = (today.getUTCDay() + 1) % 7 || 7
  const saturday = new Date(today.getTime() - daysSinceSaturday * 86400000)
  const monday = new Date(saturday.getTime() - 5 * 86400000)
  const dates = Array.from({ length: 6 }, (_, i) => new Date(monday.getTime() + i * 86400000).toISOString().slice(0, 10))
  return { start: dates[0], end: dates[5], dates }
}

// Assign a manually recorded bonus to its Monday–Saturday payroll week.
export function attendanceWeekForDate(date) {
  const day = new Date(date + 'T12:00:00Z')
  const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86400000)
  const saturday = new Date(monday.getTime() + 5 * 86400000)
  return { start: monday.toISOString().slice(0, 10), end: saturday.toISOString().slice(0, 10) }
}

export function qualifiesForWeeklyBonus(records, dates, requiredHours) {
  if (!Number.isFinite(requiredHours) || requiredHours <= 0) return false
  const present = new Set(records.filter((r) => r.status === 'PRESENT' && Number(r.hours_worked) >= requiredHours).map((r) => r.date_string))
  return dates.length === 6 && dates.every((date) => present.has(date))
}

export async function runWeeklyAttendanceBonus(now = new Date(), database = db, transaction = tx) {
  const { rows: [migration] } = await database.query("SELECT to_regclass('incentive_weekly_attendance_unique_idx') IS NOT NULL AS ready")
  if (!migration?.ready) throw new ApiError(503, 'Apply the weekly attendance bonus migration first')
  const week = completedAttendanceWeek(now)
  const { rows: assistants } = await database.query(`SELECT u.uid,u.name,u.primary_clinic_id AS clinic_id,
    coalesce(s.assistant_daily_work_hours,8) AS required_hours,
    coalesce(s.weekly_attendance_bonus_amount,500) AS amount
    FROM users u LEFT JOIN clinic_settings s ON s.clinic_id=u.primary_clinic_id
    WHERE u.is_active AND u.role='ASSISTANT_DOCTOR' AND u.primary_clinic_id IS NOT NULL`)
  let credited = 0
  for (const assistant of assistants) {
    const amount = Number(assistant.amount)
    if (!Number.isFinite(amount) || amount <= 0) continue
    const added = await transaction(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`weekly-attendance:${assistant.uid}:${assistant.clinic_id}:${week.start}`])
      const attendance = await c.query(`SELECT date_string,status,hours_worked FROM attendance_records
        WHERE user_id=$1 AND clinic_id=$2 AND date_string BETWEEN $3 AND $4`, [assistant.uid, assistant.clinic_id, week.start, week.end])
      if (!qualifiesForWeeklyBonus(attendance.rows, week.dates, Number(assistant.required_hours))) return false
      const existing = await c.query(`SELECT 1 FROM incentive_records WHERE recipient_user_id=$1 AND clinic_id=$2
        AND type='WEEKLY_ATTENDANCE_500' AND (week_start_date=$3 OR
        (week_start_date IS NULL AND date_string BETWEEN $3 AND $4))`, [assistant.uid, assistant.clinic_id, week.start, week.end])
      if (existing.rowCount) return false
      const id = await nextId(c, 'incentives', 'INC-', 6)
      const inserted = await c.query(`INSERT INTO incentive_records
        (incentive_id,recipient_user_id,recipient_user_name,clinic_id,type,amount,date,date_string,week_start_date,week_end_date,description,created_by)
        VALUES ($1,$2,$3,$4,'WEEKLY_ATTENDANCE_500',$5,$6,$7,$8,$9,$10,'system')
        ON CONFLICT DO NOTHING RETURNING incentive_id`,
      [id, assistant.uid, assistant.name, assistant.clinic_id, amount, week.end + 'T12:00:00+05:30', week.end, week.start, week.end, `Full attendance ${week.start} to ${week.end}`])
      if (!inserted.rowCount) return false
      const notification = await nextId(c, 'notifications', 'NOTIF-', 6)
      await c.query(`INSERT INTO notifications (notif_id,user_id,type,title,message,link,clinic_id,is_read,created_at)
        VALUES ($1,$2,'WEEKLY_ATTENDANCE_500','Weekly attendance bonus',$3,'/clinic/operations/payroll',$4,false,now())`,
      [notification, assistant.uid, 'Weekly attendance bonus credited: ₹' + amount, assistant.clinic_id])
      return true
    })
    if (added) credited++
  }
  return { week: { start: week.start, end: week.end }, credited }
}
