import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import ClinicalNoteFields from './ClinicalNoteFields'
import VisitClinicalEditor from './VisitClinicalEditor'
import SectionPagination from './SectionPagination'
import { Empty, Field, Retry, dateIST, timeIST } from './kit'

const EMPTY = { chiefComplaints: [], observations: [], diagnoses: [], investigations: [], notes: '' }
const istInput = (value = new Date()) => new Date(new Date(value).getTime() + 330 * 60000).toISOString().slice(0, 16)

function NoteModal({ patientId, note, recent, clinicId, onClose, onDone }) {
  const { user } = useAuth()
  const { clinics } = useClinic()
  const [selectedClinic, setSelectedClinic] = useState(clinicId)
  const doctors = useApi('/api/clinic/clinical-doctors', { clinicId: selectedClinic }, { enabled: Boolean(selectedClinic) })
  const [doctorId, setDoctorId] = useState(note?.doctor_id || user?.id || '')
  const [date, setDate] = useState(() => istInput(note?.date || new Date()))
  const [f, setF] = useState(note ? { chiefComplaints: note.chief_complaints || [], observations: note.observations || [], diagnoses: note.diagnoses || [], investigations: note.investigations || [], notes: note.notes || '' }
    : { ...EMPTY, notes: (recent || []).slice(0, 3).map((n) => n.notes).filter(Boolean).join('\n\n---\n\n') })
  useEffect(() => {
    if (note || recent) return undefined
    let active = true
    api.get(`/api/clinic/patients/${encodeURIComponent(patientId)}/notes`, { params: { notePage: 1, visitPage: 1 } })
      .then(({ data }) => {
        const combined = data.notes.slice(0, 3).map((n) => n.notes).filter(Boolean).join('\n\n---\n\n')
        if (active && combined) setF((old) => old.notes ? old : { ...old, notes: combined })
      }).catch(() => {})
    return () => { active = false }
  }, [patientId, note, recent])
  const [busy, setBusy] = useState(false)
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }))

  const save = async () => {
    setBusy(true)
    try {
      const payload = { ...f, doctorId, date: date + '+05:30' }
      if (note) await api.put(`/api/clinic/notes/${note.note_id}`, payload)
      else await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/notes`, { ...payload, clinicId: selectedClinic })
      toast.success('Note saved')
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <section className="card space-y-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">{note ? 'Edit clinical note' : 'New clinical note'}</h2>
          <button className="btn-outline btn-sm" onClick={onClose}>Cancel</button></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Clinic"><select className="input" disabled={Boolean(note)} value={selectedClinic} onChange={(e) => { setSelectedClinic(e.target.value); setDoctorId('') }}>
            {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
          </select></Field>
          <Field label="Doctor"><select className="input" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Choose a doctor</option>
            {doctorId && !(doctors.data || []).some((d) => d.id === doctorId) && <option value={doctorId}>{note?.doctor_name || user?.name || 'Current doctor'}</option>}
            {(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></Field>
          <Field label="Date and time (IST)"><input className="input" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {doctors.error && <p role="alert" className="text-sm text-red-700">{doctors.error} <button className="underline" onClick={doctors.reload}>Retry</button></p>}
        <ClinicalNoteFields values={f} onChange={(key, items) => set(key)(items)} clinicId={selectedClinic} notes={f.notes} onNotesChange={set('notes')} />
        <button className="btn-primary w-full" disabled={busy || !selectedClinic || !doctorId || !date} onClick={save}>{busy ? 'Saving...' : 'Save note'}</button>
    </section>
  )
}

const Block = ({ title, items }) => <div className="mt-3">
  <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-500">{title}</h4>
  {items?.length ? <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((item, index) => <li key={index} className="whitespace-pre-wrap">{item}</li>)}</ul>
    : <p className="text-sm italic text-ink-500">None</p>}
</div>

export default function NotesTab({ patientId }) {
  const { canClinical, isSuperAdmin, user } = useAuth()
  const { clinicId, clinicName } = useClinic()
  const [notePage, setNotePage] = useState(1)
  const [visitPage, setVisitPage] = useState(1)
  const { data, loading, error, reload } = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}/notes`, { notePage, visitPage })
  const [editing, setEditing] = useState(null) // 'new' | note
  const [editingVisit, setEditingVisit] = useState(null)
  const [confirm, setConfirm] = useState('')
  const [expanded, setExpanded] = useState([])
  useEffect(() => { setExpanded(data?.notes?.[0] ? [data.notes[0].note_id] : []) }, [data])

  const remove = async (id) => {
    try {
      await api.delete(`/api/clinic/notes/${id}`)
      setConfirm('')
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  if (loading && !data) return <Spinner label="Loading notes..." />
  if (error && !data) return <Retry message={error} onRetry={reload} />
  if (editing) return <NoteModal patientId={patientId} note={editing === 'new' ? null : editing} recent={notePage === 1 ? data.notes : null} clinicId={editing === 'new' ? clinicId : editing.clinic_id} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload() }} />

  return (
    <>
      {canClinical && <button className="btn-primary mb-3 w-full" onClick={() => setEditing('new')}>Add clinical note</button>}
      {(!!data.visits?.length || visitPage > 1 || data.visitsHasMore) && <section className="mb-5 space-y-3"><h3 className="font-semibold">Visit clinical notes</h3>
        {data.visits.map((visit) => <article key={visit.visit_id} className="card space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-gray-500">{dateIST(visit.visit_date)}</span>
            {canClinical && (isSuperAdmin || user?.clinicIds.includes(visit.clinic_id)) &&
              <button className="btn-outline btn-sm" onClick={() => setEditingVisit(visit)}>Edit visit notes</button>}</div>
          {[['chief_complaint', 'Chief complaint'], ['diagnosis', 'Diagnosis'], ['treatment_given', 'Treatment given'], ['additional_notes', 'Additional notes']].map(([key, label]) =>
            visit[key] && <div key={key}><p className="text-xs uppercase text-gray-500">{label}</p><p className="whitespace-pre-wrap text-sm">{visit[key]}</p></div>)}
          {visit.injection_given && <p className="text-sm">Injection given</p>}
          {Object.entries(visit.vital_signs || {}).some(([, value]) => value != null && value !== '') &&
            <p className="text-xs text-gray-500">Vitals · {Object.entries(visit.vital_signs).filter(([, value]) => value != null && value !== '').map(([key, value]) => `${key}: ${value}`).join(' · ')}</p>}
          {!!visit.doctors_involved?.length && <p className="text-xs text-gray-500">{visit.doctors_involved.map((d) => d.doctorName).filter(Boolean).join(' · ')}</p>}
          <Link className="text-sm text-blue-700" to={`/clinic/patients/${encodeURIComponent(patientId)}?` + new URLSearchParams({ tab: 'visits', visitEdit: visit.visit_id })}>Open visit</Link>
        </article>)}
        <SectionPagination page={visitPage} hasMore={data.visitsHasMore} onPage={setVisitPage} label="Visit note pages" />
      </section>}
      {!!data.visits?.length && !!data.notes.length && <h3 className="mb-2 font-semibold">Additional clinical notes</h3>}
      {data.notes.length === 0 ? !data.visits?.length && <Empty text="No clinical notes yet." /> : (
        <ul className="space-y-3">
          {data.notes.map((n) => (
            <li key={n.note_id} className="card p-4">
              <button type="button" className="w-full text-left text-sm font-semibold" aria-expanded={expanded.includes(n.note_id)}
                onClick={() => setExpanded((old) => old.includes(n.note_id) ? old.filter((id) => id !== n.note_id) : [...old, n.note_id])}>
                Clinical notes · {dateIST(n.date)} · {timeIST(n.date)} <span className="font-normal text-ink-500">· {n.doctor_name}</span>
              </button>
              <p className="mt-1 text-xs text-ink-500">{clinicName(n.clinic_id)}</p>
              {expanded.includes(n.note_id) && <>
              <Block title="Complaints" items={n.chief_complaints} />
              <Block title="Observations" items={n.observations} />
              <Block title="Diagnosis" items={n.diagnoses} />
              <Block title="Investigations" items={n.investigations} />
              {n.notes && <p className="mt-2 whitespace-pre-wrap rounded bg-secondary p-2.5 text-sm">{n.notes}</p>}
              </>}
              {canClinical && (isSuperAdmin || user?.clinicIds.includes(n.clinic_id)) && (
                <div className="mt-3 flex gap-2">
                  <button className="btn-outline btn-sm" onClick={() => setEditing(n)}>Edit</button>
                  {confirm === n.note_id ? (
                    <><button className="btn-danger btn-sm" onClick={() => remove(n.note_id)}>Confirm delete</button><button className="btn-outline btn-sm" onClick={() => setConfirm('')}>Cancel</button></>
                  ) : (
                    <button className="btn-ghost btn-sm" onClick={() => setConfirm(n.note_id)}>Delete</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <SectionPagination page={notePage} hasMore={data.notesHasMore} onPage={setNotePage} label="Clinical note pages" />
      {editingVisit && <VisitClinicalEditor visit={editingVisit} initialTab="notes" onClose={() => setEditingVisit(null)}
        onSaved={() => { setEditingVisit(null); reload() }} />}
    </>
  )
}
