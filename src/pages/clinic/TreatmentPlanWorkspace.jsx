import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, Retry, dateIST } from './kit'
import ClinicPrint from './ClinicPrint'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

export default function TreatmentPlanWorkspace({ patientId }) {
  const { clinicName } = useClinic()
  const { canClinical } = useAuth()
  const state = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/sections/treatment-plans')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const [payment, setPayment] = useState(null)
  const changeStatus = async (planId, index, status) => {
    try { await api.post('/api/clinic/operations/treatment-plans/' + planId + '/procedure-status', { index, status }); toast.success('Procedure updated'); state.reload() }
    catch (error) { toast.error(errorMessage(error)) }
  }
  const [invoicePlan, setInvoicePlan] = useState(null)
  return <>
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Treatment plans</h2>
      {canClinical && <button className="btn-primary btn-sm" onClick={() => setAdding(true)}>Add treatment plan</button>}</div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading plans..." /> : !state.data?.records.length ? <Empty text="No treatment plans recorded." /> :
      <div className="space-y-3">{state.data.records.map((p) => <PlanCard key={p.plan_id} plan={p} clinicName={clinicName} canClinical={canClinical}
        changeStatus={changeStatus} onEdit={() => setEditing(p)} onInvoice={() => setInvoicePlan(p)} onPayment={() => setPayment(p)} />)}</div>}
    {adding && <PlanForm patientId={patientId} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); state.reload() }} />}
    {editing && <PlanForm patientId={patientId} plan={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload() }} />}
    {payment && <PlanPayment plan={payment} onClose={() => setPayment(null)} onSaved={() => { setPayment(null); state.reload() }} />}
    {invoicePlan && <InvoiceForm plan={invoicePlan} onClose={() => setInvoicePlan(null)} onSaved={() => { setInvoicePlan(null); state.reload() }} />}
  </>
}

