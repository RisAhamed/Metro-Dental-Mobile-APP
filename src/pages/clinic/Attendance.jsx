import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth, HR_ROLES } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry, ROLE_LABELS, addDays, prettyDay, timeIST, todayIST } from './kit'
import AttendanceCorrections from './AttendanceCorrections'

const TONE = { PRESENT: 'green', HALF_DAY: 'amber', ON_LEAVE: 'blue', ABSENT: 'red' }
const LABEL = { PRESENT: 'Present', HALF_DAY: 'Half day', ON_LEAVE: 'On leave', ABSENT: 'Absent' }

function MyDay({ clinicId, clinicName }) {
  const [busy, setBusy] = useState(false)
  const { data, loading, error, reload } = useApi('/api/clinic/attendance/today')
  if (loading && !data) return <Spinner label="Loading..." />
  if (error && !data) return <Retry message={error} onRetry={reload} />

  const rec = data.records.find((r) => r.clinic_id === clinicId)
  const clock = async (action) => {
    setBusy(true)
    try {
      await api.post('/api/clinic/attendance/clock', { action, clinicId })
      toast.success(action === 'clock-in' ? 'Clocked in' : 'Clocked out')
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card mb-6 p-5 text-center">
      <p className="text-xs uppercase tracking-wider text-ink-500">{clinicName} · {prettyDay(data.dateString)}</p>
      <p className="mt-3 text-sm">
        {rec?.clock_in ? <>In <b>{timeIST(rec.clock_in)}</b>{rec.clock_out ? <> · Out <b>{timeIST(rec.clock_out)}</b> · {rec.hours_worked} h</> : null}</> : 'Not clocked in yet'}
      </p>
      <div className="mt-4">
        {!rec?.clock_in && <button className="btn-primary w-full" disabled={busy} onClick={() => clock('clock-in')}>{busy ? '...' : 'Clock in'}</button>}
        {rec?.clock_in && !rec.clock_out && <button className="btn-accent w-full" disabled={busy} onClick={() => clock('clock-out')}>{busy ? '...' : 'Clock out'}</button>}
        {rec?.clock_out && <Badge tone="green">Day finished</Badge>}
      </div>
    </div>
  )
}

function Team({ clinicId }) {
  const [date, setDate] = useState(todayIST())
  const { data, loading, error, reload } = useApi('/api/clinic/attendance', { date, clinicId })
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-ink-500">Team</h2>
        <div className="flex items-center gap-1">
          <button className="btn-ghost btn-sm" onClick={() => setDate(addDays(date, -1))}>&lt;</button>
          <span className="text-sm font-medium">{date === todayIST() ? 'Today' : prettyDay(date)}</span>
          <button className="btn-ghost btn-sm" onClick={() => setDate(addDays(date, 1))}>&gt;</button>
        </div>
      </div>
      {loading && !data ? <Spinner label="Loading team..." /> : error && !data ? <Retry message={error} onRetry={reload} /> : data.records.length === 0 ? (
        <Empty text="No attendance recorded for this day." />
      ) : (
        <ul className="space-y-2">
          {data.records.map((r) => (
            <li key={r.record_id} className="card flex items-center justify-between gap-3 p-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{r.user_name}</p>
                <p className="truncate text-xs text-ink-500">
                  {ROLE_LABELS[r.user_role] || r.user_role}{r.clock_in ? ` · ${timeIST(r.clock_in)}${r.clock_out ? ` - ${timeIST(r.clock_out)}` : ''}` : ''}
                </p>
              </div>
              <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default function Attendance() {
  const { role, isClinicAdmin } = useAuth()
  const { clinicId, clinicName } = useClinic()
  const [view, setView] = useState('attendance')
  return (
    <>
      <PageHeader title="Attendance" />
      <div className="mb-4 flex gap-2">{[['attendance', 'Attendance'], ['corrections', 'Corrections']].map(([key, label]) =>
        <button key={key} className={view === key ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setView(key)}>{label}</button>)}</div>
      {view === 'corrections' ? <AttendanceCorrections /> : <>
        {HR_ROLES.includes(role) && <MyDay clinicId={clinicId} clinicName={clinicName()} />}
        {isClinicAdmin && <Team clinicId={clinicId} />}
      </>}
    </>
  )
}
