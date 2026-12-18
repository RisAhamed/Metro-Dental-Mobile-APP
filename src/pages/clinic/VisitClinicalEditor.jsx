import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { Modal } from '../../components/ui'
import { Field } from './kit'

const vitalFields = [
  ['bloodPressure', 'Blood pressure', 'mmHg'], ['pulseRate', 'Pulse rate', 'bpm'],
  ['spo2', 'SpO₂', '%'], ['bloodSugar', 'Blood sugar', 'mg/dL'], ['weight', 'Weight', 'kg'], ['age', 'Age', 'years'],
]

export default function VisitClinicalEditor({ visit, initialTab = 'vitals', onClose, onSaved }) {
  const [tab, setTab] = useState(initialTab)
  const [vitals, setVitals] = useState(visit.vital_signs || {})
  const [notes, setNotes] = useState({ chiefComplaint: visit.chief_complaint || '', diagnosis: visit.diagnosis || '',
    treatmentGiven: visit.treatment_given || '', injectionGiven: Boolean(visit.injection_given), additionalNotes: visit.additional_notes || '' })
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.patch('/api/clinic/visits/' + encodeURIComponent(visit.visit_id) + '/clinical-fields',
        tab === 'vitals' ? { vitalSigns: vitals } : notes)
      toast.success('Visit details updated')
      onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Edit visit details" onClose={busy ? () => {} : onClose}>
    <div className="mb-4 flex gap-2">
      {[['vitals', 'Vital signs'], ['notes', 'Visit notes']].map(([key, label]) =>
        <button key={key} type="button" disabled={busy} className={tab === key ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setTab(key)}>{label}</button>)}
    </div>
    <form onSubmit={save} className="space-y-3">
      {tab === 'vitals' ? <div className="grid gap-3 sm:grid-cols-2">{vitalFields.map(([key, label, unit]) =>
        <Field key={key} label={label + ' (' + unit + ')'}><input className="input" value={vitals[key] ?? ''} type={key === 'bloodPressure' ? 'text' : 'number'}
          min="0" step="any" max={{ age: 120, weight: 500, bloodSugar: 2000, pulseRate: 300, spo2: 100 }[key]}
          maxLength={key === 'bloodPressure' ? 20 : undefined} onChange={(e) => setVitals({ ...vitals, [key]: e.target.value })} /></Field>)}</div> :
        <>
          {[['chiefComplaint', 'Chief complaint', 1000], ['diagnosis', 'Diagnosis', 1000], ['treatmentGiven', 'Treatment given', 2000],
            ['additionalNotes', 'Additional notes', 3000]].map(([key, label, max]) =>
            <Field key={key} label={label}><textarea className="input" maxLength={max} value={notes[key]} onChange={(e) => setNotes({ ...notes, [key]: e.target.value })} /></Field>)}
          <label className="flex items-center gap-2"><input type="checkbox" checked={notes.injectionGiven} onChange={(e) => setNotes({ ...notes, injectionGiven: e.target.checked })} /> Injection given</label>
        </>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button>
    </form>
  </Modal>
}
