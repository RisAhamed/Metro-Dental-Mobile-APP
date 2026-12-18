import { bad } from './util.js'

export function inventoryDefaults(body) {
  const reorder = Number(body.reorderLevel ?? 10), price = Number(body.unitPrice ?? 0)
  if (!Number.isSafeInteger(reorder) || reorder < 0 || !Number.isFinite(price) || price < 0 || price > 99999999.99 ||
    Math.abs(price * 100 - Math.round(price * 100)) > 0.000001) throw bad('Enter a valid reorder level and unit price')
  return { reorder, price }
}
