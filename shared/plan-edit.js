// Invoice indices refer to positions in the plan. Legacy invoices without indices cover all lines.
export function protectedPlanIndices(procedures, invoices = []) {
  const protectedIndices = new Set()
  procedures.forEach((line, i) => {
    if ((line.status && line.status !== 'PENDING') || Number(line.amountPaid || 0) > 0) protectedIndices.add(i)
  })
  for (const invoice of invoices) {
    if (!Array.isArray(invoice.indices) || invoice.indices.some((i) => !Number.isInteger(i) || i < 0 || i >= procedures.length)) {
      procedures.forEach((_, i) => protectedIndices.add(i))
    } else invoice.indices.forEach((i) => protectedIndices.add(i))
  }
  return protectedIndices
}

// Positions up to the last protected line must remain stable for invoice references.
export function requiredPlanPrefix(protectedIndices) {
  return protectedIndices.size ? Math.max(...protectedIndices) + 1 : 0
}
