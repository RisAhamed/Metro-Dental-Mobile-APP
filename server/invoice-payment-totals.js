import { bad } from './util.js'

// Amounts are calculated in paise so partial payments and credit remain consistent.
export function invoicePaymentTotals(total, previous, amount, allowCredit = false) {
  const cents = (value) => {
    const n = Number(value), rounded = Math.round(n * 100)
    if (!Number.isFinite(n) || n < 0 || Math.abs(n * 100 - rounded) > 0.00001 || !Number.isSafeInteger(rounded)) throw bad('Invalid currency amount')
    return rounded
  }
  const dueTotal = cents(total), before = cents(previous), received = cents(amount)
  if (!received || received > 9999999999 || before + received > 999999999999) throw bad('Invalid payment amount')
  const applied = Math.min(received, Math.max(0, dueTotal - before))
  const credit = received - applied
  if (credit && allowCredit !== true) throw bad('Confirm the excess amount as patient credit')
  return { paid: (before + received) / 100, applied: applied / 100, credit: credit / 100,
    status: before + received >= dueTotal ? 'PAID' : 'PARTIALLY_PAID' }
}

export function invoicePaymentReversal(total, previous, corrected) {
  const cents = (value) => {
    const n = Number(value), rounded = Math.round(n * 100)
    if (!Number.isFinite(n) || n < 0 || Math.abs(n * 100 - rounded) > 0.00001 || !Number.isSafeInteger(rounded)) throw bad('Invalid currency amount')
    return rounded
  }
  const limit = cents(total), before = cents(previous), after = cents(corrected)
  if (after >= before || before - after > 9999999999) throw bad('Enter a lower paid amount within the supported limit')
  const credit = Math.max(0, before - limit) - Math.max(0, after - limit)
  const reversed = before - after
  return { paid: after / 100, reversed: reversed / 100, credit: credit / 100, applied: (reversed - credit) / 100,
    status: after >= limit ? 'PAID' : after > 0 ? 'PARTIALLY_PAID' : 'UNPAID' }
}
