import { ApiError, clean } from './util.js'

// Payment dates are calendar dates at the clinic. Noon avoids midnight timezone shifts.
export function purchasePaymentDate(value) {
  if (value == null || value === '') return null
  const parsed = new Date(String(value) + 'T00:00:00Z')
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, 'Invalid payment date')
  }
  return value + 'T12:00:00+05:30'
}

export function purchaseOrderPaymentDetails(body, now = new Date()) {
  const date = purchasePaymentDate(body.paymentDate) || now.toISOString()
  const reference = clean(body.reference), notes = clean(body.notes)
  if ((reference?.length || 0) > 200 || (notes?.length || 0) > 1000) throw new ApiError(400, 'Payment reference or notes are too long')
  return { date, reference, notes }
}
