import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { Modal } from '../../components/ui'
import SectionPagination from './SectionPagination'

export default function PrescriptionLibrary({ clinicId, role, userId, onDrug, onTemplate, onSaveTemplate, canSave }) {
  const [tab, setTab] = useState('drugs')
  const [search, setSearch] = useState('')
  const [templateSearch, setTemplateSearch] = useState('')
  const [drugName, setDrugName] = useState(null)
  const [busy, setBusy] = useState(false)
  const [drugPage, setDrugPage] = useState(1)
  const [templatePage, setTemplatePage] = useState(1)
  const q = useDebounced(search, 300)
  const templateQuery = useDebounced(templateSearch.trim(), 300)
  const drugs = useApi('/api/clinic/drugs', { search: q, clinicId, page: drugPage }, { enabled: tab === 'drugs' && Boolean(clinicId) })
  const recent = useApi('/api/clinic/drugs', { sort: 'recent', clinicId }, { enabled: tab === 'drugs' && Boolean(clinicId) })
  const templates = useApi('/api/clinic/prescription-templates', { clinicId, search: templateQuery || undefined, page: templatePage }, { enabled: tab === 'templates' && Boolean(clinicId) })
  const addDrug = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/drugs', { name: drugName, clinicId }); setDrugName(null); drugs.reload(); recent.reload(); toast.success('Drug added') }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  const remove = async (id) => {
    if (!window.confirm('Remove this prescription template?')) return
    try { await api.delete('/api/clinic/prescription-templates/' + encodeURIComponent(id)); templates.reload(); toast.success('Template removed') }
    catch (error) { toast.error(errorMessage(error)) }
  }
  const visibleTemplates = templates.data?.templates || []
  const canDelete = (t) => ['SUPER_ADMIN', 'CLINIC_ADMIN'].includes(role) || (role === 'GENERAL_DOCTOR' && t.created_by === userId)
  return <aside className="card mb-4 space-y-3 p-4" aria-label="Prescription library">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-2">{['drugs', 'templates'].map((t) => <button type="button" key={t} className={tab === t ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setTab(t)}>{t === 'drugs' ? 'Drugs' : 'Templates'}</button>)}</div>
      {tab === 'drugs' ? <button type="button" className="btn-outline btn-sm" onClick={() => setDrugName('')}>Add drug</button> :
        <button type="button" className="btn-outline btn-sm" disabled={!canSave} onClick={onSaveTemplate}>Save current as template</button>}
    </div>
    {tab === 'drugs' ? <>
      <input className="input" placeholder="Search drugs" value={search} onChange={(e) => { setSearch(e.target.value); setDrugPage(1) }} />
      {drugs.error && <p role="alert">{drugs.error}</p>}
      {!q && <DrugList title="Recent drugs" drugs={(recent.data?.drugs || []).slice(0, 10)} onDrug={onDrug} />}
      <DrugList title="All drugs" drugs={drugs.data?.drugs || []} onDrug={onDrug} />
      {!drugs.loading && !drugs.error && <SectionPagination page={drugPage} hasMore={drugs.data?.hasMore} onPage={setDrugPage} label="Drug catalog pages" />}
      {!drugs.loading && !drugs.data?.drugs.length && <p className="text-sm text-ink-500">No drugs found.</p>}
    </> : <>
      <input className="input" aria-label="Search templates" placeholder="Search templates" value={templateSearch} onChange={(e) => { setTemplateSearch(e.target.value); setTemplatePage(1) }} />
      {templates.loading && <p className="text-sm text-gray-500">Loading templates...</p>}
      {templates.error && <div role="alert"><p>{templates.error}</p><button type="button" className="btn-outline btn-sm" onClick={templates.reload}>Retry</button></div>}
      {visibleTemplates.map((t) => <div key={t.template_id} className="flex items-center justify-between gap-2 border-b py-2">
        <button type="button" className="text-left text-sm text-blue-700" onClick={() => onTemplate(t)}><strong>{t.name}</strong>{t.description && <span className="block text-ink-500">{t.description}</span>}</button>
        {canDelete(t) && <button type="button" className="btn-ghost btn-sm" onClick={() => remove(t.template_id)}>Remove</button>}
      </div>)}
      {!templates.loading && !templates.error && !visibleTemplates.length && <p className="text-sm text-ink-500">{templateSearch.trim() ? 'No matching templates.' : 'No templates for this clinic.'}</p>}
      {!templates.loading && !templates.error && <SectionPagination page={templatePage} hasMore={templates.data?.hasMore} onPage={setTemplatePage} label="Prescription template pages" />}
    </>}
    {drugName !== null && <Modal title="Add drug" onClose={() => setDrugName(null)}><form className="space-y-3" onSubmit={addDrug}>
      <input className="input" required maxLength={120} value={drugName} onChange={(e) => setDrugName(e.target.value)} placeholder="Drug name" />
      <button type="submit" className="btn-primary" disabled={busy || !drugName.trim()}>Save drug</button>
    </form></Modal>}
  </aside>
}

function DrugList({ title, drugs, onDrug }) {
  return <section>
    <h3 className="border-b py-2 text-xs font-semibold uppercase text-gray-500">{title}</h3>
    <div className="max-h-64 overflow-y-auto">{drugs.map((d) => <div key={d.id} className="flex items-center justify-between gap-2 border-b py-1">
      <span className="text-sm">{d.name}</span>
      <button type="button" className="btn-ghost btn-sm" aria-label={'Add ' + d.name} onClick={() => onDrug(d)}>+</button>
    </div>)}</div>
  </section>
}
