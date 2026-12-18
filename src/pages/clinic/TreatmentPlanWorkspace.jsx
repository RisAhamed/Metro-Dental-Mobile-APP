import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, Retry, dateIST } from './kit'
import DocumentActions from './DocumentActions'
import ClinicDocumentHeader from './ClinicDocumentHeader'
import SectionPagination from './SectionPagination'
import { protectedPlanIndices, requiredPlanPrefix } from '../../../shared/plan-edit'
import { DENTAL_TEETH, isFullMouth, toggleFullMouth } from '../../../shared/dental-teeth'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

export function TreatmentPlanDetail() {
  const { patientId, planId } = useParams()
  return <TreatmentPlanWorkspace patientId={patientId} planId={planId} />
}

export default function TreatmentPlanWorkspace({ patientId, planId }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { clinicName, clinics } = useClinic()
  const { canClinical } = useAuth()
  const base = '/api/clinic/patients/' + encodeURIComponent(patientId)
  const selectedPlan = planId || params.get('plan')
  const [page, setPage] = useState(1)
  const state = useApi(selectedPlan ? base + '/treatment-plans/' + encodeURIComponent(selectedPlan) : base + '/sections/treatment-plans', selectedPlan ? {} : { page })
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const [editingDetails, setEditingDetails] = useState(null)
  const [payment, setPayment] = useState(null)
  const [completion, setCompletion] = useState(null)
  const changeStatus = async (planId, index, status, payment) => {
    try { await api.post('/api/clinic/operations/treatment-plans/' + planId + '/procedure-status', { index, status, payment }); toast.success('Procedure updated'); state.reload(); setCompletion(null); return true }
    catch (error) { toast.error(errorMessage(error)) }
    return false
  }
  const [invoicePlan, setInvoicePlan] = useState(null)
  const plans = state.data?.records || []
  const visiblePlans = selectedPlan ? plans.filter((plan) => plan.plan_id === selectedPlan) : plans
  if (adding || editing) return <PlanForm patientId={patientId} plan={editing} onClose={() => { setAdding(false); setEditing(null) }}
    onSaved={() => { setAdding(false); setEditing(null); state.reload() }} />
  return <>
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{selectedPlan ? 'Treatment plan details' : 'Treatment plans'}</h2>
      {selectedPlan ? (planId ? <Link className="btn-outline btn-sm" to={`/clinic/patients/${patientId}?tab=treatment-plans`}>Back to plans</Link> :
        <button className="btn-outline btn-sm" onClick={() => setParams({ tab: 'treatment-plans' })}>Back to plans</button>) : canClinical && <button className="btn-primary btn-sm" onClick={() => setAdding(true)}>Add treatment plan</button>}</div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading plans..." /> : !visiblePlans.length ? <Empty text={selectedPlan ? 'Treatment plan not found.' : 'No treatment plans recorded.'} /> :
      <div className="space-y-3">{visiblePlans.map((p) => <PlanCard key={p.plan_id} plan={p} clinicName={clinicName} canClinical={canClinical && clinics.some((c) => c.clinicId === p.clinic_id)} detailed={Boolean(selectedPlan)}
        patientId={patientId} onView={() => setParams({ tab: 'treatment-plans', plan: p.plan_id })} changeStatus={changeStatus} onComplete={(index) => setCompletion({ plan: p, index })}
        onEdit={() => setEditing(p)} onEditDetails={() => setEditingDetails(p)} onInvoice={(indices) => setInvoicePlan({ plan: p, indices })} onPayment={() => setPayment(p)} />)}</div>}
    {!selectedPlan && !state.loading && !state.error && <SectionPagination page={page} hasMore={state.data?.hasMore} onPage={setPage} />}
    {editingDetails && <PlanDetailsForm plan={editingDetails} onClose={() => setEditingDetails(null)}
      onSaved={() => { setEditingDetails(null); state.reload() }} />}
    {payment && <PlanPayment plan={payment} onClose={() => setPayment(null)} onSaved={() => { setPayment(null); state.reload() }} />}
    {completion && <CompleteProcedure {...completion} onClose={() => setCompletion(null)}
      onSave={(payment) => changeStatus(completion.plan.plan_id, completion.index, 'COMPLETED', payment)} />}
    {invoicePlan && <InvoiceForm plan={invoicePlan.plan} initialIndices={invoicePlan.indices} onClose={() => setInvoicePlan(null)} onSaved={(invoiceId) => {
      setInvoicePlan(null); state.reload(); navigate(`/clinic/invoices/${invoiceId}`)
    }} />}
  </>
}

