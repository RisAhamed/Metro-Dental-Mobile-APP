import { Link } from 'react-router-dom'
import { CalendarDays, Clock, ListChecks, UserPlus, Users, UserCog } from 'lucide-react'
import { useAuth, HR_ROLES } from '../../context/AuthContext'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { PageHeader, Retry, prettyDay, timeIST } from './kit'
import AdminDashboard from './AdminDashboard'

function Stat({ label, value, to, tone = 'text-ink-900' }) {
  const body = (
    <div className="card p-4">
      <p className={`font-serif text-3xl font-semibold ${tone}`}>{value}</p>
      <p className="mt-1 text-xs uppercase tracking-wider text-ink-500">{label}</p>
    </div>
  )
  return to ? <Link to={to}>{body}</Link> : body
}

function Action({ to, icon: Icon, label }) {
  return (
    <Link to={to} className="card flex min-h-20 flex-col items-center justify-center gap-2 p-3 text-center text-sm font-medium text-ink-700 hover:border-primary hover:text-primary">
      <Icon size={22} />
      {label}
    </Link>
  )
}

export default function ClinicHome() {
  const { isSuperAdmin } = useAuth()
  return isSuperAdmin ? <AdminDashboard /> : <StaffDashboard />
}

function StaffDashboard() {
  const { user, role, isClinicAdmin } = useAuth()
  const { clinicId, clinicScope, clinicName, allClinics } = useClinic()
  const { data, loading, error, reload } = useApi('/api/clinic/summary', { clinicId: clinicScope || undefined })

  if (loading && !data) return <Spinner label="Loading today..." />
  if (error && !data) return <Retry message={error} onRetry={reload} />

  const by = data.appointments.byStatus
  const mine = HR_ROLES.includes(role) ? (data.myAttendance || []).find((r) => r.clinic_id === clinicId) : null

  return (
    <>
      <PageHeader title={`Hello, ${(user?.name || '').split(' ')[0] || 'there'}`} />
      <p className="-mt-3 mb-4 text-sm text-ink-500">{allClinics ? 'All clinics' : clinicName()} · {prettyDay(data.date)}</p>

      {HR_ROLES.includes(role) && (
        <Link to="/clinic/attendance" className="card mb-4 flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-sm font-semibold">
              {mine?.clock_out ? 'Day finished' : mine?.clock_in ? `Clocked in at ${timeIST(mine.clock_in)}` : 'You have not clocked in today'}
            </p>
            <p className="text-xs text-ink-500">Tap to open attendance</p>
          </div>
          <Clock size={22} className="text-primary" />
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Visits today" value={data.appointments.total} to="/clinic/appointments" />
        <Stat label="Waiting now" value={by.WAITING || 0} tone="text-amber-700" to="/clinic/appointments" />
        <Stat label="Completed" value={by.COMPLETED || 0} tone="text-green-700" to="/clinic/appointments" />
        {isClinicAdmin ? (
          <Stat label="Staff present" value={data.presentToday ?? 0} to="/clinic/attendance" />
        ) : (
          <Stat label="My pending leave" value={data.myPendingLeaves} to="/clinic/leaves" />
        )}
      </div>

      {isClinicAdmin && data.leavesToReview > 0 && (
        <Link to="/clinic/leaves" className="card mt-3 block border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900">
          {data.leavesToReview} leave request{data.leavesToReview > 1 ? 's' : ''} waiting for your review
        </Link>
      )}

      <h2 className="mb-3 mt-6 text-xs font-medium uppercase tracking-[0.2em] text-ink-500">Quick actions</h2>
      <div className="grid grid-cols-3 gap-3">
        <Action to="/clinic/patients/new" icon={UserPlus} label="New patient" />
        <Action to="/clinic/appointments/new" icon={CalendarDays} label="New visit" />
        <Action to="/clinic/patients" icon={Users} label="Find patient" />
        <Action to="/clinic/lists" icon={ListChecks} label="Lists" />
        {isClinicAdmin && <Action to="/clinic/staff" icon={UserCog} label="Add staff" />}
      </div>

    </>
  )
}
