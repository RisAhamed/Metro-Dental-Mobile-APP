import { useId, useState } from 'react'
import { useApi, useDebounced } from '../../lib/useApi'
import { Field } from './kit'

const vitalFields = [
  ['heightCm', 'Height (cm)'], ['weightKg', 'Weight (kg)'], ['bloodPressure', 'Blood pressure'],
  ['bloodSugar', 'Blood sugar'], ['pulseRate', 'Pulse rate'], ['spo2', 'SpO₂ (%)'],
]

export function BaselineVitalsFields({ value = {}, onChange }) {
  return <details className="card p-4">
    <summary className="cursor-pointer font-semibold">Baseline vital signs</summary>
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{vitalFields.map(([key, label]) =>
      <Field key={key} label={label}><input className="input" type={key === 'bloodPressure' ? 'text' : 'number'}
        min={key === 'bloodPressure' ? undefined : 0} max={key === 'spo2' ? 100 : undefined} step="any"
        value={value?.[key] ?? ''} onChange={(e) => onChange({ ...value, [key]: e.target.value })} /></Field>)}</div>
  </details>
}

export function FamilyReferralFields({ patientId, referringId, relation, onChange }) {
  const [search, setSearch] = useState(referringId || '')
  const q = useDebounced(search.trim(), 300)
  const patients = useApi('/api/clinic/patients', { search: q, limit: 6 }, { enabled: q.length >= 2 && !referringId })
  const relationships = useApi('/api/clinic/lists/referral-relationships')
  const listId = useId()
  const relations = (relationships.data?.items || []).map((r) => r.name)
  return <div className="space-y-3">
    <Field label="Relationship"><input className="input" list={listId} value={relation || ''} maxLength={120}
      onChange={(e) => onChange({ referredRelation: e.target.value })} placeholder="Select or enter relationship" />
      <datalist id={listId}>{relations.map((r) => <option key={r} value={r} />)}</datalist></Field>
    {relationships.error && <p role="alert">{relationships.error}</p>}
    {referringId ? <div className="flex items-center gap-2 text-sm"><strong>Referring patient {referringId}</strong>
      <button type="button" className="btn-outline btn-sm" onClick={() => { setSearch(''); onChange({ referredPatientId: '' }) }}>Clear</button></div> :
      <Field label="Find referring patient"><input className="input" value={search} placeholder="Name, ID or phone" onChange={(e) => setSearch(e.target.value)} /></Field>}
    {!referringId && q.length >= 2 && patients.error && <p role="alert">{patients.error}</p>}
    {!referringId && q.length >= 2 && (patients.data?.patients || []).filter((p) => p.patient_id !== patientId).map((p) =>
      <button key={p.patient_id} type="button" className="block w-full rounded border p-2 text-left text-sm" onClick={() => onChange({ referredPatientId: p.patient_id })}>
        {p.name} · {p.patient_id}
      </button>)}
  </div>
}