function PlanCard({ plan: p, patientId, onView, detailed, clinicName, canClinical, changeStatus, onComplete, onEdit, onEditDetails, onInvoice, onPayment }) {
  const [selected, setSelected] = useState([])
  const lines = p.procedures || []
  const paid = lines.reduce((sum, line) => sum + Number(line.amountPaid || 0), 0)
  const completed = lines.filter((line) => line.status === 'COMPLETED').length
  const available = lines.map((_, i) => i).filter((i) => !(p.linked_invoices || []).some((inv) => inv.indices.includes(i)))
  const toggle = (i) => setSelected((old) => old.includes(i) ? old.filter((n) => n !== i) : [...old, i])
  const due = Math.max(0, Math.round((Number(p.grand_total) - paid) * 100) / 100)
  const paymentStatus = paid > 0 ? (due > 0 ? 'PARTIALLY_PAID' : 'PAID') : 'UNPAID'
  return <article className="card p-4">
        <div className="flex justify-between gap-2"><strong className={detailed ? 'text-xl' : ''}>{p.title || 'Treatment plan'}</strong><Badge>{p.status}</Badge></div>
        <p className="text-sm text-gray-500">{p.plan_id} · {clinicName(p.clinic_id)} · {dateIST(p.created_at)}</p>
        {!detailed && <>
          {!!lines.length && <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-xs text-gray-500"><th>Procedure</th><th>Cost</th><th>Discount</th><th>Total</th></tr></thead>
            <tbody>{lines.map((l, i) => <tr key={i} className="border-t"><td className="py-2">{l.procedureName} {Number(l.qty) > 1 && `×${l.qty}`}</td><td>{money(Number(l.unitCost) * Number(l.qty))}</td><td>{money(l.discount)}</td><td>{money(l.total)}</td></tr>)}</tbody></table></div>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <p className="text-xs text-ink-500">Planned by {p.created_by_name || '—'}</p>
            <p className="text-sm">Estimated amount · <strong>{money(p.grand_total)}</strong></p>
            <button className="btn-outline btn-sm" onClick={onView}>View plan details</button>
          </div>
        </>}
        {detailed && <div className="mt-4 space-y-4">
        <section className="rounded-lg border p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-semibold">Procedures</h3><p className="text-xs text-ink-500">{completed} of {lines.length} completed</p></div>
            {canClinical && !!available.length && <button className="btn-primary btn-sm" disabled={!selected.length} onClick={() => onInvoice(selected)}>Generate invoice for selected ({selected.length})</button>}
          </div>
          {canClinical && !!available.length && <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={available.every((i) => selected.includes(i))} onChange={(e) => setSelected(e.target.checked ? available : [])} /> Select all unbilled ({selected.length} selected)</label>}
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead><tr className="bg-secondary text-xs uppercase text-ink-500">{['Select', 'Procedure', 'Qty', 'Unit cost', 'Discount', 'Total', 'Teeth', 'Status'].map((label) => <th key={label} className="border-b p-2">{label}</th>)}</tr></thead>
            <tbody>{lines.map((line, i) => <tr key={i} className={line.status === 'COMPLETED' ? 'border-b bg-green-50/40' : 'border-b'}>
              <td className="p-2"><input type="checkbox" aria-label={'Select ' + line.procedureName + ' for invoice'} disabled={!canClinical || !available.includes(i)} checked={selected.includes(i)} onChange={() => toggle(i)} /></td>
              <td className="p-2"><strong>{line.procedureName}</strong>{line.notes && <p className="whitespace-pre-wrap text-xs">{line.notes}</p>}
                {line.completedAt && <p className="text-xs text-green-700">Completed {dateIST(line.completedAt)} {line.completedByName}</p>}</td>
              <td className="p-2">{line.qty}</td><td className="p-2">{money(line.unitCost)}</td><td className="p-2 text-red-700">{money(line.discount)}</td>
              <td className="p-2 font-semibold">{money(line.total)}{Number(line.amountPaid) > 0 && <p className="text-xs font-normal text-green-700">Paid {money(line.amountPaid)}</p>}</td>
              <td className="p-2">{line.isFullMouth ? 'Full mouth' : (line.toothNumbers || []).join(', ') || '—'}</td>
              <td className="p-2"><ProcedureActions line={line} index={i} plan={p} canClinical={canClinical} changeStatus={changeStatus} onComplete={onComplete} /></td>
            </tr>)}</tbody>
          </table></div>
          <div className="space-y-3 md:hidden">{lines.map((line, i) => <article key={i} className="space-y-2 rounded-lg border p-3 text-sm">
            <div className="flex items-start justify-between gap-2"><strong>{line.procedureName}</strong>
              {canClinical && available.includes(i) && <label className="flex items-center gap-1"><input type="checkbox" checked={selected.includes(i)} onChange={() => toggle(i)} /> Invoice</label>}</div>
            <dl className="grid grid-cols-2 gap-2">{[['Quantity', line.qty], ['Unit cost', money(line.unitCost)], ['Discount', money(line.discount)],
              ['Total', money(line.total)], ['Teeth', line.isFullMouth ? 'Full mouth' : (line.toothNumbers || []).join(', ') || '—'],
              ['Paid', money(line.amountPaid)]].map(([label, value]) => <div key={label}><dt className="text-xs text-gray-500">{label}</dt><dd className="font-medium">{value}</dd></div>)}</dl>
            {line.notes && <p className="whitespace-pre-wrap">{line.notes}</p>}
            {line.completedAt && <p className="text-xs text-green-700">Completed {dateIST(line.completedAt)} {line.completedByName}</p>}
            <ProcedureActions line={line} index={i} plan={p} canClinical={canClinical} changeStatus={changeStatus} onComplete={onComplete} />
          </article>)}</div>
          {!lines.length && <p className="text-sm text-ink-500">No procedures in this plan.</p>}
        </section>
        <section className="rounded-lg border p-3">
          <h3 className="mb-3 font-semibold">Summary</h3>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">{[
            ['Total cost', money(p.total_cost)], ['Total discount', money(p.total_discount)], ['Grand total', money(p.grand_total)],
            ['Amount paid', money(paid)], ['Balance due', money(due)], ['Payment status', paymentStatus.replace('_', ' ')]
          ].map(([label, value]) => <div key={label} className="rounded-md bg-secondary p-3"><p className="text-xs text-ink-500">{label}</p><p className="font-semibold">{value}</p></div>)}</div>
        </section>
        {p.notes && <p className="text-sm">{p.notes}</p>}
        <div className="flex flex-wrap gap-2"><DocumentActions filename={p.plan_id + "-estimate"} label="Estimate PDF">
          <ClinicDocumentHeader /><h2>Treatment Plan Estimate / Quotation</h2>
          <p>Patient: {p.patient_name || '—'} · Patient ID: {patientId} · Plan: {p.plan_id}</p>
          <p>{p.title || p.plan_id} · {clinicName(p.clinic_id)} · {dateIST(p.created_at)}</p>
          <p>Status: {p.status} · Planned by: {p.created_by_name || '—'} · {completed}/{lines.length} completed</p>
          <table><thead><tr>{['Procedure','Qty','Unit cost','Discount','Total','Teeth','Status'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{lines.map((l,i) => <tr key={i}><td>{l.procedureName}{l.notes && <p style={{ whiteSpace: 'pre-wrap' }}>{l.notes}</p>}
              {l.completedAt && <p>Completed {dateIST(l.completedAt)} {l.completedByName || ''}</p>}</td><td>{l.qty}</td><td>{money(l.unitCost)}</td><td>{money(l.discount)}</td><td>{money(l.total)}</td><td>{l.isFullMouth ? 'Full mouth' : (l.toothNumbers || []).join(', ')}</td><td>{l.status || 'PENDING'}</td></tr>)}</tbody></table>
          <p>Total cost {money(p.total_cost)} · Discount {money(p.total_discount)}</p>
          <p>Grand total {money(p.grand_total)} · Paid {money(paid)} · Due {money(Math.max(0, Number(p.grand_total) - paid))}</p>{p.notes && <p style={{ whiteSpace: 'pre-wrap' }}>Notes: {p.notes}</p>}
        </DocumentActions>
        {canClinical && <>{p.status !== 'COMPLETED' && <><button className="btn-outline btn-sm" onClick={onEdit}>Edit plan</button>
          <button className="btn-outline btn-sm" onClick={onEditDetails}>Edit title and notes</button></>}
          {!!available.length && <button className="btn-outline btn-sm" onClick={() => onInvoice(undefined)}>Generate invoice</button>}
          {available.some((i) => Number(lines[i].total) > Number(lines[i].amountPaid || 0)) && <button className="btn-outline btn-sm" onClick={onPayment}>Record plan payment</button>}</>}</div>
        </div>}
      </article>
}

function ProcedureActions({ line, index, plan, canClinical, changeStatus, onComplete }) {
  return <div className="flex flex-wrap items-center gap-2"><Badge>{line.status || 'PENDING'}</Badge>
    {canClinical && (!line.status || line.status === 'PENDING') && <button className="btn-outline btn-sm" onClick={() => changeStatus(plan.plan_id, index, 'IN_PROGRESS')}>Start</button>}
    {canClinical && line.status !== 'COMPLETED' && <button className="btn-outline btn-sm" onClick={() => onComplete(index)}>Complete</button>}
    {(plan.linked_invoices || []).filter((inv) => inv.indices.includes(index)).map((inv) => <Link key={inv.invoiceId} className="text-blue-700" to={`/clinic/invoices/${inv.invoiceId}`}>{inv.invoiceNumber}</Link>)}
  </div>
}

function PlanDetailsForm({ plan, onClose, onSaved }) {
  const [title, setTitle] = useState(plan.title || ''), [notes, setNotes] = useState(plan.notes || '')
  const [status, setStatus] = useState(plan.status || 'DRAFT'), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      await api.patch('/api/clinic/operations/treatment-plans/' + plan.plan_id + '/details', { title, notes, status })
      toast.success('Plan details saved'); onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Edit plan details" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="text-sm text-gray-600">Procedure progress and billing are preserved for this plan.</p>
    <label className="block text-sm">Title<input className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="block text-sm">Status<select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{['DRAFT','ACTIVE','PAUSED', ...((plan.procedures || []).length && plan.procedures.every((p) => p.status === 'COMPLETED') ? ['COMPLETED'] : [])].map((s) => <option key={s}>{s}</option>)}</select></label>
    <label className="block text-sm">Notes<textarea className="input" maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy}>Save details</button>
  </form></Modal>
}

