import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { calendarDateIST } from './calendarTime'

// ---- India dates (the clinics work in IST) ----
export const todayIST = () => calendarDateIST(new Date())
export const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const timeIST = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : '-'
export const dateIST = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : '-'
export const prettyDay = (dateStr) =>
  new Date(`${dateStr}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

export const ROLE_LABELS = {
  SUPER_ADMIN: 'Owner',
  CLINIC_ADMIN: 'Clinic admin',
  GENERAL_DOCTOR: 'Doctor',
  ASSISTANT_DOCTOR: 'Assistant doctor',
  RECEPTIONIST: 'Receptionist',
  LAB_TECHNICIAN: 'Lab technician',
  VENDOR: 'Vendor',
}

export const APPT_LABELS = {
  SCHEDULED: 'Scheduled',
  CONFIRMED: 'Confirmed',
  WAITING: 'Waiting',
  ENGAGED: 'With doctor',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No show',
}
export const APPT_TONE = {
  SCHEDULED: 'blue', CONFIRMED: 'blue', WAITING: 'amber', ENGAGED: 'amber', IN_PROGRESS: 'amber',
  COMPLETED: 'green', CANCELLED: 'gray', NO_SHOW: 'red',
}

const TONES = {
  gray: 'bg-gray-100 text-gray-700',
  blue: 'bg-sky-100 text-sky-800',
  green: 'bg-green-100 text-green-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
}
export function Badge({ tone = 'gray', children }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TONES[tone]}`}>
      {children}
    </span>
  )
}

export function PageHeader({ title, back, action }) {
  const navigate = useNavigate()
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <button type="button" onClick={() => navigate(typeof back === 'string' ? back : -1)} className="-ml-2 flex h-10 w-10 items-center justify-center text-ink-700" aria-label="Back">
            <ChevronLeft size={22} />
          </button>
        )}
        <h1 className="truncate font-serif text-2xl font-semibold">{title}</h1>
      </div>
      {action}
    </div>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-500">{hint}</span>}
    </label>
  )
}

export function Empty({ text }) {
  return <p className="card p-6 text-center text-sm text-ink-500">{text}</p>
}

export function Retry({ message, onRetry }) {
  return (
    <div className="card p-6 text-center">
      <p className="text-sm text-red-700">{message}</p>
      {onRetry && <button onClick={onRetry} className="btn-outline btn-sm mt-3">Try again</button>}
    </div>
  )
}

export const LinkButton = ({ to, children, className = 'btn-primary btn-sm' }) => (
  <Link to={to} className={className}>{children}</Link>
)
