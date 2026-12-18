import { randomUUID } from 'node:crypto'
import { bad, clean } from './util.js'

// Keep the order and billing ledger on the same cent-based calculation.
export function labCostSummary(stages) {
  const costs = stages.filter((s) => s.price != null && s.price !== '')
    .map((s) => ({ stageId: s.stageId, stageName: s.stageName, cost: Number(s.price) }))
  const total = costs.reduce((sum, s) => sum + Math.round(s.cost * 100), 0) / 100
  if (!Number.isFinite(total) || total > 99999999.99) throw bad('Lab total is too large')
  return { costs, total }
}

export function labDate(value) {
  if (!value) return null
  const day = String(value).slice(0, 10)
  const parsed = new Date(day + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) throw bad('Invalid deadline')
  return day
}
export function labStages(input, previous = []) {
  if (!Array.isArray(input) || !input.length || input.length > 30) throw bad('Add between 1 and 30 stages')
  const seen = new Set()
  const stages = input.map((s) => {
    const name = clean(s.stageName)
    if (!name || name.length > 120) throw bad('Enter a valid stage name')
    const old = s.stageId ? previous.find((p) => p.stageId === s.stageId) : null
    if (s.stageId && (!old || seen.has(s.stageId))) throw bad('Invalid stage')
    const id = old?.stageId || 'stage_' + randomUUID()
    seen.add(id)
    if (old?.status === 'COMPLETED') return old
    const price = s.price == null || s.price === '' ? null : Number(s.price)
    if (price !== null && (!Number.isFinite(price) || price < 0 || price > 99999999.99 || Math.abs(price * 100 - Math.round(price * 100)) > 0.000001)) throw bad('Invalid stage price')
    return { ...old, stageId: id, stageName: name, description: clean(s.description)?.slice(0, 1000) || '',
      deadline: labDate(s.deadline), price: price === null ? null : String(price), templateId: clean(s.templateId) || null, status: 'PENDING' }
  })
  if (previous.some((s) => s.status === 'COMPLETED' && !seen.has(s.stageId))) throw bad('Completed stages cannot be removed')
  return stages
}
