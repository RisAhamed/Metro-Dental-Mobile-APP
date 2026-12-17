import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { APPT_LABELS, APPT_TONE, Badge, Empty, PageHeader, Retry, addDays, prettyDay, timeIST, todayIST } from './kit'

// the next step of a visit, one tap
const NEXT = {
  SCHEDULED: ['WAITING', 'Check in'],
  CONFIRMED: ['WAITING', 'Check in'],
  WAITING: ['ENGAGED', 'With doctor'],
  ENGAGED: ['IN_PROGRESS', 'Start'],
  IN_PROGRESS: ['COMPLETED', 'Complete'],
}
const CAN_CLOSE = ['SCHEDULED', 'CONFIRMED', 'WAITING']

export default function Appointments() {
  const { clinicId, clinicScope, clinicName, allClinics } = useClinic()
  const [date, setDate] = useState(todayIST())
  const [view, setView] = useState('week')
  const [doctorId, setDoctorId] = useState('')
  const doctors = useApi('/api/clinic/doctors', { clinicId: clinicScope || undefined })
  const [rangeAppointments, setRangeAppointments] = useState([])
  const [rangeLoading, setRangeLoading] = useState(false)
  const [rangeError, setRangeError] = useState('')
  const [rangeRefresh, setRangeRefresh] = useState(0)
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState('')
  const { data, loading, error, reload } = useApi('/api/clinic/appointments', { date, clinicId: clinicScope || undefined })

  const rangeDates = useMemo(() => {
    if (view === 'day') return [date]
    const count = view === 'week' ? 7 : 30
    const startOffset = view === 'week' ? 0 : -14
    return Array.from({ length: count }, (_, index) => addDays(date, startOffset + index))
  }, [date, view])

  useEffect(() => {
    if (!clinicId || view === 'day') return undefined
    let cancelled = false
    setRangeLoading(true)
    setRangeError('')
    Promise.all(rangeDates.map((day) => api.get('/api/clinic/appointments', { params: { date: day, clinicId: clinicScope || undefined } })))
      .then((responses) => {
        if (!cancelled) setRangeAppointments(responses.flatMap((response) => response.data.appointments || []))
      })
      .catch((e) => {
        if (!cancelled) setRangeError(errorMessage(e))
      })
      .finally(() => {
        if (!cancelled) setRangeLoading(false)
      })
    return () => { cancelled = true }
  }, [clinicScope, rangeDates, view, rangeRefresh])

  const appointments = (view === 'day' ? (data?.appointments || []) : rangeAppointments).filter((item) => !doctorId || item.doctor_id === doctorId)
  const stats = useMemo(() => appointments.reduce((result, appointment) => {
    result.total += 1
    result[appointment.status] = (result[appointment.status] || 0) + 1
    return result
  }, { total: 0 }), [appointments])

  const setStatus = async (id, status) => {
    setBusy(id)
    try {
      await api.put(`/api/clinic/appointments/${id}/status`, { status })
      if (view === 'day') reload()
      else setRangeAppointments((items) => items.map((item) => item.appointment_id === id ? { ...item, status } : item))
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <PageHeader title="Calendar" action={<Link to="/clinic/appointments/new" className="btn-primary btn-sm"><Plus size={14} /> Book appointment</Link>} />
      <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-start">
      <aside className="card p-3 lg:w-52 lg:shrink-0">
        <h2 className="mb-3 font-semibold">Doctors</h2>
        <button className={`mb-1 block w-full rounded-md px-3 py-2 text-left text-sm ${!doctorId ? 'bg-blue-50 text-blue-700' : ''}`} onClick={() => setDoctorId('')}>All doctors</button>
        {(doctors.data || []).map((doctor) => <button key={doctor.id} onClick={() => setDoctorId(doctor.id)} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${doctorId === doctor.id ? 'bg-blue-50 text-blue-700' : ''}`}>{doctor.name}</button>)}
      </aside>
      <section className="min-w-0 flex-1">
      <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-2">
        <button onClick={() => setDate(addDays(date, view === 'week' ? -7 : view === 'month' ? -30 : -1))} className="flex h-11 w-11 items-center justify-center" aria-label="Previous period"><ChevronLeft size={20} /></button>
        <div className="text-center">
          <p className="text-sm font-semibold">{view === 'day' ? (date === todayIST() ? 'Today' : prettyDay(date)) : `${prettyDay(rangeDates[0])} – ${prettyDay(rangeDates[rangeDates.length - 1])}`}</p>
          <p className="text-[11px] text-ink-500">{allClinics ? 'All clinics' : clinicName()}</p>
        </div>
        <button onClick={() => setDate(addDays(date, view === 'week' ? 7 : view === 'month' ? 30 : 1))} className="flex h-11 w-11 items-center justify-center" aria-label="Next period"><ChevronRight size={20} /></button>
        <div className="flex w-full justify-center gap-1 border-t border-border pt-2 sm:w-auto sm:border-0 sm:pt-0">
          {['day', 'week', 'month'].map((option) => <button key={option} onClick={() => setView(option)} className={`rounded px-3 py-1.5 text-xs font-semibold capitalize ${view === option ? 'bg-primary text-white' : 'bg-secondary text-ink-500'}`}>{option}</button>)}
        </div>
        <button className="btn-outline btn-sm" onClick={() => setDate(todayIST())}>Today</button>
      </div>
      {view !== 'day' && !rangeLoading && !rangeError && <div className="card mb-4 overflow-auto">
        <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `64px repeat(${rangeDates.length}, minmax(80px, 1fr))` }}>
          <div className="border-b p-2" />{rangeDates.map((day) => <button key={day} className="border-b border-l p-2 text-sm text-blue-700" onClick={() => { setDate(day); setView('day') }}>{prettyDay(day)}</button>)}
          {Array.from({ length: 13 }, (_, i) => i + 7).map((hour) => <div key={hour} className="contents">
            <div className="border-b p-2 text-xs text-gray-500">{hour % 12 || 12} {hour < 12 ? 'AM' : 'PM'}</div>
            {rangeDates.map((day) => <div key={day} className="min-h-14 border-b border-l p-1">
              {appointments.filter((a) => {
                const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(a.appointment_date))
                const part = (type) => parts.find((p) => p.type === type)?.value
                return `${part('year')}-${part('month')}-${part('day')}` === day && Number(part('hour')) === hour
              }).map((a) => <button key={a.appointment_id} onClick={() => setSelected(a)} className="mb-1 block w-full rounded bg-blue-50 p-1 text-left text-xs text-blue-800">{timeIST(a.appointment_date)} {a.patient_name}</button>)}
            </div>)}
          </div>)}
        </div>
      </div>}

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Total', stats.total, ''], ['Waiting', stats.WAITING || 0, 'text-amber-700'], ['In progress', stats.IN_PROGRESS || 0, 'text-blue-700'], ['Completed', stats.COMPLETED || 0, 'text-green-700']].map(([label, value, tone]) => <div key={label} className="card p-3"><p className="text-xs text-ink-500">{label}</p><p className={`mt-1 text-xl font-semibold ${tone}`}>{value}</p></div>)}
      </div>

      {(view === 'day' ? loading && !data : rangeLoading) ? <Spinner label="Loading calendar..." /> : (view === 'day' ? error && !data : rangeError) ? <Retry message={view === 'day' ? error : rangeError} onRetry={view === 'day' ? reload : () => setRangeRefresh((value) => value + 1)} /> : appointments.length === 0 ? (
        <Empty text={view === 'day' ? 'No visits on this day.' : 'No visits in this period.'} />
      ) : (
        <ul className="space-y-3">
          {appointments.map((a) => {
            const next = NEXT[a.status]
            return (
              <li key={`${a.appointment_id}-${a.appointment_date}`} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{view !== 'day' ? `${prettyDay(a.appointment_date.slice(0, 10))} · ` : ''}{timeIST(a.appointment_date)}{a.token_number ? ` · ${a.token_number}` : ''}{a.is_walk_in ? ' · walk-in' : ''}</p>
                    <Link to={`/clinic/patients/${a.patient_id}`} className="block truncate text-base font-semibold text-primary">{a.patient_name}</Link>
                    <p className="truncate text-xs text-ink-500">{a.doctor_name}{a.planned_procedures ? ` · ${a.planned_procedures}` : ''}</p>
                  </div>
                  <button type="button" onClick={() => setSelected(a)}><Badge tone={APPT_TONE[a.status]}>{APPT_LABELS[a.status]}</Badge></button>
                </div>
                {(next || CAN_CLOSE.includes(a.status)) && (
                  <div className="mt-3 flex items-center gap-2">
                    {next && (
                      <button disabled={busy === a.appointment_id} onClick={() => setStatus(a.appointment_id, next[0])} className="btn-primary btn-sm flex-1">
                        {busy === a.appointment_id ? '...' : next[1]}
                      </button>
                    )}
                    {CAN_CLOSE.includes(a.status) && (
                      <>
                        <button disabled={busy === a.appointment_id} onClick={() => setStatus(a.appointment_id, 'NO_SHOW')} className="btn-outline btn-sm">No show</button>
                        <button disabled={busy === a.appointment_id} onClick={() => setStatus(a.appointment_id, 'CANCELLED')} className="btn-outline btn-sm">Cancel</button>
                      </>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {selected && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-3 sm:items-center" onClick={() => setSelected(null)}>
        <div className="card w-full max-w-md p-5" onClick={(event) => event.stopPropagation()}>
          <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-ink-500">Appointment details</p><h2 className="text-xl font-semibold">{selected.patient_name}</h2></div><Badge tone={APPT_TONE[selected.status]}>{APPT_LABELS[selected.status]}</Badge></div>
          <div className="space-y-2 text-sm"><p><span className="text-ink-500">When:</span> {prettyDay(selected.appointment_date.slice(0, 10))} · {timeIST(selected.appointment_date)}</p><p><span className="text-ink-500">Doctor:</span> {selected.doctor_name}</p>{selected.planned_procedures && <p><span className="text-ink-500">Planned procedures:</span> {selected.planned_procedures}</p>}{selected.is_walk_in && <p><span className="text-ink-500">Type:</span> Walk-in</p>}</div>
          <div className="mt-5 flex gap-2"><Link className="btn-primary btn-sm flex-1 justify-center" to={`/clinic/patients/${selected.patient_id}`}>Open patient</Link><button className="btn-outline btn-sm" onClick={() => setSelected(null)}>Close</button></div>
        </div>
      </div>}
      </section>
      <aside className="card p-4 lg:w-56 lg:shrink-0">
        <h2 className="mb-3 font-semibold">Today's schedule</h2>
        <Link className="btn-primary mb-4 w-full" to="/clinic/appointments/new?walkIn=1"><Plus size={15} /> Walk-in</Link>
        <p className="text-sm text-gray-500">Select a calendar entry to view its details.</p>
      </aside>
      </div>
    </>
  )
}
