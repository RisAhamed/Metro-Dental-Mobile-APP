import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { Field, Retry } from './kit'
import { useClinic } from './ClinicContext'

const blankStage = () => ({ stageName: '', description: '', deadline: '', price: '', templateId: null })

function CatalogInput({ label, value, items = [], onChange, onSelect, onCreate, shade = false, required = false }) {
  const [open, setOpen] = useState(false)
  const [color, setColor] = useState('')
  const [busy, setBusy] = useState(false)
  const matches = items.filter((item) => item.name.toLowerCase().includes(value.trim().toLowerCase())).slice(0, 20)
  const exact = items.some((item) => item.name.toLowerCase() === value.trim().toLowerCase())
  const create = async () => {
    setBusy(true)
    try {
      const item = await onCreate(value.trim(), shade && color ? { hexColor: color } : {})
      if (item) { onSelect(item); setOpen(false); setColor('') }
    } finally { setBusy(false) }
  }
  return <div className="relative" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <Field label={label}><input className="input" value={value} required={required} maxLength={120} placeholder={'Search ' + label.toLowerCase() + '...'}
      onFocus={() => setOpen(true)} onChange={(event) => { onChange(event.target.value); setOpen(true) }}
      onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }} /></Field>
    {shade && exact && items.find((item) => item.name.toLowerCase() === value.trim().toLowerCase())?.hex_color &&
      <span className="mt-1 inline-block h-4 w-4 rounded-full border" style={{ backgroundColor: items.find((item) => item.name.toLowerCase() === value.trim().toLowerCase()).hex_color }} />}
    {open && <div className="mt-1 max-h-48 overflow-y-auto rounded-md border bg-white shadow-sm">
      {matches.map((item) => <button type="button" key={item.id} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-blue-50"
        onClick={() => { onSelect(item); setOpen(false) }}>{shade && item.hex_color && <span className="h-4 w-4 rounded-full border" style={{ backgroundColor: item.hex_color }} />}{item.name}</button>)}
      {!matches.length && <p className="px-3 py-2 text-sm text-gray-500">No matching items.</p>}
      {onCreate && value.trim() && !exact && <div className="space-y-2 border-t p-2">
        {shade && <label className="flex items-center gap-2 text-xs">Optional color <input type="color" value={color || '#ffffff'} onChange={(event) => setColor(event.target.value)} /></label>}
        <button type="button" className="text-sm text-blue-700" disabled={busy} onClick={create}>Add “{value.trim()}”</button>
      </div>}
    </div>}
  </div>
}

