import { db, tx } from './db.js'
import { ApiError } from './util.js'
import { assertClinic } from './clinic.js'
import { nextId } from './clinic.js'
import { clean } from './util.js'
import { calcGDDayEarning } from './payroll/doctorPayroll.js'
import { calcADDayEarning } from './payroll/assistantPayroll.js'
import { calcRCDayEarning } from './payroll/receptionistPayroll.js'
import { calcGDMonthlyPayroll, calcADMonthlyPayroll, calcRCMonthlyPayroll } from './payroll/monthlyPayroll.js'
import { attendanceWeekForDate } from './weekly-attendance-bonus.js'

const defaults = {
  generalDoctorBaseDailyPay: 2000, generalDoctorDailyWorkHours: 7, generalDoctorDailyRevenueTarget: 20000,
  generalDoctorMonthlyRevenueTarget: 600000, generalDoctorMonthlyTargetCap: 100000,
  assistantMonthlyBasePay: 18000, assistantDailyWorkHours: 8, receptionistMonthlyBasePay: 15000,
  receptionistDailyWorkHours: 8, receptionistOvertimeRate: 1.5, receptionistWeeklyBonus: 0,
  workingDaysPerMonth: 26, referralIncentiveAmount: 1500, weeklyAttendanceBonusAmount: 500,
}
const snake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())
const num = (v) => Number(v) || 0
const settingsFor = (row) => Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, row ? num(row[snake(k)]) : v]))
async function getSettings(c, clinicId) {
  const { rows: [row] } = await c.query('SELECT * FROM clinic_settings WHERE clinic_id = $1', [clinicId])
  const settings = settingsFor(row)
  if (['generalDoctorDailyWorkHours', 'assistantDailyWorkHours', 'receptionistDailyWorkHours', 'workingDaysPerMonth'].some((k) => settings[k] <= 0)) throw new ApiError(400, 'Payroll work hours and working days must be positive in settings')
  return settings
}
function period(month, year) {
  month = Number(month); year = Number(year)
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) throw new ApiError(400, 'Invalid payroll period')
  const start = year + '-' + String(month).padStart(2, '0') + '-01'
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  return { month, year, start, end }
}

