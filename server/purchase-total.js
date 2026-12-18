import { bad } from './util.js'

export function purchaseTotal(linesTotal, fullAmount) {
  const amount = fullAmount == null || fullAmount === '' ? Number(linesTotal) : Number(fullAmount)
  const cents = Math.round(amount * 100)
  if (!Number.isFinite(amount) || amount < 0 || cents > 999999999999 || Math.abs(amount * 100 - cents) > 0.000001)
    throw bad('Enter a valid full purchase amount')
  return cents / 100
}
