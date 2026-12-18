export function labOrderStats(orders) {
  const byStatus = {}, types = new Map(), labs = new Map()
  let totalCents = 0, paidCents = 0, outstandingCents = 0, hours = 0, completed = 0
  const group = (map, name, cents) => {
    const entry = map.get(name) || { name, count: 0, cents: 0 }
    entry.count++; entry.cents += cents; map.set(name, entry)
  }
  for (const order of orders) {
    const cents = Math.round((Number(order.total) || 0) * 100)
    totalCents += cents
    const paid = Math.round((Number(order.paid) || 0) * 100)
    paidCents += paid
    outstandingCents += Math.max(0, cents - paid)
    byStatus[order.status] = (byStatus[order.status] || 0) + 1
    group(types, order.work_type || 'Unspecified', cents)
    group(labs, order.lab_name || order.lab_id || 'Unspecified', cents)
    const created = new Date(order.created_at || order.order_date).getTime()
    for (const stage of order.stages || []) {
      const ended = new Date(stage.completedAt).getTime()
      if (stage.status === 'COMPLETED' && stage.completedAt && Number.isFinite(created) && Number.isFinite(ended) && ended >= created) {
        hours += (ended - created) / 3600000; completed++
      }
    }
  }
  const top = (map) => [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 5).map(({ name, count, cents }) => ({ name, count, total: cents / 100 }))
  return { count: orders.length, total: totalCents / 100, paid: paidCents / 100, outstanding: outstandingCents / 100, byStatus, byWorkType: top(types), byLab: top(labs),
    avgStageCompletionHours: completed ? hours / completed : null }
}
