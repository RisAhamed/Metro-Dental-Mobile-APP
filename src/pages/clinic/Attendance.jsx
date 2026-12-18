import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth, HR_ROLES } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry, ROLE_LABELS, addDays, prettyDay, timeIST, todayIST } from './kit'
import AttendanceCorrections from './AttendanceCorrections'
import SundayTasks from './SundayTasks'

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

function ClockAction({ record, date, busy, clock }) {
  if (record.clock_out) return <span className="text-xs text-gray-500">Done</span>
  if (date !== todayIST()) return <span className="text-xs text-gray-500">—</span>
  return <button className={record.clock_in ? 'btn-accent btn-sm' : 'btn-primary btn-sm'} disabled={Boolean(busy)}
    onClick={() => clock(record.user_id, record.clock_in ? 'clock-out' : 'clock-in')}>
    {busy === record.user_id ? 'Saving...' : record.clock_in ? 'Clock out' : 'Clock in'}</button>
}

function Team({ clinicId, clinics }) {
  const { isClinicAdmin } = useAuth()
  const [selectedClinic, setSelectedClinic] = useState(clinicId)
  const [date, setDate] = useState(todayIST())
  const [busy, setBusy] = useState('')
  const { data, loading, error, reload } = useApi('/api/clinic/attendance', { date, clinicId: selectedClinic })
  const clock = async (userId, action) => {
    setBusy(userId)
    try {
      await api.post('/api/clinic/attendance/clock', { clinicId: selectedClinic, targetUserId: userId, action })
      toast.success(action === 'clock-in' ? 'Clocked in' : 'Clocked out')
      reload()
    } catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy('') }
  }
  return (
    <>
      <div className="card mb-4 flex flex-wrap gap-3 p-3">
        <Link className="text-blue-700" to="/clinic/leaves">Leaves</Link>
        <Link className="text-blue-700" to="/clinic/attendance?view=corrections">Corrections</Link>
        {isClinicAdmin && <>
          <Link className="text-blue-700" to={'/clinic/leaves?view=review&clinic=' + encodeURIComponent(selectedClinic)}>Review leaves</Link>
          <Link className="text-blue-700" to={'/clinic/attendance?view=corrections&review=1&clinic=' + encodeURIComponent(selectedClinic)}>Review corrections</Link>
        </>}
        {clinics.length > 1 && <select aria-label="Attendance clinic" className="input max-w-48" value={selectedClinic} onChange={(e) => setSelectedClinic(e.target.value)}>
          {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
        </select>}
      </div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-ink-500">Team</h2>
        <div className="flex items-center gap-1">
          <button className="btn-ghost btn-sm" onClick={() => setDate(addDays(date, -1))}>&lt;</button>
          <input aria-label="Attendance date" className="input max-w-40" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button className="btn-ghost btn-sm" onClick={() => setDate(addDays(date, 1))}>&gt;</button>
        </div>
      </div>
      {loading && !data ? <Spinner label="Loading team..." /> : error ? <Retry message={error} onRetry={reload} /> : !data?.records.length ? (
        <Empty text="No staff found for this clinic." />
      ) : <>
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>
              {['Staff', 'Role', 'Clock in', 'Clock out', 'Hours', 'Status', 'Actions'].map((label) => <th key={label} className="whitespace-nowrap px-4 py-3">{label}</th>)}
            </tr></thead>
            <tbody>{data.records.map((r) => <tr key={r.user_id} className="border-t">
              <td className="px-4 py-3 font-semibold">{r.user_name}</td>
              <td className="px-4 py-3">{ROLE_LABELS[r.user_role] || r.user_role}</td>
              <td className="whitespace-nowrap px-4 py-3">{r.clock_in ? timeIST(r.clock_in) : '—'}</td>
              <td className="whitespace-nowrap px-4 py-3">{r.clock_out ? timeIST(r.clock_out) : '—'}</td>
              <td className="px-4 py-3">{r.hours_worked != null ? r.hours_worked + ' h' : '—'}</td>
              <td className="px-4 py-3"><Badge tone={TONE[r.status]}>{LABEL[r.status] || r.status}</Badge>
                {r.has_correction_request && <span className="ml-1"><Badge tone="blue">Correction</Badge></span>}</td>
              <td className="px-4 py-3"><ClockAction record={r} date={date} busy={busy} clock={clock} /></td>
            </tr>)}</tbody>
          </table>
        </div>
        <ul className="space-y-2 md:hidden">{data.records.map((r) => <li key={r.user_id} className="card space-y-2 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{r.user_name}</p>
            <p className="text-xs text-ink-500">{ROLE_LABELS[r.user_role] || r.user_role}</p></div>
            <Badge tone={TONE[r.status]}>{LABEL[r.status] || r.status}</Badge></div>
          <p className="text-sm">In {r.clock_in ? timeIST(r.clock_in) : '—'} · Out {r.clock_out ? timeIST(r.clock_out) : '—'}
            {r.hours_worked != null && ' · ' + r.hours_worked + ' h'}</p>
          <div className="flex items-center gap-2">{r.has_correction_request && <Badge tone="blue">Correction</Badge>}
            <ClockAction record={r} date={date} busy={busy} clock={clock} /></div>
        </li>)}</ul>
      </>}
    </>
  )
}

export default function Attendance() {
  const { role, isClinicAdmin } = useAuth()
  const canManageTeam = isClinicAdmin || role === 'RECEPTIONIST'
  const { clinicId, clinicName, clinics } = useClinic()
  const [params, setParams] = useSearchParams()
  const requested = params.get('view')
  const view = requested === 'corrections' ? 'corrections' : requested === 'mine' && HR_ROLES.includes(role) ? 'mine' : canManageTeam ? 'team' : 'mine'
  const views = [
    ...(canManageTeam ? [['team', 'Team']] : []),
    ...(HR_ROLES.includes(role) ? [['mine', 'My attendance']] : []),
    ['corrections', 'Corrections'],
  ]
  return (
    <>
      <PageHeader title="Attendance" />
      <div className="mb-4 flex flex-wrap gap-2">{views.map(([key, label]) =>
        <button key={key} className={view === key ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setParams(key === 'team' ? {} : { view: key })}>{label}</button>)}</div>
      {view === 'corrections' ? <AttendanceCorrections initialTab={isClinicAdmin ? 'review' : 'mine'} /> : <>
        {view === 'mine' && HR_ROLES.includes(role) && <MyDay clinicId={clinicId} clinicName={clinicName()} />}
        {view === 'mine' && role === 'ASSISTANT_DOCTOR' && <SundayTasks key={clinicId} clinicId={clinicId} />}
        {view === 'team' && canManageTeam && <Team key={clinicId} clinicId={clinicId} clinics={clinics} />}
      </>}
    </>
  )
}
