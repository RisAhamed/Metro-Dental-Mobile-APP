// Translate links stored by the reference application into the mobile app's routes.
export function notificationPath(link) {
  if (typeof link !== 'string') return null
  if (/^\/lab-orders\/[\w-]+$/.test(link)) return '/clinic/operations/lab-orders?order=' + encodeURIComponent(link.split('/').pop())
  if (/^\/portal\/lab\/orders\/[\w-]+$/.test(link)) return '/lab-portal?order=' + encodeURIComponent(link.split('/').pop())
  if (link === '/hr/corrections/review') return '/clinic/attendance?view=corrections&review=1'
  if (link === '/hr/corrections') return '/clinic/attendance?view=corrections&mine=1'
  if (link === '/hr/leaves/review') return '/clinic/leaves?view=review'
  if (link === '/hr/leaves') return '/clinic/leaves'
  if (/^\/clinic\/(?:patients(?:\/[\w-]+)?|operations\/(?:lab-orders|inventory|payroll|reports)|attendance|leaves)$/.test(link)) return link
  return null
}

// Match the notification types emitted by the clinic reference.
const notificationSymbols = {
  REFERRAL_1500: '\u{1F4B0}',
  WEEKLY_ATTENDANCE_500: '\u{1F389}',
  SUNDAY_TASK: '\u2B50',
  LAB_STAGE_COMPLETED: '\u{1F52C}',
  LEAVE_UPDATE: '\u{1F4C5}',
  CORRECTION_UPDATE: '\u2705',
}
export function notificationSymbol(type) {
  return Object.hasOwn(notificationSymbols, type) ? notificationSymbols[type] : '\u{1F4EC}'
}

export function notificationAge(value, now = Date.now()) {
  const timestamp = new Date(value).getTime()
  if (value == null || !Number.isFinite(timestamp)) return ''
  const seconds = (timestamp - now) / 1000
  const magnitude = Math.abs(seconds)
  const units = [['year', 31557600], ['month', 2629800], ['week', 604800],
    ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]]
  const [unit, size] = units.find(([, secondsPerUnit]) => magnitude >= secondsPerUnit) || units.at(-1)
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.trunc(seconds / size), unit)
}