function PlanCard({ plan: p, clinicName, canClinical, changeStatus, onEdit, onInvoice, onPayment }) {
  const [expanded, setExpanded] = useState(false)
  const lines = p.procedures || []
  const paid = lines.reduce((sum, line) => sum + Number(line.amountPaid || 0), 0)
  const completed = lines.filter((line) => line.status === 'COMPLETED').length
  return <article className="card p-4">
        <div className="flex justify-between gap-2"><strong>{p.title || p.plan_id}</strong><Badge>{p.status}</Badge></div>
        <p className="text-sm text-gray-500">{clinicName(p.clinic_id)} · {dateIST(p.created_at)}</p>
        <button className="btn-outline btn-sm mt-2" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? 'Close details' : 'View plan details'}</button>
        {expanded && <div className="mt-3 space-y-3">
        <p className="text-sm">{completed} of {lines.length} procedures completed</p>
        <ul className="space-y-2">{lines.map((line, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-3 border-b pb-2 text-sm"><div><strong>{line.procedureName}</strong><p>Qty {line.qty} · Unit {money(line.unitCost)} · Discount {money(line.discount)} · Total {money(line.total)}</p>
          <p>Teeth {line.isFullMouth ? 'Full mouth' : (line.toothNumbers || []).join(', ') || '—'} · Paid {money(line.amountPaid)}</p>
          {line.notes && <p>{line.notes}</p>}{line.completedAt && <p>Completed {dateIST(line.completedAt)} {line.completedByName}</p>}</div>
          {canClinical ? <select className="input !w-auto" aria-label="Procedure status" value={line.status || 'PENDING'} onChange={(e) => changeStatus(p.plan_id, i, e.target.value)}>{['PENDING', 'IN_PROGRESS', 'COMPLETED'].map((s) => <option key={s}>{s}</option>)}</select> : <Badge>{line.status || 'PENDING'}</Badge>}</li>)}</ul>
        <p className="font-semibold">Total {money(p.grand_total)} · Paid {money(paid)} · Due {money(Math.max(0, Number(p.grand_total) - paid))}</p>
        {p.notes && <p className="text-sm">{p.notes}</p>}
        <div className="flex flex-wrap gap-2"><ClinicPrint>
          <h1>Metro Dental Clinic</h1><h2>Treatment Plan Estimate</h2>
          <p>{p.title || p.plan_id} · {clinicName(p.clinic_id)} · {dateIST(p.created_at)}</p>
          <table><thead><tr>{['Procedure','Qty','Unit cost','Discount','Total','Teeth','Status'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{lines.map((l,i) => <tr key={i}><td>{l.procedureName}</td><td>{l.qty}</td><td>{money(l.unitCost)}</td><td>{money(l.discount)}</td><td>{money(l.total)}</td><td>{l.isFullMouth ? 'Full mouth' : (l.toothNumbers || []).join(', ')}</td><td>{l.status}</td></tr>)}</tbody></table>
          <p>Total {money(p.grand_total)} · Paid {money(paid)}</p><p>{p.notes}</p>
        </ClinicPrint>
        {canClinical && <><button className="btn-outline btn-sm" onClick={onEdit}>Edit plan</button><button className="btn-outline btn-sm" onClick={onInvoice}>Generate invoice</button>
          <button className="btn-outline btn-sm" onClick={onPayment}>Record plan payment</button></>}</div>
        </div>}
      </article>
}

function InvoiceForm({ plan, onClose, onSaved }) {
  const [indices, setIndices] = useState([]), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { const { data } = await api.post('/api/clinic/operations/treatment-plans/' + plan.plan_id + '/invoice', { indices }); toast.success('Invoice ' + data.invoiceId + ' created'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Generate invoice" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="text-sm">Select unbilled procedures. Leave all unchecked to invoice all remaining procedures.</p>
    {(plan.procedures || []).map((p, i) => <label key={i} className="flex gap-2 text-sm"><input type="checkbox" checked={indices.includes(i)} onChange={(e) => setIndices(e.target.checked ? [...indices, i] : indices.filter((n) => n !== i))} />{p.procedureName} · {money(p.total)}</label>)}
    {indices.length > 0 && <p>Selected total {money(indices.reduce((s, i) => s + Number(plan.procedures[i].total), 0))}</p>}
    <button className="btn-primary" disabled={busy}>Generate invoice</button>
  </form></Modal>
}

function PlanPayment({ plan, onClose, onSaved }) {
  const [amount, setAmount] = useState(''), [mode, setMode] = useState('CASH')
  const [indices, setIndices] = useState([]), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/treatment-plans/' + plan.plan_id + '/payment', { amount, mode, indices }); toast.success('Payment recorded'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Record treatment plan payment" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="text-sm">Select procedures to allocate the payment. With no selection, balances are paid in order. Use the invoice payment screen after generating an invoice.</p>
    {(plan.procedures || []).map((p, i) => <label key={i} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={indices.includes(i)} onChange={(e) => setIndices(e.target.checked ? [...indices, i] : indices.filter((n) => n !== i))} />
      {p.procedureName} · Due {money(Number(p.total) - Number(p.amountPaid || 0))}</label>)}
    <input className="input" required type="number" min=".01" step=".01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
    <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{['CASH','GPAY','PAYTM','DEBIT_CARD','CREDIT_CARD','OTHER'].map((m) => <option key={m}>{m}</option>)}</select>
    <button className="btn-primary" disabled={busy}>Save payment</button>
  </form></Modal>
}

function PlanForm({ patientId, plan, onClose, onSaved }) {
  const { clinicId, clinics } = useClinic()
  const [clinic, setClinic] = useState(plan?.clinic_id || clinicId)
  const [title, setTitle] = useState(plan?.title || '')
  const [notes, setNotes] = useState(plan?.notes || '')
  const [status, setStatus] = useState(plan?.status || 'DRAFT')
  const [lines, setLines] = useState((plan?.procedures || []).map((p) => ({ ...p, name: p.procedureName, teeth: (p.toothNumbers || []).join(',') })))
  const [busy, setBusy] = useState(false)
  const catalog = useApi('/api/clinic/lists/procedures', { clinicId: clinic })
  const add = (id) => {
    const item = catalog.data?.items.find((p) => p.id === id)
    if (item) setLines([...lines, { procedureId: id, name: item.name, qty: 1, unitCost: item.defaultCost || 0, discount: 0, teeth: '' }])
  }
  const update = (i, patch) => setLines((old) => old.map((line, n) => n === i ? { ...line, ...patch } : line))
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const body = { patientId, clinicId: clinic, title, notes, status,
        procedures: lines.map((l) => ({ ...l, toothNumbers: l.teeth ? l.teeth.split(',').map((n) => Number(n.trim())) : null })) }
      if (plan) await api.put('/api/clinic/operations/treatment-plans/' + plan.plan_id, body)
      else await api.post('/api/clinic/operations/treatment-plans', body)
      toast.success('Treatment plan saved'); onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={plan ? 'Edit treatment plan' : 'Add treatment plan'} onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block text-sm">Clinic<select className="input" disabled={Boolean(plan)} value={clinic} onChange={(e) => { setClinic(e.target.value); setLines([]) }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>
    <label className="block text-sm">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="block text-sm">Status<select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'].map((s) => <option key={s}>{s}</option>)}</select></label>
    <label className="block text-sm">Add procedure<select className="input" value="" onChange={(e) => add(e.target.value)}><option value="">Select procedure</option>{(catalog.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {lines.map((l, i) => <div key={i} className="space-y-2 rounded border p-3"><strong>{l.name}</strong>
      <div className="grid grid-cols-3 gap-2">{[['qty', 'Quantity'], ['unitCost', 'Unit cost'], ['discount', 'Discount']].map(([key, label]) => <label key={key} className="text-xs">{label}<input className="input" type="number" disabled={key === 'qty' && l.isMultiplyCost} min={key === 'qty' ? 1 : 0} step={key === 'qty' ? 1 : '.01'} required value={l[key]} onChange={(e) => update(i, { [key]: e.target.value })} /></label>)}</div>
      <ToothSelector selected={l.teeth ? l.teeth.split(',').filter(Boolean) : []} onChange={(teeth, full, forceMultiply) => update(i, {
        teeth: teeth.join(','), isFullMouth: full, ...(forceMultiply ? { isMultiplyCost: true } : {}),
        ...(l.isMultiplyCost || forceMultiply ? { qty: Math.max(1, teeth.length) } : {}),
      })} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(l.isMultiplyCost)} onChange={(e) => update(i, {
        isMultiplyCost: e.target.checked, ...(e.target.checked && l.teeth ? { qty: l.teeth.split(',').length } : {}),
      })} /> Multiply cost by selected teeth</label>
      <input className="input" placeholder="Procedure notes" value={l.notes || ''} onChange={(e) => update(i, { notes: e.target.value })} />
      <button type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</button>
    </div>)}
    <p>Total {money(lines.reduce((s, l) => s + Number(l.qty) * Number(l.unitCost) - Number(l.discount), 0))}</p>
    <label className="block text-sm">Notes<textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy}>Save treatment plan</button>
  </form></Modal>
}

const teethByMode = {
  adult: [[18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28], [48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38]],
  child: [[55,54,53,52,51,61,62,63,64,65], [85,84,83,82,81,71,72,73,74,75]],
}
function ToothSelector({ selected, onChange }) {
  const [mode, setMode] = useState('adult')
  const rows = teethByMode[mode].map((r) => r.map(String))
  const all = rows.flat(), full = all.every((t) => selected.includes(t))
  const toggle = (t) => {
    const next = selected.includes(t) ? selected.filter((v) => v !== t) : [...selected, t]
    onChange(next, all.every((v) => next.includes(v)))
  }
  return <div className="space-y-2 rounded bg-gray-50 p-2">
    <div className="flex flex-wrap gap-2">{['adult', 'child'].map((m) => <button type="button" key={m} className={mode === m ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setMode(m)}>{m}</button>)}
      <button type="button" className="btn-outline btn-sm" onClick={() => onChange(full ? selected.filter((t) => !all.includes(t)) : [...new Set([...selected, ...all])], !full, !full)}>Full mouth</button></div>
    {rows.map((row, i) => <div className="flex flex-wrap justify-center gap-1" key={i}>{row.map((t) => <button type="button" key={t} aria-pressed={selected.includes(t)}
      className={'rounded border px-2 py-1 text-xs ' + (selected.includes(t) ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white')} onClick={() => toggle(t)}>{t}</button>)}</div>)}
  </div>
}
