import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

test('daily payroll uses the supplied UTC calendar day in every server timezone', () => {
  const script = `
    import { calcGDDayEarning } from './server/payroll/doctorPayroll.js';
    import { calcADDayEarning } from './server/payroll/assistantPayroll.js';
    import { calcRCDayEarning } from './server/payroll/receptionistPayroll.js';
    const settings = { generalDoctorBaseDailyPay: 2000, generalDoctorDailyWorkHours: 7,
      generalDoctorDailyRevenueTarget: 20000, assistantMonthlyBasePay: 18000, assistantDailyWorkHours: 8,
      receptionistMonthlyBasePay: 15000, receptionistDailyWorkHours: 8, workingDaysPerMonth: 26 };
    const args = { date: new Date('2026-12-13T12:00:00Z'), hoursWorked: 7, dailyRevenue: 0, settings };
    console.log(JSON.stringify([calcGDDayEarning(args), calcADDayEarning(args), calcRCDayEarning(args)].map(r => r.isSunday)));
  `
  for (const TZ of ['UTC', 'Asia/Kolkata', 'Pacific/Kiritimati', 'America/Los_Angeles']) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', env: { ...process.env, TZ } })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), [true, true, true], TZ)
  }
})
