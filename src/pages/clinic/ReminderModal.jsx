import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useClinic } from './ClinicContext'
import { Field } from './kit'
import { useApi } from '../../lib/useApi'

export default function ReminderModal({ date, initialClinicId, onClose }) {
  const { clinicId, clinics } = useClinic()
  const [f, setF] = useState({ clinicId: clinics.some((c) => c.clinicId === initialClinicId) ? initialClinicId : clinicId, title: '', doctorId: '', isAllDay: false, startDate: date + 'T09:00', endDate: date + 'T09:30' })
  const { data: doctors } = useApi('/api/clinic/doctors', { clinicId: f.clinicId }, { enabled: Boolean(f.clinicId) })
  const [busy, setBusy] = useState(false)
  const set = (key) => (event) => setF((s) => ({ ...s, [key]: event.target.value }))
  const toggleAllDay = (event) => {
    const isAllDay = event.target.checked
    setF((s) => ({ ...s, isAllDay, startDate: isAllDay ? s.startDate.slice(0, 10) : s.startDate.slice(0, 10) + 'T09:00', endDate: isAllDay ? s.endDate.slice(0, 10) : s.endDate.slice(0, 10) + 'T09:30' }))
  }
  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.post('/api/clinic/reminders', f)
      toast.success('Reminder added')
      onClose(true)
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <form className="card space-y-4 p-4" onSubmit={save}>
    <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Add reminder</h2><button type="button" className="btn-outline btn-sm" onClick={() => onClose(false)}>Close</button></div>
    <Field label="Title *"><input className="input" required maxLength={200} value={f.title} onChange={set('title')} /></Field>
    <Field label="Clinic"><select className="input" value={f.clinicId} onChange={(event) => setF((s) => ({ ...s, clinicId: event.target.value, doctorId: '' }))}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></Field>
    <Field label="Doctor"><select className="input" value={f.doctorId} onChange={set('doctorId')}><option value="">All doctors</option>{(doctors || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
    <label className="flex items-center gap-2"><input type="checkbox" checked={f.isAllDay} onChange={toggleAllDay} /> All day</label>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Start *"><input required type={f.isAllDay ? 'date' : 'datetime-local'} className="input" value={f.startDate} onChange={set('startDate')} /></Field>
      <Field label="End *"><input required type={f.isAllDay ? 'date' : 'datetime-local'} className="input" value={f.endDate} onChange={set('endDate')} /></Field>
    </div>
    <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving...' : 'Save reminder'}</button>
  </form>
}
