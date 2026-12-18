import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import AppointmentNew from './AppointmentNew'
import ReminderModal from './ReminderModal'
import { calendarSlots, calendarMonthDays, calendarCategoryColor, calendarDayLayout, validCalendarDate, compactCalendarDay } from './calendarTime'
import { APPOINTMENT_STATUS_OPTIONS, appointmentQuickActions } from './appointmentActions'
import { APPT_LABELS, APPT_TONE, Badge, PageHeader, Retry, addDays, dateIST, prettyDay, timeIST, todayIST } from './kit'

const CAN_CLOSE = ['SCHEDULED', 'CONFIRMED', 'WAITING']
function CalendarDialog({ label, onClose, children, panelClass }) {
  const panel = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    const element = panel.current
    element.focus()
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close.current()
      }
      if (event.key !== 'Tab') return
      const items = [...element.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
        .filter((item) => item.getClientRects().length > 0)
      if (!items.length) { event.preventDefault(); return }
      if (event.shiftKey && (document.activeElement === items[0] || document.activeElement === element)) {
        event.preventDefault(); items.at(-1).focus()
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault(); items[0].focus()
      }
    }
    element.addEventListener('keydown', handleKey)
    return () => {
      element.removeEventListener('keydown', handleKey)
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={onClose}>
    <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
      className={panelClass + " max-h-[90dvh] overflow-y-auto"} onClick={(event) => event.stopPropagation()}>
      {children}
    </div>
  </div>
}
function BookingDialog({ modal, date, clinicId, onClose, children }) {
  const [tab, setTab] = useState(modal === 'reminder' ? 'reminder' : 'appointment')
  return <>
    {modal !== 'edit' && <div className="mb-3 flex gap-1 border-b" role="tablist" aria-label="Calendar entry">
      {['appointment', 'reminder'].map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item}
        className={`px-4 py-2 text-sm capitalize ${tab === item ? 'border-b-2 border-blue-600 font-semibold text-blue-700' : 'text-gray-600'}`}
        onClick={() => setTab(item)}>{item}</button>)}
    </div>}
    <div hidden={tab !== 'appointment'}>{children}</div>
    {tab === 'reminder' && <ReminderModal date={date} initialClinicId={clinicId} onClose={onClose} />}
  </>
}
function AppointmentPatientSummary({ patientId }) {
  const [showBalance, setShowBalance] = useState(false)
  const patient = useApi('/api/clinic/patients/' + encodeURIComponent(patientId))
  return <div className="mt-2 space-y-1 text-sm">
    <p className="text-gray-500">{patientId}</p>
    {patient.loading ? <p className="text-gray-500">Loading patient details...</p> : patient.error ?
      <button className="text-blue-700" onClick={patient.reload}>Retry patient details</button> : patient.data && <>
        {(patient.data.gender || patient.data.age != null) && <p className="text-gray-600">{[patient.data.gender, patient.data.age != null ? `${patient.data.age} years` : ''].filter(Boolean).join(' · ')}</p>}
        {patient.data.primary_phone && <p>{patient.data.primary_phone}</p>}
        {patient.data.email && <p className="break-words">{patient.data.email}</p>}
        {showBalance ? <div><p>Outstanding balance · <strong>₹{Number(patient.data.total_due || 0).toLocaleString('en-IN')}</strong></p>
          {Number(patient.data.advance_balance || 0) > 0 && <p>Advance balance · ₹{Number(patient.data.advance_balance).toLocaleString('en-IN')}</p>}</div> :
          <button className="text-blue-700" onClick={() => setShowBalance(true)}>Show balance</button>}
      </>}
  </div>
}
function CalendarPanel({ wide, open, side, title, onClose, children }) {
  const drawer = useRef(null)
  useEffect(() => {
    if (!open || wide || !drawer.current) return
    const previous = document.activeElement
    const panel = drawer.current
    const focusable = () => [...panel.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
    focusable()[0]?.focus()
    const trap = (e) => {
      if (e.key !== 'Tab') return
      const items = focusable()
      if (!items.length) { e.preventDefault(); return }
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1).focus() }
      else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus() }
    }
    panel.addEventListener('keydown', trap)
    return () => { panel.removeEventListener('keydown', trap); if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [open, wide])
  if (!open) return null
  if (wide) return <aside className={`calendar-${side} card overflow-y-auto p-3`}>{children}</aside>
  return <div className="fixed inset-0 z-40 flex bg-black/40" onClick={onClose}>
    <aside ref={drawer} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
      className={`flex h-full w-[min(20rem,90vw)] flex-col overflow-y-auto bg-white p-4 shadow-xl ${side === 'schedule' ? 'ml-auto' : ''}`}>
      <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>
        <button className="btn-outline btn-sm" onClick={onClose}>Close</button></div>
      {children}
    </aside>
  </div>
}
const monthStart = (day) => day.slice(0, 8) + '01'
const shiftMonth = (day, offset) => {
  const date = new Date(monthStart(day) + 'T12:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 10)
}
const localParts = (value) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value))
  const part = (type) => parts.find((p) => p.type === type)?.value
  const minute = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', minute: '2-digit' }).format(new Date(value)))
  return { day: `${part('year')}-${part('month')}-${part('day')}`, hour: Number(part('hour')), minute }
}

