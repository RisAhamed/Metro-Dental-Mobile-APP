import test from 'node:test'
import assert from 'node:assert/strict'
import { attendanceWeekForDate, completedAttendanceWeek, qualifiesForWeeklyBonus, verifyCronAuthorization, runWeeklyAttendanceBonus } from '../server/weekly-attendance-bonus.js'
import { dispatch } from '../server/app.js'

test('weekly bonus uses the last completed India-time Monday through Saturday', () => {
  const sunday = completedAttendanceWeek(new Date('2026-12-20T00:05:00+05:30'))
  assert.equal(sunday.start, '2026-12-14')
  assert.equal(sunday.end, '2026-12-19')
  assert.deepEqual(completedAttendanceWeek(new Date('2026-12-19T23:59:00+05:30')).dates[0], '2026-12-07')
  assert.equal(completedAttendanceWeek(new Date('2026-12-21T00:00:00+05:30')).start, '2026-12-14')
  assert.deepEqual(attendanceWeekForDate('2026-12-16'), { start: '2026-12-14', end: '2026-12-19' })
  assert.deepEqual(attendanceWeekForDate('2026-12-20'), { start: '2026-12-14', end: '2026-12-19' })
})

test('weekly bonus requires six distinct full-hour present days', () => {
  const { dates } = completedAttendanceWeek(new Date('2026-12-20T00:05:00+05:30'))
  const rows = dates.map((date_string) => ({ date_string, status: 'PRESENT', hours_worked: '8' }))
  assert.equal(qualifiesForWeeklyBonus(rows, dates, 8), true)
  assert.equal(qualifiesForWeeklyBonus([...rows.slice(0, 5), rows[0]], dates, 8), false)
  assert.equal(qualifiesForWeeklyBonus(rows.map((r, i) => i === 2 ? { ...r, hours_worked: 7 } : r), dates, 8), false)
  assert.equal(qualifiesForWeeklyBonus(rows, dates, 0), false)
})

test('cron requires a configured bearer secret before database access', async () => {
  assert.equal(verifyCronAuthorization('Bearer abc', 'abc'), true)
  assert.equal(verifyCronAuthorization('Bearer undefined', ''), false)
  assert.equal(verifyCronAuthorization('Bearer wrong', 'abc'), false)
  const result = await dispatch({ method: 'GET', path: '/api/cron/weekly-attendance-bonus', req: { headers: {} } })
  assert.equal(result.status, 401)
  await assert.rejects(runWeeklyAttendanceBonus(new Date(), { query: async () => ({ rows: [{ ready: false }] }) }), { status: 503 })
})
