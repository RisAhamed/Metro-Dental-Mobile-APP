import test from 'node:test'
import assert from 'node:assert/strict'
import { payrollPeriod } from '../server/payroll-service.js'
import { attendanceClock, attendanceList } from '../server/clinic.js'

test('monthly and custom payroll periods are distinct and validated', () => {
  assert.deepEqual(payrollPeriod({ month: 2, year: 2024 }), {
    month: 2, year: 2024, start: '2024-02-01', end: '2024-02-29', custom: false,
  })
  assert.deepEqual(payrollPeriod({ startDate: '2026-12-20', endDate: '2027-01-10' }), {
    month: 12, year: 2026, start: '2026-12-20', end: '2027-01-10', custom: true,
  })
  for (const period of [
    { startDate: '2026-02-30', endDate: '2026-03-01' },
    { startDate: '2026-12-20', endDate: '2026-12-19' },
    { startDate: '2026-12-20' }, { month: 13, year: 2026 },
  ]) assert.throws(() => payrollPeriod(period), /Invalid payroll/)
})

test('doctors cannot read the team board or clock another user', async () => {
  const doctor = { id: 'doctor', role: 'GENERAL_DOCTOR', clinicIds: ['clinic_a'] }
  await assert.rejects(attendanceList(doctor, { query: { clinicId: 'clinic_a' } }), /Attendance board access/)
  await assert.rejects(attendanceClock(doctor, { clinicId: 'clinic_a', targetUserId: 'other', action: 'clock-in' }), /cannot clock/)
})
