import { useState } from 'react'
import { useApi, useDebounced } from '../../lib/useApi'
import { Field } from './kit'

export default function BookingPatientSearch({ onSelect, onRegister }) {
  const [values, setValues] = useState({ search: '', id: '', phone: '' })
  const [active, setActive] = useState('')
  const query = useDebounced(values[active]?.trim() || '', 300)
  const results = useApi('/api/clinic/patients', { search: query, limit: 10 }, { enabled: query.length >= 2 })
  const fields = [
    ['search', 'Search patients', 'Name, ID or phone'],
    ['id', 'Patient ID', 'Type to search by ID'],
    ['phone', 'Mobile number', 'Type to search by phone'],
  ]
  const renderField = ([key, label, placeholder]) => <div key={key} className="relative">
    <Field label={label}><input className="input" type={key === 'phone' ? 'tel' : 'text'} value={values[key]}
      placeholder={placeholder} autoComplete="off" onFocus={() => setActive(key)}
      onChange={(event) => { setActive(key); setValues((old) => ({ ...old, [key]: event.target.value })) }}
      onKeyDown={(event) => { if (event.key === 'Escape') setActive('') }} /></Field>
    {active === key && query.length >= 2 && query === values[key].trim() && <div className="absolute left-0 right-0 z-20 max-h-56 overflow-y-auto rounded border bg-white shadow-lg">
      {results.loading ? <p className="p-3 text-sm">Searching…</p> : results.error ? <button type="button" className="p-3 text-sm text-red-700" onClick={results.reload}>Retry search</button> :
        !results.data?.patients?.length ? <p className="p-3 text-sm text-gray-500">No matching patients.</p> :
          results.data.patients.map((patient) => <button key={patient.patient_id} type="button" className="block w-full border-b p-3 text-left text-sm hover:bg-blue-50"
            onClick={() => onSelect(patient)}><strong>{patient.name}</strong><span className="block text-gray-600">{patient.patient_id} · {patient.primary_phone || 'No phone'}</span></button>)}
    </div>}
  </div>
  return <div className="space-y-3">
    {renderField(fields[0])}
    <div className="grid gap-3 sm:grid-cols-2">{fields.slice(1).map(renderField)}</div>
    <button type="button" className="text-sm text-blue-700" onClick={onRegister}>Register new patient</button>
  </div>
}