function CompleteProcedure({ plan, index, onClose, onSave }) {
  const line = plan.procedures[index]
  const due = Math.max(0, Math.round((Number(line.total) - Number(line.amountPaid || 0)) * 100) / 100)
  const invoiced = (plan.linked_invoices || []).some((invoice) => invoice.indices.includes(index))
  const [record, setRecord] = useState(!invoiced && due > 0)
  const [amount, setAmount] = useState(due)
  const [mode, setMode] = useState('CASH')
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    const ok = await onSave(record && !invoiced ? { amount, mode } : undefined)
    if (!ok) setBusy(false)
  }
  return <Modal title="Complete procedure" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <strong>{line.procedureName}</strong><p>Outstanding {money(due)}</p>
    {invoiced ? <p className="text-sm">This procedure has an invoice. Record its payment in the invoice section.</p> :
      due > 0 && <label className="flex items-center gap-2"><input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} /> Record payment now</label>}
    {record && !invoiced && <><label className="block text-sm">Amount<input className="input" type="number" required min=".01" max={due} step=".01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="block text-sm">Payment mode<select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{['CASH','GPAY','PAYTM','DEBIT_CARD','CREDIT_CARD','OTHER'].map((m) => <option key={m}>{m}</option>)}</select></label></>}
    <button className="btn-primary" disabled={busy}>Confirm completion</button>
  </form></Modal>
}

