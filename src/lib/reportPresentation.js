// Only additive measures belong in report totals. Running totals and unit prices are excluded.
const measures = {
  payroll: [['days_worked', 'Days worked'], ['total_salary', 'Total salary']],
  attendance: [['hours_worked', 'Hours worked']],
  'lab-cost': [['total_cost', 'Total cost'], ['paid', 'Paid'], ['balance', 'Balance']],
  inventory: [],
  revenue: [['amount', 'Amount received']],
  'patient-payments': [['amount', 'Amount received']],
}

export function reportTotals(type, rows) {
  return [['Records', rows.length], ...(measures[type] || []).map(([key, label]) => {
    const hundredths = rows.reduce((sum, row) => {
      const value = Number(row[key])
      return sum + (Number.isFinite(value) ? Math.round(value * 100) : 0)
    }, 0)
    return [label, hundredths / 100]
  })]
}