export function payrollPeriod(body) {
  if (!body.startDate && !body.endDate) return { ...period(body.month, body.year), custom: false }
  const start = String(body.startDate || ''), end = String(body.endDate || '')
  const valid = (s) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
    const d = new Date(s + 'T00:00:00Z')
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }
  if (!valid(start) || !valid(end) || start > end || start < '2000-01-01' || end > '2100-12-31')
    throw new ApiError(400, 'Invalid payroll date range')
  return { month: Number(start.slice(5, 7)), year: Number(start.slice(0, 4)), start, end, custom: true }
}
function requireOwner(user, clinicId) {
  if (user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Super admin access required')
  assertClinic(user, clinicId)
}

export async function createIncentive(user, body) {
  requireOwner(user, body.clinicId)
  const date = String(body.date || ''), amount = Number(body.amount)
  const when = new Date(date + 'T12:00:00+05:30')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(when.getTime()) ||
    new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date ||
    !Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount ||
    !['REFERRAL_1500', 'WEEKLY_ATTENDANCE_500', 'SUNDAY_TASK', 'RC_WEEKLY_BONUS'].includes(body.type)) throw new ApiError(400, 'Invalid incentive')
  return tx(async (c) => {
    const { rows: [staff] } = await c.query('SELECT uid,name,role FROM users WHERE uid=$1 AND is_active AND primary_clinic_id=$2', [body.userId, body.clinicId])
    const permitted = { REFERRAL_1500: ['GENERAL_DOCTOR', 'CLINIC_ADMIN'], WEEKLY_ATTENDANCE_500: ['ASSISTANT_DOCTOR'],
      SUNDAY_TASK: ['ASSISTANT_DOCTOR'], RC_WEEKLY_BONUS: ['RECEPTIONIST'] }
    if (!staff || !permitted[body.type].includes(staff.role)) throw new ApiError(400, 'Incentive does not match staff role')
    const week = body.type === 'WEEKLY_ATTENDANCE_500' ? attendanceWeekForDate(date) : null
    if (week) {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`weekly-attendance:${staff.uid}:${body.clinicId}:${week.start}`])
      const existing = await c.query(`SELECT 1 FROM incentive_records WHERE recipient_user_id=$1 AND clinic_id=$2
        AND type='WEEKLY_ATTENDANCE_500' AND (week_start_date=$3 OR
        (week_start_date IS NULL AND date_string BETWEEN $3 AND $4))`, [staff.uid, body.clinicId, week.start, week.end])
      if (existing.rowCount) throw new ApiError(409, 'This weekly bonus has already been recorded')
    }
    const id = await nextId(c, 'incentives', 'INC-', 6)
    try {
      await c.query(`INSERT INTO incentive_records (incentive_id,recipient_user_id,recipient_user_name,clinic_id,type,amount,date,date_string,description,created_by,week_start_date,week_end_date)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [id, staff.uid, staff.name, body.clinicId, body.type, amount, when, date, clean(body.description), user.id, week?.start || null, week?.end || null])
    } catch (error) {
      if (week && error.code === '23505') throw new ApiError(409, 'This weekly bonus has already been recorded')
      throw error
    }
    return { incentiveId: id }
  })
}

// Calculate daily entries from recorded attendance, matching the reference daily formulas.
export async function calculateDay(user, body) {
  requireOwner(user, body.clinicId)
  const date = String(body.date || '')
  const when = new Date(date + 'T12:00:00+05:30')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(when.getTime()) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) throw new ApiError(400, 'Invalid date')
  const revenue = Number(body.dailyRevenue || 0)
  if (!Number.isFinite(revenue) || revenue < 0 || !body.userId) throw new ApiError(400, 'Invalid staff or revenue')
  return tx(async (c) => {
    const { rows: [staff] } = await c.query('SELECT uid, name, role FROM users WHERE uid = $1 AND is_active AND primary_clinic_id = $2', [body.userId, body.clinicId])
    if (!staff || !['GENERAL_DOCTOR', 'CLINIC_ADMIN', 'ASSISTANT_DOCTOR', 'RECEPTIONIST'].includes(staff.role)) throw new ApiError(404, 'Staff member not found in clinic')
    const { rows: [attendance] } = await c.query('SELECT hours_worked FROM attendance_records WHERE user_id = $1 AND clinic_id = $2 AND date_string = $3', [staff.uid, body.clinicId, date])
    if (!attendance) throw new ApiError(400, 'Record attendance before calculating payroll')
    const hours = num(attendance.hours_worked), settings = await getSettings(c, body.clinicId)
    // The reference uses the calendar weekday. UTC noon keeps it independent of server timezone.
    const day = new Date(date + 'T12:00:00Z')
    const gd = ['GENERAL_DOCTOR', 'CLINIC_ADMIN'].includes(staff.role)
    const result = gd ? calcGDDayEarning({ hoursWorked: hours, dailyRevenue: revenue, date: day, settings }) :
      staff.role === 'ASSISTANT_DOCTOR' ? calcADDayEarning({ hoursWorked: hours, date: day, settings }) :
        calcRCDayEarning({ hoursWorked: hours, date: day, settings })
    const id = [staff.uid, body.clinicId, date].join('_')
    const values = { entry_id: id, user_id: staff.uid, user_name: staff.name, user_role: staff.role, clinic_id: body.clinicId,
      date: when, date_string: date, is_sunday: day.getUTCDay() === 0, total_day_earning: result.earning }
    if (gd) Object.assign(values, { gd_hours_worked: hours, gd_daily_revenue: revenue, gd_daily_earning: result.earning,
      gd_daily_target_achieved: result.dailyTargetAchieved, gd_multiplier: result.multiplier })
    else if (staff.role === 'ASSISTANT_DOCTOR') Object.assign(values, { ad_hours_worked: hours, ad_daily_earning: result.earning, ad_is_deducted: result.isDeducted })
    else Object.assign(values, { rc_hours_worked: hours, rc_daily_earning: result.earning, rc_overtime_hours: result.overtimeHours, rc_overtime_pay: result.overtimePay })
    const keys = Object.keys(values)
    await c.query(`INSERT INTO payroll_entries (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')})
      ON CONFLICT (entry_id) DO UPDATE SET ${keys.filter((k) => k !== 'entry_id').map((k) => k + '=EXCLUDED.' + k).join(',')}, updated_at=now()`, Object.values(values))
    return { entryId: id, dailyEarning: result.earning, hoursWorked: hours }
  })
}

export async function generateMonthly(user, body) {
  requireOwner(user, body.clinicId)
  const { month, year, start, end, custom } = payrollPeriod(body)
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['payroll:' + body.clinicId + ':' + start + ':' + end])
    const settings = await getSettings(c, body.clinicId)
    const staff = (await c.query(`SELECT uid, name, role FROM users WHERE is_active AND primary_clinic_id = $1
      AND role IN ('GENERAL_DOCTOR','CLINIC_ADMIN','ASSISTANT_DOCTOR','RECEPTIONIST')`, [body.clinicId])).rows
    const entries = (await c.query('SELECT * FROM payroll_entries WHERE clinic_id=$1 AND date_string BETWEEN $2 AND $3', [body.clinicId, start, end])).rows
    const incentives = (await c.query('SELECT * FROM incentive_records WHERE clinic_id=$1 AND date_string BETWEEN $2 AND $3', [body.clinicId, start, end])).rows
    let count = 0
    for (const member of staff) {
      const id = [member.uid, body.clinicId, ...(custom ? [start, end] : [year, String(month).padStart(2, '0')])].join('_')
      const existing = await c.query('SELECT status FROM monthly_payroll WHERE payroll_id=$1 FOR UPDATE', [id])
      if (existing.rowCount && existing.rows[0].status !== 'DRAFT') throw new ApiError(409, 'This period contains finalized payroll. Generation was cancelled.')
      const daily = entries.filter((e) => e.user_id === member.uid).map((e) => ({
        gdDailyEarning: num(e.gd_daily_earning), gdDailyRevenue: num(e.gd_daily_revenue), gdHoursWorked: num(e.gd_hours_worked),
        gdDailyTargetAchieved: e.gd_daily_target_achieved, adDailyEarning: num(e.ad_daily_earning), adHoursWorked: num(e.ad_hours_worked),
        rcDailyEarning: num(e.rc_daily_earning), rcHoursWorked: num(e.rc_hours_worked), rcOvertimePay: num(e.rc_overtime_pay), isSunday: e.is_sunday,
      }))
      const rewards = incentives.filter((i) => i.recipient_user_id === member.uid).map((i) => ({ type: i.type, amount: num(i.amount) }))
      const summary = ['GENERAL_DOCTOR', 'CLINIC_ADMIN'].includes(member.role) ? calcGDMonthlyPayroll(daily, rewards, settings) :
        member.role === 'ASSISTANT_DOCTOR' ? calcADMonthlyPayroll(daily, rewards, settings) : calcRCMonthlyPayroll(daily, rewards, settings)
      const values = { payroll_id: id, user_id: member.uid, user_name: member.name, user_role: member.role, clinic_id: body.clinicId,
        month, year, status: 'DRAFT', generated_by: user.id, ...Object.fromEntries(Object.entries(summary).map(([k, v]) => [snake(k), v])) }
      const keys = Object.keys(values)
      await c.query(`INSERT INTO monthly_payroll (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')})
        ON CONFLICT (payroll_id) DO UPDATE SET ${keys.filter((k) => k !== 'payroll_id').map((k) => k + '=EXCLUDED.' + k).join(',')}, generated_at=now()`, Object.values(values))
      count++
    }
    return { count, dailyEntryCount: entries.length, status: 'DRAFT' }
  })
}