export function InvoiceForm({ plan, initialIndices, onClose, onSaved }) {
  const available = (plan.procedures || []).map((_, i) => i).filter((i) => !(plan.linked_invoices || []).some((inv) => inv.indices.includes(i)))
  const [indices, setIndices] = useState(initialIndices ? available.filter((i) => initialIndices.includes(i)) : available), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { const { data } = await api.post('/api/clinic/operations/treatment-plans/' + plan.plan_id + '/invoice', { indices }); toast.success('Invoice ' + data.invoiceId + ' created'); onSaved(data.invoiceId) }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Generate invoice" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="text-sm">Select the unbilled procedures to include.</p>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={available.length > 0 && indices.length === available.length} onChange={(e) => setIndices(e.target.checked ? available : [])} /> Select all available</label>
    {(plan.procedures || []).map((p, i) => <label key={i} className="flex gap-2 text-sm"><input type="checkbox" disabled={!available.includes(i)} checked={indices.includes(i)} onChange={(e) => setIndices(e.target.checked ? [...indices, i] : indices.filter((n) => n !== i))} />{p.procedureName} · {money(p.total)} {!available.includes(i) && '· Invoiced'}</label>)}
    {indices.length > 0 && <p>Selected total {money(indices.reduce((s, i) => s + Number(plan.procedures[i].total), 0))}</p>}
    <button className="btn-primary" disabled={busy || !indices.length}>Generate invoice</button>
  </form></Modal>
}

