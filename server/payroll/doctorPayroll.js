// Adapted from clerk-nextjs/lib/payroll/doctorPayroll.ts.
export function calcGDDayEarning(params) {
    const { hoursWorked, dailyRevenue, date, settings } = params;
    const baseHourly = settings.generalDoctorBaseDailyPay / settings.generalDoctorDailyWorkHours;
    const isSunday = date.getUTCDay() === 0;
    const targetAchieved = dailyRevenue >= settings.generalDoctorDailyRevenueTarget;
    let multiplier = 1;
    if (isSunday && targetAchieved)
        multiplier = 3;
    else if (isSunday)
        multiplier = 2;
    else if (targetAchieved)
        multiplier = 2;
    let earning;
    if (isSunday) {
        earning = hoursWorked * baseHourly * multiplier;
    }
    else if (hoursWorked < settings.generalDoctorDailyWorkHours) {
        earning = hoursWorked * baseHourly * multiplier;
    }
    else {
        earning = settings.generalDoctorDailyWorkHours * baseHourly * multiplier;
    }
    return {
        earning: Math.round(earning * 100) / 100,
        multiplier,
        dailyTargetAchieved: targetAchieved,
        isSunday,
    };
}