export default function Appointments() {
  const { canClinical } = useAuth()
  const { clinicId, clinicScope: selectedClinicScope, clinicName, clinics, visibleClinics } = useClinic()
  const canWriteClinic = (id) => clinics.some((clinic) => clinic.clinicId === id)
  const [params] = useSearchParams()
  const [clinicScope, setCalendarClinic] = useState(() => visibleClinics.some((c) => c.clinicId === params.get('clinic')) ? params.get('clinic') : '')
  const previousClinicScope = useRef(selectedClinicScope)
  useEffect(() => {
    if (previousClinicScope.current !== selectedClinicScope) {
      previousClinicScope.current = selectedClinicScope
      setCalendarClinic(selectedClinicScope)
    }
  }, [selectedClinicScope])
  const requestedDate = params.get('date')
  const [date, setDate] = useState(() => validCalendarDate(requestedDate) ? requestedDate : todayIST())
  const [scheduleDate, setScheduleDate] = useState(date)
  const [view, setView] = useState(() => params.get('appointment') || window.matchMedia('(max-width: 767px)').matches ? 'day' : 'week')
  const [doctorId, setDoctorId] = useState('')
  const [scheduleFilter, setScheduleFilter] = useState('all')
  const [statusMenu, setStatusMenu] = useState('')
  const [wideLayout, setWideLayout] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const [showDoctors, setShowDoctors] = useState(true)
  const [mobilePanel, setMobilePanel] = useState('')
  const [showCalendarOptions, setShowCalendarOptions] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)')
    const changed = () => { setWideLayout(media.matches); setMobilePanel('') }
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }, [])
  useEffect(() => {
    if (!mobilePanel) return
    const close = (e) => { if (e.key === 'Escape') setMobilePanel('') }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [mobilePanel])
  const [now, setNow] = useState(() => new Date())
  const grid = useRef(null)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const doctors = useApi('/api/clinic/doctors', { clinicId: clinicScope || undefined })
  const referralSources = useApi('/api/clinic/lists/referral-sources')
  const referralSubtypes = useApi('/api/clinic/lists/referral-subtypes')
  const [rangeAppointments, setRangeAppointments] = useState([])
  const [rangeLoading, setRangeLoading] = useState(false)
  const [rangeError, setRangeError] = useState('')
  const [rangeRefresh, setRangeRefresh] = useState(0)
  const [selected, setSelected] = useState(null)
  const openedAppointment = useRef('')
  const appliedClinic = useRef('')
  const [modal, setModal] = useState('')
  const [slot, setSlot] = useState(null)
  const [editing, setEditing] = useState(null)
  const openModal = (type) => { setSlot(null); setEditing(null); setModal(type) }
  const [reminders, setReminders] = useState([])
  const [reminderPage, setReminderPage] = useState(1)
  const [reminderTotal, setReminderTotal] = useState(0)
  const [reminderError, setReminderError] = useState('')
  const [busy, setBusy] = useState('')
  const { data, loading, error, reload } = useApi('/api/clinic/appointments', { date, clinicId: clinicScope || undefined })
  const schedule = useApi('/api/clinic/appointments', { date: scheduleDate, clinicId: clinicScope || undefined })
  useEffect(() => {
    const requested = params.get('clinic')
    if (!requested || appliedClinic.current === requested || !visibleClinics.some((clinic) => clinic.clinicId === requested)) return
    appliedClinic.current = requested
    setCalendarClinic(requested)
  }, [params, visibleClinics])
  useEffect(() => {
    const target = params.get('appointment')
    if (!target || openedAppointment.current === target || !data?.appointments) return
    const appointment = data.appointments.find((item) => item.appointment_id === target)
    if (appointment) { openedAppointment.current = target; setSelected(appointment) }
  }, [params, data])
  useEffect(() => { setScheduleDate(date) }, [date])
  useEffect(() => { setDoctorId('') }, [clinicScope])

  const rangeDates = useMemo(() => {
    if (view === 'day') return [date]
    if (view === 'week') {
      return Array.from({ length: 7 }, (_, index) => addDays(date, index))
    }
    return calendarMonthDays(date)
  }, [date, view])

  useEffect(() => { setReminderPage(1) }, [clinicScope, doctorId])
  useEffect(() => {
    if (!clinicId) return undefined
    let cancelled = false
    setReminderError('')
    api.get('/api/clinic/reminders', { params: { scope: 'sidebar', page: reminderPage, clinicId: clinicScope || undefined, doctorId: doctorId || undefined } })
      .then(({ data: result }) => {
        if (cancelled) return
        if (!result.reminders?.length && reminderPage > 1) { setReminderPage((page) => page - 1); return }
        setReminders(result.reminders || []); setReminderTotal(result.total || 0)
      })
      .catch((e) => { if (!cancelled) { setReminders([]); setReminderTotal(0); setReminderError(errorMessage(e)) } })
    return () => { cancelled = true }
  }, [clinicId, clinicScope, doctorId, reminderPage, rangeRefresh])

  useEffect(() => {
    if (!clinicId || view === 'day') {
      setRangeLoading(false)
      setRangeError('')
      return undefined
    }
    let cancelled = false
    setRangeLoading(true)
    setRangeError('')
    api.get('/api/clinic/appointments', { params: { date: rangeDates[0], endDate: rangeDates[rangeDates.length - 1], clinicId: clinicScope || undefined } })
      .then((response) => {
        if (!cancelled) setRangeAppointments(response.data.appointments || [])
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
  const slots = calendarSlots(appointments, localParts)
  const current = localParts(now)
  const referralLabel = (appointment) => {
    const source = referralSources.data?.items?.find((item) => item.id === appointment.referral_source_id)
    const detail = referralSubtypes.data?.items?.find((item) => item.id === appointment.referral_sub_type)
      || doctors.data?.find((item) => item.id === appointment.referral_sub_type)
    return [source?.name || appointment.referral_source_id, detail?.name || appointment.referral_sub_type].filter(Boolean).join(' · ')
  }
  useEffect(() => {
    if (grid.current) grid.current.scrollTop = 0
  }, [date, view])
  const daily = (schedule.data?.appointments || []).filter((item) => !doctorId || item.doctor_id === doctorId)
  const scheduleGroups = [
    ['all', 'All', daily.length],
    ['online', 'Online', daily.filter((a) => !a.is_walk_in).length],
    ['offline', 'Offline', daily.filter((a) => a.is_walk_in).length],
  ]
  const scheduleRows = daily.filter((a) => scheduleFilter === 'all' ||
    (scheduleFilter === 'online' && !a.is_walk_in) || (scheduleFilter === 'offline' && a.is_walk_in))
  const setStatus = async (id, status) => {
    setBusy(id)
    try {
      await api.put(`/api/clinic/appointments/${id}/status`, { status })
      schedule.reload()
      if (view === 'day') reload()
      else setRangeAppointments((items) => items.map((item) => item.appointment_id === id ? { ...item, status } : item))
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="calendar-page">
      <PageHeader title="Calendar" action={<div className="flex flex-wrap gap-2">
        <button onClick={() => openModal('reminder')} className="btn-outline btn-sm"><Plus size={14} /> Reminder</button>
        <button onClick={() => openModal('walkin')} className="btn-outline btn-sm"><Plus size={14} /> Walk-in</button>
        <button onClick={() => openModal('booking')} className="btn-primary btn-sm"><Plus size={14} /> Book appointment</button>
      </div>} />
      <div className="calendar-workspace mb-4 flex min-h-0 flex-col gap-3 lg:flex-row">
      <CalendarPanel wide={wideLayout} open={wideLayout ? showDoctors : mobilePanel === 'doctors'} side="side" title="Doctors and reminders" onClose={() => setMobilePanel('')}>
        <h2 className="mb-3 font-semibold">Doctors</h2>
        <button className={`mb-1 block w-full rounded-md px-3 py-2 text-left text-sm ${!doctorId ? 'bg-blue-50 text-blue-700' : ''}`} onClick={() => { setDoctorId(''); setMobilePanel('') }}>All doctors</button>
        {(doctors.data || []).map((doctor) => <button key={doctor.id} onClick={() => { setDoctorId(doctor.id); setMobilePanel('') }} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${doctorId === doctor.id ? 'bg-blue-50 text-blue-700' : ''}`}>{doctor.name}</button>)}
        <h3 className="mb-2 mt-5 font-semibold">Reminders</h3>
        {reminderError ? <p className="text-xs text-red-700">{reminderError}</p> : reminders.length ? reminders.map((r) => <div key={r.reminder_id} className="mb-2 rounded border border-amber-200 bg-amber-50 p-2 text-xs">
          <strong>{r.title}</strong><p>{dateIST(r.start_date)} · {r.is_all_day ? 'All day' : timeIST(r.start_date)}</p>
          <p>{r.doctor_name || 'All doctors'} · {clinicName(r.clinic_id)}</p>
          {canWriteClinic(r.clinic_id) && <button className="text-red-700" onClick={async () => {
            if (!window.confirm('Delete this reminder?')) return
            try { await api.delete('/api/clinic/reminders/' + r.reminder_id); setRangeRefresh((n) => n + 1) } catch (e) { toast.error(errorMessage(e)) }
          }}>Delete</button>}
        </div>) : <p className="text-xs text-gray-500">No reminders</p>}
        {reminderTotal > 10 && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <button className="text-blue-700 disabled:text-gray-400" disabled={reminderPage <= 1} onClick={() => setReminderPage((p) => p - 1)}>Previous</button>
          <span>{reminderPage} / {Math.ceil(reminderTotal / 10)}</span>
          <button className="text-blue-700 disabled:text-gray-400" disabled={reminderPage * 10 >= reminderTotal} onClick={() => setReminderPage((p) => p + 1)}>Next</button>
        </div>}
      </CalendarPanel>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="calendar-toolbar card mb-2 p-2">
        <div className="calendar-toolbar-navigation">
        {wideLayout ? <button className="btn-outline btn-sm" onClick={() => setShowDoctors((v) => !v)} aria-label={showDoctors ? 'Hide doctors panel' : 'Show doctors panel'}>{showDoctors ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}</button> :
          <div className="flex w-full gap-2"><button className="btn-outline btn-sm" onClick={() => setMobilePanel('doctors')}>Doctors &amp; reminders</button>
            <button className="btn-outline btn-sm" onClick={() => setMobilePanel('schedule')}>Daily schedule</button></div>}
        <button onClick={() => setDate(view === 'month' ? shiftMonth(date, -1) : addDays(date, view === 'week' ? -7 : -1))} className="flex h-11 w-11 items-center justify-center" aria-label="Previous period"><ChevronLeft size={20} /></button>
        <div className="text-center">
          <p className="text-sm font-semibold">{view === 'day' ? (date === todayIST() ? 'Today' : prettyDay(date)) : `${prettyDay(rangeDates[0])} – ${prettyDay(rangeDates[rangeDates.length - 1])}`}</p>
          <p className="text-[11px] text-ink-500">{clinicScope ? clinicName(clinicScope) : 'All clinics'}</p>
        </div>
        <button onClick={() => setDate(view === 'month' ? shiftMonth(date, 1) : addDays(date, view === 'week' ? 7 : 1))} className="flex h-11 w-11 items-center justify-center" aria-label="Next period"><ChevronRight size={20} /></button>
        </div>
        <div className="calendar-view-switch flex justify-center gap-1">
          {['day', 'week', 'month'].map((option) => <button key={option} onClick={() => setView(option)} className={`rounded px-3 py-1.5 text-xs font-semibold capitalize ${view === option ? 'bg-primary text-white' : 'bg-secondary text-ink-500'}`}>{option}</button>)}
        </div>
        <button type="button" className="calendar-options-toggle btn-outline btn-sm" aria-expanded={showCalendarOptions}
          onClick={() => setShowCalendarOptions((value) => !value)}>Date &amp; clinic</button>
        <div className="calendar-toolbar-options" data-expanded={showCalendarOptions}>
        <select aria-label="Filter calendar by clinic" className="input !w-auto" value={clinicScope} onChange={(e) => setCalendarClinic(e.target.value)}>
          <option value="">All clinics</option>
          {visibleClinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
        </select>
        <div className="flex flex-wrap gap-1">
          <button className="btn-outline btn-sm" onClick={() => setDate(addDays(todayIST(), -1))}>Yesterday</button>
          <button className="btn-outline btn-sm" onClick={() => setDate(todayIST())}>Today</button>
          <button className="btn-outline btn-sm" onClick={() => setDate(addDays(todayIST(), 1))}>Tomorrow</button>
          <input aria-label="Choose date" type="date" className="input !w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
        </div>
      </div>
      {rangeLoading && view !== 'day' && <Spinner label="Loading calendar..." />}
      {rangeError && view !== 'day' && <Retry message={rangeError} onRetry={() => setRangeRefresh((n) => n + 1)} />}
      {view === 'month' && !rangeLoading && !rangeError && <div className="card calendar-month mb-4 grid min-h-0 flex-1 grid-cols-7 overflow-hidden">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => <div key={label} className="text-center text-xs text-gray-500">{label}</div>)}
        {rangeDates.map((day) => {
          const items = appointments.filter((a) => localParts(a.appointment_date).day === day).sort((a,b) => new Date(a.appointment_date) - new Date(b.appointment_date))
          return <div key={day} className={'calendar-month-day min-h-0 overflow-hidden border p-1 ' + (day.slice(0, 7) !== date.slice(0, 7) ? 'bg-gray-50 text-gray-400' : '')}>
            <button className={'rounded px-1 text-sm ' + (day === todayIST() ? 'bg-blue-600 text-white' : 'hover:bg-blue-50')}
              onClick={() => { setDate(day); setView('week') }} aria-label={'Open week from ' + day}>{Number(day.slice(-2))}</button>
            <div className="calendar-month-items">
            {items.slice(0, 3).map((a) => <button key={a.appointment_id} onClick={() => setSelected(a)}
              className="mt-1 block w-full truncate rounded bg-blue-50 px-1 text-left text-xs text-blue-800">{timeIST(a.appointment_date)} {a.patient_name}</button>)}
            </div>
            {items.length > 0 && <button className="calendar-month-count text-xs text-blue-700" onClick={() => { setDate(day); setView('day') }}>{items.length} appt.</button>}
            {items.length > 3 && <button className="calendar-month-more text-xs text-blue-700" onClick={() => { setDate(day); setView('day') }}>+{items.length - 3} more</button>}
          </div>
        })}
      </div>}
      {view !== 'month' && !rangeLoading && !rangeError && (view !== 'day' || !loading || data) && <div ref={grid} className="card mb-4 min-h-0 flex-1 overflow-auto">
        <div className={'calendar-time-grid grid ' + (view === 'week' ? 'calendar-week-grid' : '')} style={{ gridTemplateColumns: `var(--calendar-time-width, 64px) repeat(${rangeDates.length}, minmax(0, 1fr))` }}>
          <div className="sticky top-0 z-10 border-b bg-white p-2" />{rangeDates.map((day) => <button key={day} aria-label={'Open day ' + prettyDay(day)} className={'calendar-day-heading sticky top-0 z-10 min-w-0 border-b border-l p-2 text-sm text-blue-700 ' + (day === todayIST() ? 'bg-blue-50' : 'bg-white')} onClick={() => { setDate(day); setView('day') }}><span className="calendar-full-day">{prettyDay(day)}</span><span className="calendar-compact-day">{compactCalendarDay(day)}</span></button>)}
          <div>{slots.map((half) => {
            const hour = Math.floor(half / 2)
            const minute = half % 2 ? 30 : 0
            return <div key={half} className="h-10 border-b p-1 text-right text-[10px] text-gray-500">{hour % 12 || 12}:{minute ? '30' : '00'} {hour < 12 ? 'AM' : 'PM'}</div>
          })}</div>
          {rangeDates.map((day) => <div key={day} className="relative border-l" style={{ height: slots.length * 40 }}>
            {slots.map((half) => {
              const time = String(Math.floor(half / 2)).padStart(2, '0') + ':' + (half % 2 ? '30' : '00')
              return <button key={half} aria-label={'Book ' + day + ' at ' + time} className="block h-10 w-full border-b hover:bg-blue-50 focus:bg-blue-50"
                onClick={() => { setSlot({ day, time }); setEditing(null); setModal('booking') }} />
            })}
            {day === current.day && current.hour * 2 + Math.floor(current.minute / 30) >= slots[0] && current.hour * 2 + Math.floor(current.minute / 30) <= slots.at(-1) &&
              <div aria-label="Current time" className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500"
                style={{ top: (current.hour * 60 + current.minute - slots[0] * 30) / 30 * 40 }} />}
            {calendarDayLayout(appointments, day, slots[0], localParts).map(({ appointment: a, top, height, lane, lanes }) =>
              <button key={a.appointment_id} onClick={() => setSelected(a)} title={`${a.patient_name} · ${a.doctor_name} · ${a.duration_minutes} min`}
                style={{ backgroundColor: calendarCategoryColor(a.category_color), top, height, left: `calc(${lane / lanes * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}
                aria-label={`${a.patient_name}, ${timeIST(a.appointment_date)}, ${a.doctor_name}, ${a.duration_minutes} minutes`}
                className="calendar-event absolute overflow-hidden rounded px-1 text-left text-xs text-slate-950 shadow-sm hover:z-20 hover:brightness-110">
                <strong className="block truncate">{a.is_walk_in ? '⚡ ' : ''}{a.patient_name}</strong>
                <span className="block truncate">{timeIST(a.appointment_date)} · {a.doctor_name}</span>
                <span className="block truncate">{a.category_name || 'Appointment'} · {a.duration_minutes} min</span>
              </button>)}
          </div>)}
        </div>
      </div>}

      {view === 'day' && loading && !data && <Spinner label="Loading calendar..." />}
      {view === 'day' && error && !data && <Retry message={error} onRetry={reload} />}
      {selected && <CalendarDialog label="Appointment details" onClose={() => setSelected(null)} panelClass="card w-full max-w-md p-5">
          <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-ink-500">Appointment details</p><h2 className="text-xl font-semibold">{selected.patient_name}</h2></div><Badge tone={APPT_TONE[selected.status]}>{APPT_LABELS[selected.status]}</Badge></div>
          <AppointmentPatientSummary key={selected.patient_id} patientId={selected.patient_id} />
          <p className="mt-2 text-sm">Clinic · {clinicName(selected.clinic_id)}</p>
          <div className="space-y-2 text-sm"><p><span className="text-ink-500">When:</span> {prettyDay(localParts(selected.appointment_date).day)} · {timeIST(selected.appointment_date)}</p><p><span className="text-ink-500">Doctor:</span> {selected.doctor_name}</p><p>Duration · {selected.duration_minutes} minutes</p>{selected.category_name && <p>Category · {selected.category_name}</p>}{selected.planned_procedures && <p><span className="text-ink-500">Planned procedures:</span> {selected.planned_procedures}</p>}{selected.notes && <p>Notes · {selected.notes}</p>}{selected.is_walk_in && <p><span className="text-ink-500">Type:</span> Walk-in</p>}</div>
          {selected.token_number && <p className="mt-2 text-sm">Token · {selected.token_number}</p>}
          {selected.referral_source_id && <p className="mt-2 text-sm">Referred by · {referralLabel(selected)}</p>}
          {selected.abha_id && <p className="mt-2 text-sm">ABHA ID · {selected.abha_id}</p>}
          {canWriteClinic(selected.clinic_id) && <div className="mt-3 flex flex-wrap gap-2">
            {appointmentQuickActions(selected.status).map(([status, label]) => <button key={status} disabled={busy === selected.appointment_id} className="btn-primary btn-sm"
              onClick={async () => { if (await setStatus(selected.appointment_id, status)) setSelected(null) }}>{label}</button>)}
            {[...(CAN_CLOSE.includes(selected.status) || ['ENGAGED', 'IN_PROGRESS'].includes(selected.status) ? ['NO_SHOW'] : []),
              ...(CAN_CLOSE.includes(selected.status) ? ['CANCELLED'] : [])].map((status) => <button key={status} disabled={busy === selected.appointment_id} className="btn-outline btn-sm" onClick={async () => {
              if (!window.confirm(status === 'NO_SHOW' ? 'Mark this appointment as a no-show?' : 'Cancel this appointment?')) return
              if (await setStatus(selected.appointment_id, status)) setSelected(null)
            }}>{status === 'NO_SHOW' ? 'No show' : 'Cancel appointment'}</button>)}
          </div>}
          <div className="mt-5 flex gap-2"><Link className="btn-primary btn-sm flex-1 justify-center" to={`/clinic/patients/${selected.patient_id}`}>Open patient</Link><button className="btn-outline btn-sm" onClick={() => setSelected(null)}>Close</button></div>
          <div className="mt-2 flex flex-wrap gap-2">{canWriteClinic(selected.clinic_id) && <button className="btn-outline btn-sm" onClick={() => { setEditing(selected); setSlot(null); setSelected(null); setModal('edit') }}>Edit appointment</button>}
            {canClinical && canWriteClinic(selected.clinic_id) && <Link className="btn-primary btn-sm" to={`/clinic/patients/${selected.patient_id}?tab=invoices&create=1`}>New invoice</Link>}
            <Link className="btn-outline btn-sm" to={`/clinic/patients/${selected.patient_id}?tab=invoices`}>Invoices</Link>
            <Link className="btn-outline btn-sm" to={`/clinic/patients/${selected.patient_id}?tab=payments`}>Payments</Link></div>
      </CalendarDialog>}
      </section>
      <CalendarPanel wide={wideLayout} open={wideLayout || mobilePanel === 'schedule'} side="schedule" title="Daily schedule" onClose={() => setMobilePanel('')}>
        <div className="mb-3 flex items-center justify-between gap-1">
          <button aria-label="Previous schedule day" onClick={() => setScheduleDate((d) => addDays(d, -1))}><ChevronLeft size={18} /></button>
          <h2 className="text-center text-sm font-semibold">{scheduleDate === todayIST() ? "Today's schedule" : prettyDay(scheduleDate)}</h2>
          <button aria-label="Next schedule day" onClick={() => setScheduleDate((d) => addDays(d, 1))}><ChevronRight size={18} /></button>
        </div>
        <button className="btn-primary mb-4 w-full" onClick={() => { setMobilePanel(''); setSlot({ day: scheduleDate }); setEditing(null); setModal('walkin') }}><Plus size={15} /> Walk-in</button>
        <div className="mb-3 flex flex-wrap gap-1 border-b">
          {scheduleGroups.map(([key, label, count]) => <button key={key} onClick={() => setScheduleFilter(key)} className={`px-1 py-2 text-xs ${scheduleFilter === key ? 'border-b-2 border-blue-600 text-blue-700' : 'text-gray-500'}`}>{label} ({count})</button>)}
        </div>
        <div className="mb-3 grid grid-cols-4 gap-1">
          {[['Today', daily.length], ['Waiting', daily.filter((a) => a.status === 'WAITING').length],
            ['Engaged', daily.filter((a) => ['ENGAGED', 'IN_PROGRESS'].includes(a.status)).length],
            ['Done', daily.filter((a) => a.status === 'COMPLETED').length]].map(([label, count]) =>
            <div key={label} className="rounded bg-gray-100 p-1 text-center"><strong className="block">{count}</strong><span className="text-[10px] uppercase text-gray-500">{label}</span></div>)}
        </div>
        <h3 className="mb-2 text-xs font-semibold uppercase text-gray-500">Appointments</h3>
        {schedule.loading ? <Spinner label="Loading schedule..." /> : schedule.error ? <Retry message={schedule.error} onRetry={schedule.reload} /> :
          !scheduleRows.length ?
            <p className="text-sm text-gray-500">No matching appointments for this day.</p> :
            <div className="space-y-2">
              {scheduleRows.map((a) => <article key={a.appointment_id} className="rounded-md border p-2 text-sm">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-semibold">{timeIST(a.appointment_date)}</span>
                  <span className="text-xs text-gray-500">{clinicName(a.clinic_id)}</span>
                </div>
                <Link className="font-semibold text-blue-700 hover:underline" to={`/clinic/patients/${a.patient_id}`}>{a.patient_name}</Link>
                <button className="block w-full text-left text-xs text-gray-600" onClick={() => { setMobilePanel(''); setSelected(a) }}>
                  {a.category_name || 'Appointment'} · {a.doctor_name}
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {canWriteClinic(a.clinic_id) ? <button type="button" aria-expanded={statusMenu === a.appointment_id}
                    aria-label={'Change status for ' + a.patient_name} className="rounded-full"
                    onClick={() => setStatusMenu(statusMenu === a.appointment_id ? '' : a.appointment_id)}>
                    <Badge tone={APPT_TONE[a.status]}>{APPT_LABELS[a.status]} ▾</Badge>
                  </button> : <Badge tone={APPT_TONE[a.status]}>{APPT_LABELS[a.status]}</Badge>}
                  {canWriteClinic(a.clinic_id) && appointmentQuickActions(a.status).map(([status, label]) => <button key={status}
                    disabled={busy === a.appointment_id} className="rounded border px-1.5 py-1 text-xs text-blue-700"
                    onClick={() => setStatus(a.appointment_id, status)}>{label}</button>)}
                </div>
                {canWriteClinic(a.clinic_id) && statusMenu === a.appointment_id && <div className="mt-2 space-y-1 rounded border bg-gray-50 p-1" aria-label="Appointment status options">
                  {APPOINTMENT_STATUS_OPTIONS.map((status) => <button key={status} disabled={status === a.status || busy === a.appointment_id}
                    className="block w-full rounded px-2 py-1 text-left text-xs text-blue-700 disabled:text-gray-400"
                    onClick={async () => {
                      if (status === 'NO_SHOW' && !window.confirm('Mark this appointment as a no-show?')) return
                      if (await setStatus(a.appointment_id, status)) setStatusMenu('')
                    }}>{status === a.status ? 'Current · ' : 'Mark '}{APPT_LABELS[status]}</button>)}
                </div>}
              </article>)}
            </div>}
      </CalendarPanel>
      </div>
      {modal && <CalendarDialog label={modal === 'reminder' ? 'Add reminder' : 'Appointment'}
        onClose={() => { setModal(''); setSlot(null); setEditing(null) }} panelClass="w-full max-w-2xl rounded-lg bg-white p-3">
          <BookingDialog key={modal} modal={modal} date={slot?.day || date} clinicId={clinicScope} onClose={(saved) => {
              setModal(''); setSlot(null); setEditing(null)
              if (saved) setRangeRefresh((n) => n + 1)
            }}><AppointmentNew appointment={editing} initialClinicId={clinicScope} initialDate={slot?.day || (modal === 'walkin' ? undefined : date)} initialTime={slot?.time} initialDoctor={doctorId} initialWalkIn={modal === 'walkin'} onClose={(saved) => {
              if (saved && modal === 'walkin') { setDate(slot?.day || todayIST()); setScheduleDate(slot?.day || todayIST()) }
              setModal(''); setSlot(null); setEditing(null)
              if (saved) { reload(); schedule.reload(); setRangeRefresh((n) => n + 1) }
            }} /></BookingDialog>
      </CalendarDialog>}
    </div>
  )
}