function PlanPayment({ plan, onClose, onSaved }) {
  const [amount, setAmount] = useState(''), [mode, setMode] = useState('CASH')
  const [indices, setIndices] = useState([]), [busy, setBusy] = useState(false)
  const available = (plan.procedures || []).map((_, i) => i).filter((i) =>
    !(plan.linked_invoices || []).some((invoice) => invoice.indices.includes(i)) &&
    Number(plan.procedures[i].total) > Number(plan.procedures[i].amountPaid || 0))
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/treatment-plans/' + plan.plan_id + '/payment', { amount, mode, indices }); toast.success('Payment recorded'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Record treatment plan payment" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="text-sm">Select unbilled procedures to allocate the payment. With no selection, unbilled balances are paid in order. Pay invoiced procedures from their invoice.</p>
    {(plan.procedures || []).map((p, i) => available.includes(i) && <label key={i} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={indices.includes(i)} onChange={(e) => setIndices(e.target.checked ? [...indices, i] : indices.filter((n) => n !== i))} />
      {p.procedureName} · Due {money(Number(p.total) - Number(p.amountPaid || 0))}</label>)}
    <input className="input" required type="number" min=".01" step=".01" max={(available.filter((i) => !indices.length || indices.includes(i)).reduce((sum, i) => sum + Number(plan.procedures[i].total) - Number(plan.procedures[i].amountPaid || 0), 0)).toFixed(2)} placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
  const protectedIndices = protectedPlanIndices(plan?.procedures || [], plan?.linked_invoices || [])
  const [lines, setLines] = useState((plan?.procedures || []).map((p, i) => ({ ...p, planIndex: i, name: p.procedureName, teeth: (p.toothNumbers || []).join(',') })))
  const [search, setSearch] = useState('')
  const [catalogPage, setCatalogPage] = useState(1)
  const [chartIndex, setChartIndex] = useState(null)
  const [chartMode, setChartMode] = useState('adult')
  const [expandedNotes, setExpandedNotes] = useState({})
  const [showPlanNotes, setShowPlanNotes] = useState(Boolean(plan?.notes))
  const [busy, setBusy] = useState(false)
  const catalogSearch = useDebounced(search.trim(), 250)
  const catalog = useApi('/api/clinic/lists/procedures', { clinicId: clinic, search: catalogSearch || undefined, page: catalogPage }, { enabled: Boolean(clinic) })
  const addItem = (item) => {
    if (!item) return
    const id = item.id
    setLines((old) => [...old, { procedureId: id, name: item.name, qty: 1, unitCost: item.defaultCost || 0, discount: 0, teeth: '' }])
    setSearch('')
  }
  const addCustom = (value = search) => {
    const name = value.trim()
    if (!name) return
    setLines((old) => [...old, { procedureId: 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, qty: 1, unitCost: 0, discount: 0, teeth: '' }])
    setSearch('')
  }
  const update = (i, patch) => setLines((old) => old.map((line, n) => n === i ? { ...line, ...patch } : line))
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const body = { patientId, clinicId: clinic, title, notes, status,
        procedures: lines.map((l) => ({ ...l, procedureName: l.name, toothNumbers: l.teeth ? l.teeth.split(',').map((n) => Number(n.trim())) : null })) }
      if (plan) await api.put('/api/clinic/operations/treatment-plans/' + plan.plan_id, body)
      else await api.post('/api/clinic/operations/treatment-plans', body)
      toast.success('Treatment plan saved'); onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <form className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(240px,300px)]" onSubmit={save}>
    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-white py-3 lg:col-span-2">
      <h2 className="text-lg font-semibold">{plan ? 'Edit treatment plan' : 'Add treatment plan'}</h2>
      <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={onClose}>Cancel</button>
    </div>
    <div className="row-start-3 min-w-0 space-y-3 lg:col-start-1 lg:row-start-2">
    <label className="block text-sm">Clinic<select className="input" disabled={Boolean(plan)} value={clinic} onChange={(e) => {
      if (lines.length && !window.confirm('Changing the clinic clears the selected procedures. Continue?')) return
      setClinic(e.target.value); setLines([]); setChartIndex(null); setSearch(''); setCatalogPage(1)
    }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>
    <label className="block text-sm">Title<input className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="block text-sm">Status<select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'].map((s) => <option key={s}>{s}</option>)}</select></label>
    <h3 className="font-semibold">Procedures ({lines.length})</h3>
    <PlanProcedureSearch clinicId={clinic} onAdd={addItem} onCustom={addCustom} />
    {!lines.length && <p className="text-sm text-gray-500">Select a procedure from the catalog.</p>}
    {lines.map((l, i) => <div key={i} className="space-y-2 rounded border p-3">
      {protectedIndices.has(l.planIndex) ? <><strong>{l.name}</strong><p className="text-sm">{l.status || 'PENDING'} · Qty {l.qty} · Total {money(l.total)}</p>
        <p className="text-sm text-gray-500">Billed or progressed procedure. Existing details are preserved.</p></> : <>
      <label className="block text-sm">Procedure name<input className="input" required maxLength={200} value={l.name} onChange={(e) => update(i, { name: e.target.value })} /></label>
      {protectedIndices.size ? <p className="text-sm">Status: PENDING</p> : <label className="block text-sm">Status<select className="input" value={l.status || 'PENDING'} onChange={(e) => update(i, { status: e.target.value })}>{['PENDING', 'IN_PROGRESS', 'COMPLETED'].map((s) => <option key={s}>{s}</option>)}</select></label>}
      <div className="grid grid-cols-3 gap-2">{[['qty', 'Quantity'], ['unitCost', 'Unit cost'], ['discount', 'Discount']].map(([key, label]) => <label key={key} className="text-xs">{label}<input className="input" type="number" disabled={key === 'qty' && l.isMultiplyCost} min={key === 'qty' ? 1 : 0} step={key === 'qty' ? 1 : '.01'} required value={l[key]} onChange={(e) => update(i, { [key]: e.target.value })} /></label>)}</div>
      <p className="text-sm font-semibold">Procedure total · {money((Number(l.qty) * Number(l.unitCost) * 100 - Number(l.discount) * 100) / 100)}</p>
      <button type="button" className="btn-outline btn-sm" onClick={() => {
        if (chartIndex !== i) setChartMode(l.teeth?.split(',').some((t) => Number(t) >= 51) ? 'child' : 'adult')
        setChartIndex(chartIndex === i ? null : i)
      }}>{chartIndex === i ? 'Hide chart' : 'Select teeth'}</button>
      {chartIndex === i && <ToothSelector mode={chartMode} setMode={setChartMode} selected={l.teeth ? l.teeth.split(',').filter(Boolean) : []} onChange={(teeth, full, forceMultiply) => update(i, {
        teeth: teeth.join(','), isFullMouth: full, ...(forceMultiply ? { isMultiplyCost: true } : {}),
        ...(l.isMultiplyCost || forceMultiply ? { qty: Math.max(1, teeth.length) } : {}),
      })} />}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(l.isFullMouth)} onChange={() => {
        const selected = l.teeth ? l.teeth.split(',').filter(Boolean) : []
        const mode = isFullMouth(selected, 'child') ? 'child' : isFullMouth(selected, 'adult') ? 'adult' :
          selected.length && selected.every((t) => Number(t) >= 51) ? 'child' : chartMode
        const next = toggleFullMouth(selected, mode)
        const full = isFullMouth(next, mode)
        update(i, { teeth: next.join(','), isFullMouth: full, ...(full ? { isMultiplyCost: true } : {}),
          ...(full || l.isMultiplyCost ? { qty: Math.max(1, next.length) } : {}) })
      }} /> Full mouth</label>
      {l.teeth && <div className="flex flex-wrap gap-1">{l.teeth.split(',').map((tooth) => <span key={tooth} className="rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-700">{tooth}</span>)}</div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(l.isMultiplyCost)} onChange={(e) => update(i, {
        isMultiplyCost: e.target.checked, ...(e.target.checked && l.teeth ? { qty: l.teeth.split(',').length } : {}),
      })} /> Multiply cost by selected teeth</label>
      {expandedNotes[i] && <textarea className="input" aria-label="Procedure notes" placeholder="Procedure notes" value={l.notes || ''} onChange={(e) => update(i, { notes: e.target.value })} />}
      <button type="button" className="text-sm text-blue-700" onClick={() => setExpandedNotes((old) => ({ ...old, [i]: !old[i] }))}>
        {expandedNotes[i] ? 'Hide notes' : l.notes ? 'Edit notes' : 'Add notes'}</button>
      {(i >= requiredPlanPrefix(protectedIndices) || l.planIndex === undefined) && <button type="button" className="text-sm text-red-700" onClick={() => {
        setLines(lines.filter((_, n) => n !== i)); setChartIndex(null); setExpandedNotes({})
      }}>Remove</button>}
      </>}
    </div>)}
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <h3 className="font-semibold">Summary</h3>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded bg-gray-50 p-2">Total cost<p className="font-semibold">{money(lines.reduce((s, l) => s + Number(l.qty) * Number(l.unitCost), 0))}</p></div>
        <div className="rounded bg-gray-50 p-2">Discount<p className="font-semibold text-red-700">{money(lines.reduce((s, l) => s + Number(l.discount), 0))}</p></div>
        <div className="rounded bg-blue-50 p-2">Grand total<p className="font-semibold text-blue-700">{money(lines.reduce((s, l) => s + Number(l.qty) * Number(l.unitCost) - Number(l.discount), 0))}</p></div>
      </div>
      <button type="button" className="text-blue-700" onClick={() => setShowPlanNotes(!showPlanNotes)}>{showPlanNotes ? 'Hide plan notes' : notes ? 'Edit plan notes' : 'Add plan notes'}</button>
      {showPlanNotes && <textarea className="input" aria-label="Plan notes" maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />}
    </div>
    </div>
    <ProcedureCatalog catalog={catalog} page={catalogPage} onPage={setCatalogPage} search={search} searchPending={catalogSearch !== search.trim()}
      setSearch={(value) => { setSearch(value); setCatalogPage(1) }} onAdd={addItem} onCustom={addCustom}
      onCreated={(item) => { catalog.reload(); addItem(item) }} clinicId={clinic} />
    <button className="btn-primary row-start-4 justify-self-start lg:col-span-2 lg:row-start-3" disabled={busy}>{busy ? 'Saving...' : 'Save treatment plan'}</button>
  </form>
}

