export function labPortalSummary(rows, clinics) {
  const empty = () => ({ total: 0, pending: 0, inProgress: 0, completed: 0, cancelled: 0, openIssues: 0,
    paidCount: 0, partialCount: 0, unpaidCount: 0, billed: 0, amountPaid: 0, amountOutstanding: 0 })
  const byClinic = Object.fromEntries(clinics.map((c) => [c.clinicId, { ...c, ...empty() }]))
  const combined = empty()
  const statuses = { PENDING: 'pending', IN_PROGRESS: 'inProgress', COMPLETED: 'completed', CANCELLED: 'cancelled' }
  for (const row of rows) {
    if (!byClinic[row.clinic_id]) continue
    const billed = Math.round(Number(row.total_cost || 0) * 100)
    const paid = Math.round(Number(row.amount_paid || 0) * 100)
    const issues = (Array.isArray(row.issues) ? row.issues : []).filter((i) => i.status === 'OPEN').length
    for (const result of [byClinic[row.clinic_id], combined]) {
      result.total++
      if (statuses[row.status]) result[statuses[row.status]]++
      result.openIssues += issues
      if (row.has_billing) {
        result[row.payment_status === 'PAID' ? 'paidCount' : row.payment_status === 'PARTIALLY_PAID' ? 'partialCount' : 'unpaidCount']++
        result.billed += billed
        result.amountPaid += paid
        result.amountOutstanding += Math.max(0, billed - paid)
      }
    }
  }
  for (const result of [...Object.values(byClinic), combined]) {
    for (const key of ['billed', 'amountPaid', 'amountOutstanding']) result[key] /= 100
  }
  return { byClinic, combined }
}
