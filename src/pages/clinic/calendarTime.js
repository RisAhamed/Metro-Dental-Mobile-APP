// Keep the reference's 07:00–21:00 grid, while showing bookings outside those hours.
export function calendarDateIST(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function nextCalendarSlot(now = new Date()) {
  const slot = new Date(Math.ceil(now.getTime() / 1_800_000) * 1_800_000)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(slot)
  return { date: calendarDateIST(slot), time }
}

export function validCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const date = new Date(value + 'T12:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function compactCalendarDay(day) {
  if (!validCalendarDate(day)) return ''
  const date = new Date(day + 'T12:00:00Z')
  return `${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][date.getUTCDay()]} ${date.getUTCDate()}`
}

export function calendarSlots(appointments, localParts) {
  let first = 14, last = 42
  for (const appointment of appointments) {
    const { hour, minute } = localParts(appointment.appointment_date)
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue
    const slot = hour * 2 + Math.floor(minute / 30)
    first = Math.min(first, slot)
    const end = Math.min(48, Math.ceil((hour * 60 + minute + (Number(appointment.duration_minutes) || 30)) / 30))
    last = Math.max(last, slot + 1, end)
  }
  return Array.from({ length: last - first }, (_, index) => first + index)
}

// Allocate overlapping events to separate columns within each connected group.
export function calendarDayLayout(appointments, day, firstSlot, localParts) {
  const events = appointments.flatMap((appointment) => {
    const { day: eventDay, hour, minute } = localParts(appointment.appointment_date)
    if (eventDay !== day || !Number.isFinite(hour) || !Number.isFinite(minute)) return []
    const start = hour * 60 + minute
    const duration = Math.max(1, Number(appointment.duration_minutes) || 30)
    const end = Math.min(1440, start + Math.max(duration, 18))
    return [{ appointment, start, end }]
  }).sort((a, b) => a.start - b.start || b.end - a.end)
  const result = []
  let group = [], ends = [], groupEnd = -1
  const flush = () => {
    for (const event of group) result.push({ ...event, lanes: ends.length,
      top: (event.start - firstSlot * 30) / 30 * 40, height: (event.end - event.start) / 30 * 40 })
    group = []; ends = []; groupEnd = -1
  }
  for (const event of events) {
    if (group.length && event.start >= groupEnd) flush()
    let lane = ends.findIndex((end) => end <= event.start)
    if (lane < 0) lane = ends.length
    ends[lane] = event.end
    groupEnd = Math.max(groupEnd, event.end)
    group.push({ ...event, lane })
  }
  flush()
  return result
}

// The reference month grid includes the adjoining weeks, starting on Sunday.
export function calendarMonthDays(day) {
  const first = new Date(day.slice(0, 7) + '-01T12:00:00Z')
  first.setUTCDate(first.getUTCDate() - first.getUTCDay())
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(first)
    date.setUTCDate(date.getUTCDate() + i)
    return date.toISOString().slice(0, 10)
  })
}

export function calendarCategoryColor(value) {
  if (/^#[\da-f]{6}$/i.test(value || '')) return value
  return ({ 'bg-blue-500': '#3b82f6', 'bg-green-500': '#22c55e', 'bg-yellow-500': '#eab308',
    'bg-emerald-700': '#047857', 'bg-red-500': '#ef4444', 'bg-gray-400': '#9ca3af' })[value] || '#3b82f6'
}