function PlanProcedureSearch({ clinicId, onAdd, onCustom }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const search = useDebounced(query.trim(), 250)
  const catalog = useApi('/api/clinic/lists/procedures', { clinicId, search }, { enabled: Boolean(clinicId && search) })
  const choose = (item) => { onAdd(item); setQuery(''); setOpen(false) }
  const custom = () => { onCustom(query); setQuery(''); setOpen(false) }
  return <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <input className="input" aria-label="Search procedure to add" placeholder="Search procedure..." maxLength={120}
      value={query} onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Enter') e.preventDefault() }} />
    {open && query.trim() && <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded border bg-white shadow-lg">
      {search !== query.trim() || catalog.loading ? <Spinner label="Searching..." /> : catalog.error ? <Retry message={catalog.error} onRetry={catalog.reload} /> :
        catalog.data?.items?.length ? catalog.data.items.map((item) => <button type="button" key={item.id}
          className="flex w-full justify-between gap-2 p-2 text-left text-sm hover:bg-blue-50" onClick={() => choose(item)}>
          <span>{item.name}</span><span>{money(item.defaultCost)}</span></button>) :
          <button type="button" className="p-3 text-sm text-blue-700" onClick={custom}>Add as custom procedure</button>}
    </div>}
  </div>
}

function ProcedureCatalog({ catalog, page, onPage, search, searchPending, setSearch, onAdd, onCustom, onCreated, clinicId }) {
  const [expanded, setExpanded] = useState(false)
  const [creating, setCreating] = useState(false), [name, setName] = useState(''), [cost, setCost] = useState('0')
  const [busy, setBusy] = useState(false)
  const items = (catalog.data?.items || []).filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
  const create = async () => {
    setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/plan-procedures', { name, defaultCost: cost, clinicId })
      onCreated(data.procedure); setCreating(false); setName(''); setCost('0'); toast.success('Procedure added to catalog')
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <aside className="row-start-2 rounded-lg border bg-white lg:sticky lg:top-16 lg:col-start-2 lg:self-start">
    <div className="flex items-center justify-between gap-2 border-b p-3">
      <h3 className="font-semibold">Procedures catalog</h3>
      <button type="button" className="btn-outline btn-sm lg:hidden" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide' : 'Show'}</button>
      <button type="button" className={'btn-outline btn-sm ' + (expanded ? '' : 'hidden lg:inline-flex')} onClick={() => { setExpanded(true); setCreating(!creating) }}>{creating ? 'Cancel' : 'Add'}</button>
    </div>
    <div className={expanded ? 'space-y-3 p-3' : 'hidden space-y-3 p-3 lg:block'}>
      <p className="text-xs text-gray-500">Select a procedure to add it to the plan.</p>
      {creating && <div className="space-y-2 rounded border p-2">
        <label className="block text-xs">Procedure name<input className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block text-xs">Default cost<input className="input" type="number" min="0" step=".01" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
        <button type="button" className="btn-primary btn-sm" disabled={busy || !name.trim()} onClick={create}>Save and add</button>
      </div>}
      <input aria-label="Filter procedures" className="input" placeholder="Filter procedures..." maxLength={120} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="max-h-72 overflow-y-auto divide-y lg:max-h-[55dvh]">
        {searchPending || catalog.loading ? <Spinner label="Searching..." /> : catalog.error ? <Retry message={catalog.error} onRetry={catalog.reload} /> :
          items.length ? items.map((item) => <button key={item.id} type="button" className="flex w-full justify-between gap-2 p-2 text-left text-sm hover:bg-blue-50"
            onClick={() => { onAdd(item); setSearch('') }}><span>{item.name}</span><span className="shrink-0 text-xs text-gray-500">{money(item.defaultCost)}</span></button>) :
          <p className="text-sm text-gray-500">No procedures found.</p>}
      </div>
      {search.trim() && !searchPending && !catalog.loading && !catalog.error && !items.length &&
        <button type="button" className="text-sm text-blue-700" onClick={() => onCustom(search)}>Add as custom procedure</button>}
      {!searchPending && !catalog.loading && !catalog.error && <SectionPagination page={page} hasMore={catalog.data?.hasMore} onPage={onPage} label="Procedure catalog pages" />}
      <p className="text-xs text-gray-500">{items.length} shown</p>
    </div>
  </aside>
}

function ToothSelector({ selected, onChange, mode, setMode }) {
  const rows = DENTAL_TEETH[mode].map((r) => r.map(String))
  const all = rows.flat()
  const toggle = (t) => {
    const next = selected.includes(t) ? selected.filter((v) => v !== t) : [...selected, t]
    onChange(next, all.every((v) => next.includes(v)))
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-1 rounded-lg bg-gray-100 p-1">{['adult', 'child'].map((m) => <button type="button" key={m}
        aria-pressed={mode === m} className={'rounded-md px-3 py-1 text-sm capitalize ' + (mode === m ? 'bg-white font-semibold shadow-sm' : 'text-gray-600')} onClick={() => setMode(m)}>{m}</button>)}</div>
      <span className="text-xs text-gray-500">{selected.length} selected</span>
    </div>
    <div className="space-y-3 rounded-lg border bg-gray-50 p-3">
      {rows.map((row, i) => <div key={i}>
        <p className="mb-2 text-center text-xs font-medium uppercase text-gray-500">{i === 0 ? 'Upper jaw' : 'Lower jaw'}</p>
        <div className="flex flex-wrap justify-center gap-1.5">{row.map((t) => <button type="button" key={t} aria-pressed={selected.includes(t)}
          className={'flex h-9 w-9 items-center justify-center rounded-md border text-xs font-medium ' + (selected.includes(t) ? 'border-blue-600 bg-blue-600 text-white shadow-sm' : 'border-gray-300 bg-white text-gray-700 hover:border-blue-400')} onClick={() => toggle(t)}>{t}</button>)}</div>
      </div>)}
    </div>
  </div>
}
