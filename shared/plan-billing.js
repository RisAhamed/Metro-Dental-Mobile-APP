// Older invoices without reliable plan indices cover the entire plan.
export function invoicePlanIndices(procedures, invoiceLines) {
  if (!Array.isArray(invoiceLines) || !invoiceLines.length ||
    invoiceLines.some((p) => !Number.isInteger(p?.planIndex) || p.planIndex < 0 || p.planIndex >= procedures.length)) {
    return procedures.map((_, i) => i)
  }
  return [...new Set(invoiceLines.map((p) => p.planIndex))]
}

export function invoicedPlanIndices(procedures, invoices) {
  return new Set(invoices.flatMap((invoice) => invoicePlanIndices(procedures, invoice.procedures)))
}
