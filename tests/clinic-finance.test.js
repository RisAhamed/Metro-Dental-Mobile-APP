import test from 'node:test'
import assert from 'node:assert/strict'
import { calcGDDayEarning } from '../server/payroll/doctorPayroll.js'
import { calcADDayEarning } from '../server/payroll/assistantPayroll.js'
import { calcRCDayEarning } from '../server/payroll/receptionistPayroll.js'
import { calcGDMonthlyPayroll, calcADMonthlyPayroll, calcRCMonthlyPayroll } from '../server/payroll/monthlyPayroll.js'
import { summarizeOrder } from '../server/purchase-order-service.js'

const settings = { generalDoctorBaseDailyPay: 2000, generalDoctorDailyWorkHours: 7, generalDoctorDailyRevenueTarget: 20000,
  generalDoctorMonthlyRevenueTarget: 600000, generalDoctorMonthlyTargetCap: 100000, assistantMonthlyBasePay: 18000,
  assistantDailyWorkHours: 8, receptionistMonthlyBasePay: 15600, receptionistDailyWorkHours: 8,
  receptionistOvertimeRate: 1.5, workingDaysPerMonth: 26 }
const sunday = new Date('2026-12-13T12:00:00Z')
const monday = new Date('2026-12-14T12:00:00Z')
test('daily reference multipliers and overtime', () => {
  assert.equal(calcGDDayEarning({ hoursWorked: 7, dailyRevenue: 20000, date: monday, settings }).earning, 4000)
  assert.equal(calcGDDayEarning({ hoursWorked: 7, dailyRevenue: 20000, date: sunday, settings }).earning, 6000)
  assert.equal(calcADDayEarning({ hoursWorked: 8, date: sunday, settings }).earning, 1384.62)
  const rc = calcRCDayEarning({ hoursWorked: 10, date: monday, settings })
  assert.equal(rc.earning, 600); assert.equal(rc.overtimePay, 225)
})
test('monthly targets and incentives follow the reference formulas', () => {
  const gd = calcGDMonthlyPayroll([{ gdDailyEarning: 4000, gdDailyRevenue: 600000, gdHoursWorked: 7, gdDailyTargetAchieved: true }],
    [{ type: 'REFERRAL_1500', amount: 1500 }], settings)
  assert.equal(gd.gdMonthlyTargetBonus, 94500); assert.equal(gd.gdTotalFinalSalary, 100000)
  const ad = calcADMonthlyPayroll([{ adDailyEarning: 700, adHoursWorked: 8 }, { adDailyEarning: 1000, isSunday: true }],
    [{ type: 'SUNDAY_TASK', amount: 250 }, { type: 'WEEKLY_ATTENDANCE_500', amount: 500 }], settings)
  assert.equal(ad.adTotalFinalSalary, 2450)
  const rc = calcRCMonthlyPayroll([{ rcDailyEarning: 600, rcOvertimePay: 225, rcHoursWorked: 10 }],
    [{ type: 'RC_WEEKLY_BONUS', amount: 100 }], settings)
  assert.equal(rc.rcTotalFinalSalary, 925)
})
test('returns reduce net and expose credit after payment', () => {
  const lines = [{ quantityOrdered: 10, quantityDelivered: 10 }]
  assert.deepEqual(summarizeOrder(1000, 200, 900, lines), { net: 800, balance: 0, status: 'DELIVERED', payment: 'PAID', credit: 100 })
  assert.equal(summarizeOrder(1000, 0, 250, [{ quantityOrdered: 10, quantityDelivered: 3 }]).status, 'PARTIALLY_DELIVERED')
})
