import { bad } from './util.js'

export function planStatusFor(procedures, requested, previous = 'DRAFT', explicit = true) {
  const status = requested || previous
  if (!['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'].includes(status)) throw bad('Invalid treatment plan status')
  const allComplete = procedures.length > 0 && procedures.every((line) => line.status === 'COMPLETED')
  const progressed = procedures.some((line) => ['IN_PROGRESS', 'COMPLETED'].includes(line.status))
  if (status === 'COMPLETED' && !allComplete) {
    if (explicit) throw bad('Complete all procedures before marking the plan completed')
  }
  if (!explicit && allComplete) return 'COMPLETED'
  if (!explicit && status === 'DRAFT' && progressed) return 'ACTIVE'
  return status
}
