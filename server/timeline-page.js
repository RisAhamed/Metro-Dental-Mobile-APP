import { buildPatientTimeline } from './patient-timeline.js'

// Plans contain procedures with their own completion dates. Treat those as
// separate timeline entries when combining them with other source records.
export function mergeTimelinePage(sourceRows, plans, page, kind = null) {
  const planEvents = buildPatientTimeline({ plans }).filter((event) => !kind || kind === 'All' || event.kind === kind)
  const candidates = [
    ...sourceRows.map((row) => ({ date: row.event_date, source: row.source, id: row.id, row })),
    ...planEvents.map((event, index) => ({ date: event.date, source: 'plans', id: event.id, index, event })),
  ]
  const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0
  candidates.sort((a, b) => new Date(b.date) - new Date(a.date) || compareText(a.source, b.source) ||
    compareText(a.id, b.id) || (a.index ?? 0) - (b.index ?? 0))
  const visible = candidates.slice(page.offset, page.offset + page.size)
  return { sources: visible.flatMap((c) => c.row ? [c.row] : []), planEvents: visible.flatMap((c) => c.event ? [c.event] : []),
    hasMore: candidates.length > page.offset + page.size }
}
