import { calendarDateIST } from '../pages/clinic/calendarTime.js'

export function groupPatientTimeline(rows, filter = 'All') {
  const groups = new Map()
  for (const row of rows) {
    if (filter !== 'All' && row.kind !== filter) continue
    const day = calendarDateIST(row.date)
    if (!day) continue
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push(row)
  }
  return [...groups.entries()]
}
