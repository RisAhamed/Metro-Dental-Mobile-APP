import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { useClinic } from './ClinicContext'
import { Field, PageHeader, todayIST } from './kit'

export default function AppointmentNew() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { clinicId, clinicName } = useClinic()
  const [patient, setPatient] = useState(null) // { patient_id, name }
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim(), 300)
  const [f, setF] = useState({ doctorId: '', walkIn: params.get('walkIn') === '1', date: todayIST(), time: '10:00', plannedProcedures: '', notes: '' })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  const doctors = useApi('/api/clinic/doctors', { clinicId }, { enabled: Boolean(clinicId) })
  const found = useApi('/api/clinic/patients', { search: q, limit: 6 }, { enabled: !patient && q.length >= 2 })

  // opened from a patient page: ?patient=P-00001
  const preset = params.get('patient')
  useEffect(() => {
    if (!preset) return
    api.get(`/api/clinic/patients/${encodeURIComponent(preset)}`).then(({ data }) => setPatient({ patient_id: data.patient_id, name: data.name })).catch(() => {})
  }, [preset])

  const submit = async (e) => {
    e.preventDefault()
    if (!patient) return toast.error('Please choose a patient')
    if (!f.doctorId) return toast.error('Please choose a doctor')
    setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/appointments', {
        patientId: patient.patient_id, doctorId: f.doctorId, clinicId, isWalkIn: f.walkIn,
        date: f.date, time: f.time, plannedProcedures: f.plannedProcedures, notes: f.notes,
      })
      toast.success(data.tokenNumber ? `Walk-in added - token ${data.tokenNumber}` : 'Visit booked')
      navigate('/clinic/appointments', { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="New visit" back="/clinic/appointments" />
      <form onSubmit={submit} className="card space-y-4 p-4">
        <p className="text-xs text-ink-500">At <b>{clinicName()}</b></p>

        {patient ? (
          <div className="flex items-center justify-between gap-3 rounded border border-border bg-secondary p-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{patient.name}</p>
              <p className="text-xs text-ink-500">{patient.patient_id}</p>
            </div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setPatient(null)}>Change</button>
          </div>
        ) : (
          <div>
            <Field label="Patient *"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type name or phone" autoComplete="off" /></Field>
            {q.length >= 2 && found.data && (
              <ul className="mt-2 divide-y divide-border border border-border">
                {found.data.patients.length === 0 && <li className="p-3 text-sm text-ink-500">No match. Add the patient first.</li>}
                {found.data.patients.map((p) => (
                  <li key={p.patient_id}>
                    <button type="button" className="w-full p-3 text-left text-sm hover:bg-secondary" onClick={() => setPatient(p)}>
                      <b>{p.name}</b> <span className="text-ink-500">· {p.primary_phone}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Field label="Doctor *">
          <select className="input" value={f.doctorId} onChange={set('doctorId')} required>
            <option value="">{doctors.loading ? 'Loading...' : 'Choose a doctor'}</option>
            {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>

        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={f.walkIn} onChange={(e) => setF((s) => ({ ...s, walkIn: e.target.checked }))} />
          Walk-in patient (gets a token number now)
        </label>

        {!f.walkIn && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date *"><input type="date" className="input" value={f.date} onChange={set('date')} min={todayIST()} required /></Field>
            <Field label="Time *"><input type="time" className="input" value={f.time} onChange={set('time')} required /></Field>
          </div>
        )}

        <Field label="Planned treatment"><input className="input" value={f.plannedProcedures} onChange={set('plannedProcedures')} maxLength={500} /></Field>
        <Field label="Notes"><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} maxLength={1000} /></Field>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving...' : f.walkIn ? 'Add walk-in' : 'Book visit'}</button>
      </form>
    </>
  )
}
