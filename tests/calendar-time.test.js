import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarSlots, calendarMonthDays, calendarCategoryColor, calendarDayLayout, calendarDateIST, validCalendarDate, compactCalendarDay, nextCalendarSlot } from '../src/pages/clinic/calendarTime.js'

test('next calendar slot uses India time across midnight', () => {
  assert.deepEqual(nextCalendarSlot(new Date('2026-12-18T18:20:00Z')), { date: '2026-12-19', time: '00:00' })
  assert.deepEqual(nextCalendarSlot(new Date('2026-12-18T04:01:00Z')), { date: '2026-12-18', time: '10:00' })
})

test('compact calendar headings preserve weekday and date across boundaries', () => {
  assert.equal(compactCalendarDay('2026-12-17'), 'Th 17')
  assert.equal(compactCalendarDay('2027-01-03'), 'Su 3')
  assert.equal(compactCalendarDay('2027-02-30'), '')
})

test('calendar links use the clinic date and reject invalid dates', () => {
  assert.equal(calendarDateIST('2026-12-16T20:00:00Z'), '2026-12-17')
  assert.equal(calendarDateIST('invalid'), '')
  assert.equal(validCalendarDate('2028-02-29'), true)
  assert.equal(validCalendarDate('2027-02-29'), false)
  assert.equal(validCalendarDate('invalid'), false)
})

test('calendar covers reference hours and retains early and late appointments', () => {
  const normal = calendarSlots([], () => null)
  assert.equal(normal[0], 14)
  assert.equal(normal.at(-1), 41)
  assert.equal(normal.length, 28)
  const extended = calendarSlots([{ appointment_date: { hour: 6, minute: 15 } }, { appointment_date: { hour: 22, minute: 45 } }], (d) => d)
  assert.equal(extended[0], 12)
  assert.equal(extended.at(-1), 46)
})

test('day layout sizes appointments and separates overlapping groups', () => {
  const appointments = [
    { appointment_id: 'a', appointment_date: { day: 'd', hour: 9, minute: 0 }, duration_minutes: 60 },
    { appointment_id: 'b', appointment_date: { day: 'd', hour: 9, minute: 30 }, duration_minutes: 30 },
    { appointment_id: 'c', appointment_date: { day: 'd', hour: 10, minute: 0 }, duration_minutes: 15 },
    { appointment_id: 'other', appointment_date: { day: 'other', hour: 9, minute: 0 }, duration_minutes: 30 },
  ]
  const layout = calendarDayLayout(appointments, 'd', 14, (date) => date)
  assert.deepEqual(layout.map(({ appointment, lane, lanes, top, height }) => [appointment.appointment_id, lane, lanes, top, height]),
    [['a', 0, 2, 160, 80], ['b', 1, 2, 200, 40], ['c', 0, 1, 240, 24]])
})

test('month grid covers six Sunday-first weeks across year and leap boundaries', () => {
  const january = calendarMonthDays('2027-01-15')
  assert.equal(january.length, 42)
  assert.equal(january[0], '2026-12-27')
  assert.equal(january.at(-1), '2027-02-06')
  const february = calendarMonthDays('2028-02-29')
  assert.ok(february.includes('2028-02-29'))
  assert.equal(new Date(february[0]).getUTCDay(), 0)
})

test('calendar colors accept reference colors and reject arbitrary CSS', () => {
  assert.equal(calendarCategoryColor('bg-green-500'), '#22c55e')
  assert.equal(calendarCategoryColor('#123abc'), '#123abc')
  assert.equal(calendarCategoryColor('url(example)'), '#3b82f6')
})
