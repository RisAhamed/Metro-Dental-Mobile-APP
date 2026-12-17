import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { Modal } from '../../components/ui'

export default function PrescriptionLibrary({ clinicId, role, userId, onDrug, onTemplate, onSaveTemplate, canSave }) {
  const [tab, setTab] = useState('drugs')
  const [search, setSearch] = useState('')
  const [drugName, setDrugName] = useState(null)
  const [busy, setBusy] = useState(false)
  const q = useDebounced(search, 300)
  const drugs = useApi('/api/clinic/drugs', { search: q }, { enabled: tab === 'drugs' })
  const templates = useApi('/api/clinic/prescription-templates', { clinicId }, { enabled: tab === 'templates' && Boolean(clinicId) })
  const addDrug = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/drugs', { name: drugName }); setDrugName(null); drugs.reload(); toast.success('Drug added') }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  const remove = async (id) => {
    if (!window.confirm('Remove this prescription template?')) return
    try { await api.delete('/api/clinic/prescription-templates/' + encodeURIComponent(id)); templates.reload(); toast.success('Template removed') }
    catch (error) { toast.error(errorMessage(error)) }
  }
  const canDelete = (t) => ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(role) || (role === 'GENERAL_DOCTOR' && t.created_by === userId)
  return <aside className="card mb-4 space-y-3 p-4" aria-label="Prescription library">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-2">{['drugs', 'templates'].map((t) => <button type="button" key={t} className={tab === t ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setTab(t)}>{t === 'drugs' ? 'Drugs' : 'Templates'}</button>)}</div>
      {tab === 'drugs' ? <button className="btn-outline btn-sm" onClick={() => setDrugName('')}>Add drug</button> :
        <button className="btn-outline btn-sm" disabled={!canSave} onClick={onSaveTemplate}>Save current as template</button>}
    </div>
    {tab === 'drugs' ? <>
      <input className="input" placeholder="Search drugs" value={search} onChange={(e) => setSearch(e.target.value)} />
      {drugs.error && <p role="alert">{drugs.error}</p>}
      <div className="max-h-44 overflow-y-auto">{(drugs.data?.drugs || []).map((d) => <button type="button" key={d.id} className="block w-full border-b p-2 text-left text-sm hover:bg-secondary" onClick={() => onDrug(d)}>{d.name}</button>)}</div>
      {!drugs.loading && !drugs.data?.drugs.length && <p className="text-sm text-ink-500">No drugs found.</p>}
    </> : <>
      {templates.error && <p role="alert">{templates.error}</p>}
      {(templates.data?.templates || []).map((t) => <div key={t.template_id} className="flex items-center justify-between gap-2 border-b py-2">
        <button type="button" className="text-left text-sm text-blue-700" onClick={() => onTemplate(t)}><strong>{t.name}</strong>{t.description && <span className="block text-ink-500">{t.description}</span>}</button>
        {canDelete(t) && <button type="button" className="btn-ghost btn-sm" onClick={() => remove(t.template_id)}>Remove</button>}
      </div>)}
      {!templates.loading && !templates.data?.templates.length && <p className="text-sm text-ink-500">No templates for this clinic.</p>}
    </>}
    {drugName !== null && <Modal title="Add drug" onClose={() => setDrugName(null)}><form className="space-y-3" onSubmit={addDrug}>
      <input className="input" required maxLength={120} value={drugName} onChange={(e) => setDrugName(e.target.value)} placeholder="Drug name" />
      <button className="btn-primary" disabled={busy || !drugName.trim()}>Save drug</button>
    </form></Modal>}
  </aside>
}
