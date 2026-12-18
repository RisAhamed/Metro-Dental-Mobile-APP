import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useClinic } from './ClinicContext'
import { APPT_LABELS, Field, PageHeader, todayIST } from './kit'
import PatientNew from './PatientNew'
import BookingPatientSearch from './BookingPatientSearch'
import { nextCalendarSlot } from './calendarTime'
import { bookingDestination } from '../../lib/bookingDestination'

function AddLookup({ label, value, onChange, onAdd, busy }) {
  const [open, setOpen] = useState(false)
  const add = async () => { if (value.trim() && !busy && await onAdd()) setOpen(false) }
  return open ? <div className="flex gap-2">
    <input autoFocus className="input min-w-0" aria-label={label} placeholder={label} maxLength={120} value={value}
      onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); add() }
        if (event.key === 'Escape') { setOpen(false); onChange('') }
      }} />
    <button type="button" className="btn-primary btn-sm" disabled={!value.trim() || busy} onClick={add}>Add</button>
    <button type="button" className="btn-outline btn-sm" onClick={() => { setOpen(false); onChange('') }}>Cancel</button>
  </div> : <button type="button" className="btn-outline btn-sm" onClick={() => setOpen(true)}>+ {label}</button>
}

export default function AppointmentNew({ initialDate, initialTime, initialDoctor, initialClinicId, initialWalkIn = false, appointment, onClose } = {}) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { clinicId, clinics } = useClinic()
  const requestedClinic = params.get('clinic')
  const [bookingClinic, setBookingClinic] = useState(appointment?.clinic_id || (clinics.some((c) => c.clinicId === initialClinicId) ? initialClinicId : clinics.some((c) => c.clinicId === requestedClinic) ? requestedClinic : clinicId))
  const [patient, setPatient] = useState(appointment ? { patient_id: appointment.patient_id, name: appointment.patient_name } : null)
  const [newPatient, setNewPatient] = useState(false)
  const [patientMode, setPatientMode] = useState('existing')
  const [quickPatient, setQuickPatient] = useState({ name: '', primaryPhone: '', gender: '', age: '', dateOfBirth: '', email: '', addressLine: '' })
  const setQuick = (key) => (event) => setQuickPatient((old) => ({ ...old, [key]: event.target.value }))
  const nextSlot = nextCalendarSlot()
  const requestedDate = initialDate || params.get('date') || (initialWalkIn ? nextSlot.date : '')
  const localDateTime = appointment ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' }).format(new Date(appointment.appointment_date)).split(' ') : []
  const [f, setF] = useState({
    doctorId: appointment?.doctor_id || initialDoctor || params.get('doctor') || '', categoryId: appointment?.category_id || '',
    durationMinutes: String(appointment?.duration_minutes || 30), referralSourceId: appointment?.referral_source_id || '',
    referralSubType: appointment?.referral_sub_type || '', abhaId: appointment?.abha_id || '',
    walkIn: appointment ? Boolean(appointment.is_walk_in) : initialWalkIn || params.get('walkIn') === '1',
    tokenNumber: appointment?.token_number || '', status: appointment?.status || 'SCHEDULED',
    date: localDateTime[0] || (/^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : todayIST()),
    time: localDateTime[1] || initialTime || (/^([01]\d|2[0-3]):[0-5]\d$/.test(params.get('time') || '') ? params.get('time') : initialWalkIn ? nextSlot.time : '10:00'), plannedProcedures: appointment?.planned_procedures || '', notes: appointment?.notes || '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  const doctors = useApi('/api/clinic/doctors', { clinicId: bookingClinic }, { enabled: Boolean(bookingClinic) })
  useEffect(() => {
    if (doctors.data && f.doctorId && !doctors.data.some((doctor) => doctor.id === f.doctorId)) {
      setF((s) => ({ ...s, doctorId: '' }))
    }
  }, [doctors.data, f.doctorId])
  const categories = useApi('/api/clinic/lists/appointment-categories', { clinicId: bookingClinic })
  const referrals = useApi('/api/clinic/lists/referral-sources')
  const subtypes = useApi('/api/clinic/lists/referral-subtypes')
  const [draft, setDraft] = useState('')
  const [subtypeDraft, setSubtypeDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const referralName = referrals.data?.items.find((item) => item.id === f.referralSourceId)?.name?.toLowerCase()
  const referringDoctors = useApi('/api/clinic/doctors', {}, { enabled: referralName === 'doctor' })
  const addReferral = async () => {
    if (!draft.trim()) return
    setAdding(true)
    try {
      const { data } = await api.post('/api/clinic/lists/referral-sources', { name: draft.trim() })
      setF((s) => ({ ...s, referralSourceId: data.id, referralSubType: '' }))
      setDraft('')
      referrals.reload()
      return true
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setAdding(false) }
  }
  const addSubtype = async () => {
    if (!subtypeDraft.trim()) return
    setAdding(true)
    try {
      const { data } = await api.post('/api/clinic/lists/referral-subtypes', { name: subtypeDraft.trim() })
      setF((s) => ({ ...s, referralSubType: data.id }))
      setSubtypeDraft('')
      subtypes.reload()
      return true
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setAdding(false) }
  }

  // opened from a patient page: ?patient=P-00001
  const preset = params.get('patient')
  const [loadPreset, setLoadPreset] = useState(true)
  const [presetError, setPresetError] = useState('')
  const [presetAttempt, setPresetAttempt] = useState(0)
  useEffect(() => {
    if (!preset || !loadPreset || appointment) return
    let active = true
    setPresetError('')
    api.get(`/api/clinic/patients/${encodeURIComponent(preset)}`).then(({ data }) => {
      if (active) setPatient({ patient_id: data.patient_id, name: data.name })
    }).catch((error) => { if (active) setPresetError(errorMessage(error)) })
    return () => { active = false }
  }, [preset, loadPreset, presetAttempt, appointment])
  const patientReturn = params.get('returnToPatient') === '1' && loadPreset && preset && /^[a-zA-Z0-9_-]+$/.test(preset)
    ? `/clinic/patients/${encodeURIComponent(preset)}?tab=appointments` : null

  const submit = async (e) => {
    e.preventDefault()
    if (!patient && patientMode !== 'new') return toast.error('Please choose a patient')
    if (!f.doctorId) return toast.error('Please choose a doctor')
    setBusy(true)
    try {
      let selected = patient
      if (!selected && patientMode === 'new') {
        const { data } = await api.post('/api/clinic/patients', {
          ...quickPatient, registeredClinicId: bookingClinic, address: { street: quickPatient.addressLine },
        })
        selected = { patient_id: data.patientId, name: quickPatient.name }
        // Keep the created patient selected if booking fails so retrying cannot create a duplicate.
        setPatient(selected); setPatientMode('existing')
      }
      const payload = {
        patientId: selected.patient_id, doctorId: f.doctorId, clinicId: bookingClinic, isWalkIn: f.walkIn,
        categoryId: f.categoryId, durationMinutes: f.durationMinutes, referralSourceId: f.referralSourceId,
        referralSubType: f.referralSubType, abhaId: f.abhaId,
        date: f.date, time: f.time, plannedProcedures: f.plannedProcedures, notes: f.notes,
        tokenNumber: f.tokenNumber, ...(appointment ? { status: f.status } : {}),
      }
      const { data } = appointment
        ? await api.patch('/api/clinic/appointments/' + encodeURIComponent(appointment.appointment_id), payload)
        : await api.post('/api/clinic/appointments', payload)
      toast.success(appointment ? 'Appointment updated' : data.tokenNumber ? `Walk-in added - token ${data.tokenNumber}` : 'Visit booked')
      if (onClose) onClose(true)
      else navigate(bookingDestination({ patientReturn, appointmentId: data.appointmentId || appointment?.appointment_id, date: data.appointmentDate, fallbackDate: f.date, clinicId: bookingClinic }), { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {onClose ? <div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-semibold">{appointment ? 'Edit appointment' : f.walkIn ? 'Add walk-in appointment' : 'Book appointment'}</h2><button type="button" className="btn-outline btn-sm" onClick={() => onClose(false)}>Close</button></div> : <PageHeader title={f.walkIn ? 'Add walk-in appointment' : 'Book appointment'} back={patientReturn || "/clinic/appointments"} />}
      <form onSubmit={submit} className="card space-y-4 p-4">
        {appointment && <Field label="Status"><select className="input" value={f.status} onChange={set('status')}>
          {Object.entries(APPT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>}
        <Field label="Clinic *">
          <select className="input" value={bookingClinic} onChange={(event) => {
            setBookingClinic(event.target.value)
            setF((s) => ({ ...s, doctorId: '', categoryId: '' }))
          }}>{clinics.map((clinic) => <option key={clinic.clinicId} value={clinic.clinicId}>{clinic.name}</option>)}</select>
        </Field>

        {presetError && <div role="alert" className="text-sm text-red-700">{presetError}
          <button type="button" className="ml-2 underline" onClick={() => setPresetAttempt((n) => n + 1)}>Retry</button>
          <button type="button" className="ml-2 underline" onClick={() => { setLoadPreset(false); setPresetError('') }}>Choose another patient</button>
        </div>}
        {!appointment && !patient && <div className="flex gap-2" aria-label="Patient type">
          {['existing', 'new'].map((mode) => <button key={mode} type="button" className={patientMode === mode ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setPatientMode(mode)}>{mode === 'existing' ? 'Existing patient' : 'New patient'}</button>)}
        </div>}
        {patient ? (
          <div className="flex items-center justify-between gap-3 rounded border border-border bg-secondary p-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{patient.name}</p>
              <p className="text-xs text-ink-500">{patient.patient_id}</p>
            </div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setLoadPreset(false); setPresetError(''); setPatient(null) }}>Change</button>
          </div>
        ) : patientMode === 'new' ? <section className="space-y-3 rounded border border-blue-200 bg-blue-50/40 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name *"><input className="input" required maxLength={100} value={quickPatient.name} onChange={setQuick('name')} /></Field>
            <Field label="Phone *"><input className="input" type="tel" required value={quickPatient.primaryPhone} onChange={setQuick('primaryPhone')} /></Field>
            <Field label="Gender *"><select className="input" required value={quickPatient.gender} onChange={setQuick('gender')}><option value="">Choose</option>{['MALE', 'FEMALE', 'OTHER'].map((g) => <option key={g} value={g}>{g[0] + g.slice(1).toLowerCase()}</option>)}</select></Field>
            <Field label="Age (if DOB unknown)"><input className="input" type="number" min="0" max="120" value={quickPatient.age} disabled={!!quickPatient.dateOfBirth} onChange={setQuick('age')} /></Field>
            <Field label="Date of birth"><input className="input" type="date" max={todayIST()} value={quickPatient.dateOfBirth} disabled={!!quickPatient.age} onChange={setQuick('dateOfBirth')} /></Field>
            <Field label="Email"><input className="input" type="email" value={quickPatient.email} onChange={setQuick('email')} /></Field>
          </div>
          <Field label="Address"><input className="input" maxLength={120} value={quickPatient.addressLine} onChange={setQuick('addressLine')} /></Field>
          <p className="text-xs text-gray-500">A patient ID is assigned when the appointment is saved.</p>
        </section> : (
          <BookingPatientSearch onSelect={setPatient} onRegister={() => setNewPatient(true)} />
        )}

        <Field label="Doctor *">
          <select className="input" value={f.doctorId} onChange={set('doctorId')} required>
            <option value="">{doctors.loading ? 'Loading...' : 'Choose a doctor'}</option>
            {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Appointment category">
            <select className="input" value={f.categoryId} onChange={set('categoryId')}>
              <option value="">Select category</option>
              {(categories.data?.items || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="Duration">
            <select className="input" value={f.durationMinutes} onChange={set('durationMinutes')}>
              {[15, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}
            </select>
          </Field>
        </div>
        <Field label="ABHA ID"><input className="input" value={f.abhaId} onChange={set('abhaId')} maxLength={50} /></Field>
        <Field label="Referral source">
          <select className="input" value={f.referralSourceId} onChange={(event) => setF((s) => ({ ...s, referralSourceId: event.target.value, referralSubType: '' }))}>
            <option value="">Select source</option>
            {(referrals.data?.items || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
        <AddLookup label="New referral source" value={draft} onChange={setDraft} onAdd={addReferral} busy={adding} />
        {(referralName === 'family' || referralName === 'doctor') && <Field label={referralName === 'family' ? 'Relationship' : 'Referring doctor'}>
          <select className="input" value={f.referralSubType} onChange={set('referralSubType')}>
            <option value="">Select</option>
            {(referralName === 'family' ? subtypes.data?.items || [] : referringDoctors.data || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>}
        {referralName === 'family' && <AddLookup label="New relationship" value={subtypeDraft} onChange={setSubtypeDraft} onAdd={addSubtype} busy={adding} />}
        {[doctors, categories, referrals, ...(referralName === 'family' ? [subtypes] : []), ...(referralName === 'doctor' ? [referringDoctors] : [])].filter((lookup) => lookup.error).map((lookup, index) =>
          <p key={index} role="alert" className="text-sm text-red-700">{lookup.error} <button type="button" className="underline" onClick={lookup.reload}>Retry</button></p>)}

        <div className="grid items-center gap-3 sm:grid-cols-2"><label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={f.walkIn} onChange={(e) => setF((s) => ({ ...s, walkIn: e.target.checked }))} />
          Walk-in appointment
        </label><Field label="Token number"><input className="input" placeholder="e.g. T-001" maxLength={30} value={f.tokenNumber} onChange={set('tokenNumber')} /></Field></div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date *"><input type="date" className="input" value={f.date} onChange={set('date')} min={appointment ? undefined : todayIST()} required /></Field>
            <Field label="Time *"><input type="time" className="input" value={f.time} onChange={set('time')} required /></Field>
          </div>

        <Field label="Planned treatment"><input className="input" value={f.plannedProcedures} onChange={set('plannedProcedures')} maxLength={500} /></Field>
        <Field label="Notes"><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} maxLength={1000} /></Field>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving...' : appointment ? 'Save changes' : f.walkIn ? 'Add walk-in' : 'Book visit'}</button>
      </form>
      {newPatient && <div role="dialog" aria-modal="true" aria-label="Register new patient" className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-2 sm:items-center">
        <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-4">
          <PatientNew initialClinicId={bookingClinic} onCancel={() => setNewPatient(false)} onCreated={(created) => { setPatient(created); setNewPatient(false) }} />
        </div>
      </div>}
    </>
  )
}
