// Adapted from clerk-nextjs/lib/payroll/assistantPayroll.ts.
export function calcADDayEarning(params) {
    const { hoursWorked, date, settings } = params;
    const dailyBase = settings.assistantMonthlyBasePay / settings.workingDaysPerMonth;
    const hourlyRate = dailyBase / settings.assistantDailyWorkHours;
    const isSunday = date.getUTCDay() === 0;
    if (isSunday) {
        return {
            earning: Math.round(hoursWorked * hourlyRate * 2 * 100) / 100,
            isDeducted: false,
            isSunday: true,
        };
    }
    if (hoursWorked >= settings.assistantDailyWorkHours) {
        return {
            earning: Math.round(dailyBase * 100) / 100,
            isDeducted: false,
            isSunday: false,
        };
    }
    return {
        earning: Math.round(hoursWorked * hourlyRate * 100) / 100,
        isDeducted: true,
        isSunday: false,
    };
}
