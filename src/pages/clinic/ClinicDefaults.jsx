import { useState } from 'react'
import api, { errorMessage } from '../../lib/api'
import { Modal } from '../../components/ui'

const choices = [
  ['settings', 'Settings lists', 'Appointment categories, patient groups, referrals, conditions, surgery types, Sunday tasks and inventory categories.'],
  ['labCatalog', 'Lab catalogs', 'Work types, stage templates and shades.'],
  ['procedures', 'Procedure catalog', 'Shared procedures and suggested prices. Review prices before use.'],
  ['drugs', 'Drug catalog', 'Shared reference drug names. Review entries before clinical use.'],
  ['sampleLabs', 'Sample labs', 'Example lab names and contact details from the reference.'],
]

export default function ClinicDefaults({ clinics, clinicId, onDone }) {
  const [open, setOpen] = useState(false)
  const [selectedClinic, setSelectedClinic] = useState(clinicId)
  const [groups, setGroups] = useState(['settings'])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/api/clinic/settings/seed', { clinicId: selectedClinic, groups })
      setResult(data.counts)
      onDone()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return <div className="card mb-5 p-4">
    <h2 className="font-semibold">Default data</h2>
    <p className="mb-3 text-sm text-gray-500">Add missing reference entries. Existing entries and prices are kept.</p>
    <button className="btn-secondary btn-sm" onClick={() => { setResult(null); setError(''); setOpen(true) }}>Set up defaults</button>
    {open && <Modal title="Set up default data" onClose={() => { if (!busy) setOpen(false) }}>
      <div className="space-y-3">
        {result ? <>
          <p className="text-sm">Added these entries. A zero means no new entries were needed.</p>
          <ul className="max-h-60 overflow-auto text-sm">{Object.entries(result).map(([key, count]) => <li key={key}>{key.replace(/([A-Z])/g, ' $1')} — {count}</li>)}</ul>
          <button className="btn-primary w-full" onClick={() => setOpen(false)}>Done</button>
        </> : <>
          <label className="block text-sm">Clinic for patient groups and appointment categories
            <select className="input" value={selectedClinic} onChange={(e) => setSelectedClinic(e.target.value)} disabled={busy}>
              {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
            </select>
          </label>
          <p className="text-xs text-gray-500">Other selected catalogs are shared across clinics.</p>
          {choices.map(([key, title, description]) => <label key={key} className="flex items-start gap-2 rounded border p-2 text-sm">
            <input type="checkbox" checked={groups.includes(key)} disabled={busy} onChange={(e) => setGroups(e.target.checked ? [...groups, key] : groups.filter((g) => g !== key))} />
            <span><strong>{title}</strong><span className="block text-xs text-gray-500">{description}</span></span>
          </label>)}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !groups.length || !selectedClinic} onClick={save}>{busy ? 'Adding…' : 'Add missing entries'}</button>
        </>}
      </div>
    </Modal>}
  </div>
}