export default function LabOrderEditor({ clinicId, labs, order, onClose, onSaved }) {
  const { clinics } = useClinic()
  const [clinic, setClinic] = useState(clinicId)
  const [patient, setPatient] = useState(order ? { patient_id: order.patient_id, name: order.patient_name } : null)
  const [search, setSearch] = useState('')
  const query = useDebounced(search, 250)
  const patients = useApi('/api/clinic/patients', { search: query, limit: 10 }, { enabled: !patient && query.trim().length >= 2 })
  const visits = useApi('/api/clinic/patients/' + encodeURIComponent(patient?.patient_id || '') + '/visits', {}, { enabled: !!patient })
  const types = useApi('/api/clinic/lab-catalog/work-types')
  const shades = useApi('/api/clinic/lab-catalog/shades')
  const templates = useApi('/api/clinic/lab-catalog/stage-templates', { clinicId: clinic })
  const [form, setForm] = useState(() => ({
    labId: order?.lab_id || '', visitId: order?.visit_id || '', workDescription: order?.work_description || '',
    overallDueDate: order?.overall_due_date?.slice(0, 10) || '', workType: order?.work_type || '',
    workTypeId: order?.work_type_id || null, shade: order?.shade || '', shadeId: order?.shade_id || null,
    stages: order?.stages?.length ? order.stages.map((s) => ({ ...s, deadline: s.deadline?.slice(0, 10) || '' })) : [blankStage()],
  }))
  const [busy, setBusy] = useState(false)
  const change = (patch) => setForm((f) => ({ ...f, ...patch }))
  const stage = (i, patch) => setForm((f) => ({ ...f, stages: f.stages.map((s, j) => j === i ? { ...s, ...patch } : s) }))
  const createCatalog = async (key, name, extra = {}) => {
    if (!name.trim()) return null
    try {
      const { data } = await api.post('/api/clinic/lab-catalog/' + key, { name, clinicId: clinic, ...extra })
      if (key === 'work-types') types.reload()
      if (key === 'shades') shades.reload()
      if (key === 'stage-templates') templates.reload()
      return data
    } catch (e) { toast.error(errorMessage(e)); return null }
  }
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const body = { ...form, clinicId: clinic, patientId: patient?.patient_id }
      const result = order ? await api.put('/api/clinic/operations/lab-orders/' + order.order_id, body)
        : await api.post('/api/clinic/operations/lab-orders', body)
      toast.success('Lab order saved'); onSaved(order?.order_id || result.data.orderId)
    } catch (error) { toast.error(errorMessage(error)) } finally { setBusy(false) }
  }
  const total = form.stages.reduce((sum, s) => sum + (Number(s.price) || 0), 0)
  return <form className="space-y-4" onSubmit={save}>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white py-3">
        <h2 className="text-xl font-semibold">{order ? 'Edit lab order' : 'New lab order'}</h2>
        <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
      <Field label="Clinic"><select className="input" disabled={!!order} value={clinic} onChange={(e) => { setClinic(e.target.value); change({ visitId: '' }) }}>
        {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
      </select></Field>
      <Field label="Patient">
        {patient ? <div className="flex items-center justify-between gap-2"><strong>{patient.name} · {patient.patient_id}</strong>
          {!order && <button type="button" className="btn-ghost btn-sm" onClick={() => { setPatient(null); change({ visitId: '' }) }}>Change</button>}</div> :
          <input className="input" required value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, ID or phone" />}
      </Field>
      {!patient && (patients.data?.patients || []).map((p) => <button type="button" key={p.patient_id} className="btn-outline btn-sm block" onClick={() => { setPatient(p); setSearch('') }}>{p.name} · {p.patient_id}</button>)}
      {patients.error && <Retry message={patients.error} onRetry={patients.reload} />}
      {patient && <><CatalogInput label="Visit ID (optional)" value={form.visitId} items={(visits.data?.visits || []).filter((v) => v.clinic_id === clinic)
        .map((v) => ({ id: v.visit_id, name: v.visit_id + ' · ' + (v.visit_date?.slice(0, 10) || '') }))}
        onChange={(visitId) => change({ visitId })} onSelect={(v) => change({ visitId: v.id })} />
        {visits.error && <Retry message={visits.error} onRetry={visits.reload} />}</>}
      <Field label="Lab"><select className="input" required value={form.labId} onChange={(e) => change({ labId: e.target.value })}>
        <option value="">Select lab</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select></Field>
      <Field label="Overall due date"><input type="date" className="input" value={form.overallDueDate} onChange={(e) => change({ overallDueDate: e.target.value })} /></Field>
      {[
        ['Work type', 'workType', 'workTypeId', 'work-types', types],
        ['Shade', 'shade', 'shadeId', 'shades', shades],
      ].map(([label, key, idKey, catalog, state]) => <div key={key}>
        <CatalogInput label={label} value={form[key]} items={state.data?.items || []} shade={key === 'shade'}
          onChange={(value) => change({ [key]: value, [idKey]: (state.data?.items || []).find((item) => item.name === value)?.id || null })}
          onSelect={(item) => change({ [key]: item.name, [idKey]: item.id })}
          onCreate={(name, extra) => createCatalog(catalog, name, extra)} />
        {state.error && <Retry message={state.error} onRetry={state.reload} />}
      </div>)}
      <Field label="Work description"><textarea className="input" required maxLength={2000} value={form.workDescription} onChange={(e) => change({ workDescription: e.target.value })} /></Field>
      <div className="flex items-center justify-between"><h3 className="font-semibold">Stages</h3>
        <button type="button" className="btn-outline btn-sm" disabled={form.stages.length >= 30} onClick={() => change({ stages: [...form.stages, blankStage()] })}>Add stage</button></div>
      {templates.error && <Retry message={templates.error} onRetry={templates.reload} />}
      {form.stages.map((s, i) => <fieldset key={s.stageId || i} disabled={s.status === 'COMPLETED'} className="space-y-2 rounded-lg border border-border p-3">
        <strong>Stage {i + 1}{s.status === 'COMPLETED' ? ' · Completed' : ''}</strong>
        <CatalogInput label="Stage name" required value={s.stageName} items={templates.data?.items || []}
          onChange={(value) => stage(i, { stageName: value, templateId: null })}
          onSelect={(tpl) => stage(i, { templateId: tpl.id, stageName: tpl.name, description: tpl.description || s.description || '' })} />
        <Field label="Description"><input className="input" value={s.description || ''} onChange={(e) => stage(i, { description: e.target.value })} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Deadline"><input className="input" type="date" value={s.deadline || ''} onChange={(e) => stage(i, { deadline: e.target.value })} /></Field>
          <Field label="Price (₹)"><input className="input" type="number" min="0" step=".01" value={s.price ?? ''} onChange={(e) => stage(i, { price: e.target.value })} /></Field>
        </div>
        <button type="button" className="btn-ghost btn-sm" disabled={!s.stageName.trim()} onClick={async () => {
          const tpl = await createCatalog('stage-templates', s.stageName, { description: s.description })
          if (tpl) stage(i, { templateId: tpl.id })
        }}>Save as template</button>
        {form.stages.length > 1 && <button type="button" className="btn-ghost btn-sm" onClick={() => change({ stages: form.stages.filter((_, j) => i !== j) })}>Remove stage</button>}
      </fieldset>)}
      <p className="font-semibold">Stage total ₹{total.toLocaleString('en-IN')}</p>
      <button className="btn-primary" disabled={busy || !patient}>Save order</button>
    </form>
}
