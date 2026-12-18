import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FlaskConical } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { Modal } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, PageHeader, Retry, dateIST } from './kit'
import LabOrderEditor from './LabOrderEditor'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
const statuses = [['', 'All'], ['PENDING', 'Pending'], ['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']]
const payments = [['', 'All'], ['UNPAID', 'Unpaid'], ['PARTIALLY_PAID', 'Partially paid'], ['PAID', 'Paid'], ['OUTSTANDING', 'Outstanding']]

export default function LabWorkspace() {
  const { clinicScope, clinicId } = useClinic()
  const { canClinical, isClinicAdmin, isSuperAdmin, user } = useAuth()
  const [status, setStatus] = useState('')
  const [payment, setPayment] = useState('')
  const [labId, setLabId] = useState('')
  const [creating, setCreating] = useState(false)
  const [newLab, setNewLab] = useState(false)
  const [page, setPage] = useState(1)
  useEffect(() => { setPage(1) }, [clinicScope])
  const [params, setParams] = useSearchParams()
  const selected = params.get('order') || ''
  const setSelected = (id, edit = false) => {
    const next = new URLSearchParams(params)
    if (id) next.set('order', id)
    else next.delete('order')
    if (id && edit) next.set('edit', '1')
    else next.delete('edit')
    setParams(next, { replace: true })
  }
  const canEdit = (row) => canClinical && (isClinicAdmin || row.ordered_by_doctor_id === user?.id) && row.status !== 'CANCELLED'
  const state = useApi('/api/clinic/operations/lab-orders', { clinicId: clinicScope || undefined, status, payment, labId, page })
  const stats = state.data?.stats
  const filters = (options, value, setter) => options.map(([key, label]) => <button key={key} onClick={() => { setter(key); setPage(1) }} className={`rounded-md px-3 py-2 text-sm ${key === value ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{label}</button>)
  const clear = () => { setStatus(''); setPayment(''); setLabId(''); setPage(1) }
  if (creating) return <LabOrderEditor clinicId={clinicId} labs={state.data?.labs || []} onClose={() => setCreating(false)}
    onSaved={(id) => { setCreating(false); state.reload(); if (id) setSelected(id) }} />
  if (selected && /^[\w-]+$/.test(selected)) return <OrderDetails key={selected} id={selected} labs={state.data?.labs || []}
    startEditing={params.get('edit') === '1'} onExitEdit={() => setSelected(selected)}
    onClose={() => setSelected('')} onChanged={state.reload} />
  return <>
    <PageHeader title="Lab Orders" action={<div className="flex gap-2">{isClinicAdmin && <button className="btn-outline btn-sm" onClick={() => setNewLab(true)}>Add lab</button>}{canClinical && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>New lab order</button>}</div>} />
    {newLab && <NewLab onClose={() => setNewLab(false)} onSaved={() => { setNewLab(false); state.reload() }} />}
    {state.error && <Retry message={state.error} onRetry={state.reload} />}
    {stats && <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-6">{[
      ['Total orders', stats.count], ['Total amount', money(stats.total)], ['Pending', stats.byStatus.PENDING || 0],
      ['In progress', stats.byStatus.IN_PROGRESS || 0], ['Completed', stats.byStatus.COMPLETED || 0],
      ['Avg stage time', stats.avgStageCompletionHours == null ? '—' : stats.avgStageCompletionHours.toFixed(1) + 'h'],
    ].map(([label, value]) => <div className="card p-4" key={label}><p className="text-xs uppercase text-gray-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>)}</div>}
    {stats && (stats.byWorkType?.length > 0 || stats.byLab?.length > 0) && <div className="mb-5 grid gap-3 md:grid-cols-2">
      {[['Top work types', stats.byWorkType], ['Top labs', stats.byLab]].map(([title, rows]) => <section key={title} className="card space-y-2 p-4">
        <h2 className="font-semibold">{title}</h2>{rows?.length ? rows.map((row) => <div key={row.name} className="flex justify-between gap-2 text-sm"><span>{row.name}</span><span className="text-gray-500">{row.count} · {money(row.total)}</span></div>) : <p className="text-sm text-gray-500">No data</p>}
      </section>)}
    </div>}
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {filters(statuses, status, setStatus)}
      <span className="ml-2 text-sm text-gray-500">Payment</span>{filters(payments, payment, setPayment)}
      <select className="input !w-auto rounded-md" aria-label="Lab" value={labId} onChange={(e) => { setLabId(e.target.value); setPage(1) }}><option value="">All labs</option>{(state.data?.labs || []).map((lab) => <option key={lab.id} value={lab.id}>{lab.name}</option>)}</select>
      <button className="text-sm text-blue-700" onClick={clear}>Clear filters</button>
    </div>
    {isSuperAdmin && payment && stats?.count > 0 && <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
      {stats.count} matching orders · Total {money(stats.total)} · Paid {money(stats.paid)} · Outstanding {money(stats.outstanding)}
    </div>}
    {state.loading ? <Spinner label="Loading lab orders..." /> : !state.data?.orders.length ? <div className="card flex flex-col items-center gap-3 p-12 text-gray-500"><FlaskConical size={36} /><p>No lab orders found</p><button className="text-blue-700" onClick={clear}>Clear filters</button></div> :
      <>
        <div className="hidden overflow-x-auto rounded-lg border bg-white md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>
              {['Order', 'Patient', 'Lab', 'Work type', 'Shade', 'Amount', ...(isSuperAdmin ? ['Paid', 'Balance due', 'Payment status'] : []), 'Doctor', 'Status', 'Stages', ...(canClinical ? ['Actions'] : [])].map((label) => <th className="whitespace-nowrap p-3" key={label}>{label}</th>)}
            </tr></thead>
            <tbody>{state.data.orders.map((row) => <tr key={row.order_id} className="border-t">
              <td className="p-3"><button className="text-blue-700 hover:underline" onClick={() => setSelected(row.order_id)}>{row.order_id}</button></td>
              <td className="p-3"><Link className="text-blue-700" to={`/clinic/patients/${row.patient_id}`}>{row.patient_name}</Link></td>
              <td className="p-3">{row.lab_name}</td><td className="p-3">{row.work_type || '—'}</td><td className="p-3">{row.shade || '—'}</td>
              <td className="whitespace-nowrap p-3">{money(row.total)}</td>
              {isSuperAdmin && <><td className="p-3">{money(row.paid)}</td><td className="p-3">{money(row.balance)}</td><td className="p-3">{row.payment_status || 'UNPAID'}</td></>}
              <td className="p-3">{row.ordered_by_doctor_name || '—'}</td><td className="p-3"><Badge>{row.status}</Badge></td>
              <td className="whitespace-nowrap p-3">{(row.stages || []).filter((s) => s.status === 'COMPLETED').length}/{(row.stages || []).length}</td>
              {canClinical && <td className="p-3">{canEdit(row) && <button className="text-blue-700 hover:underline" onClick={() => setSelected(row.order_id, true)}>Edit</button>}</td>}
            </tr>)}</tbody>
          </table>
        </div>
        <div className="space-y-3 md:hidden">{state.data.orders.map((row) => <article key={row.order_id} className="card space-y-2 p-4">
          <div className="flex flex-wrap justify-between gap-2"><Link className="font-semibold text-blue-700" to={`/clinic/patients/${row.patient_id}`}>{row.patient_name}</Link><Badge>{row.status}</Badge></div>
          <p className="text-sm">{row.lab_name} · {row.work_type || 'No work type'} · {row.shade || 'No shade'}</p>
          <p className="text-sm text-gray-600">{row.work_description}</p>
          <p className="text-sm">Doctor: {row.ordered_by_doctor_name || '—'} · Stages {(row.stages || []).filter((s) => s.status === 'COMPLETED').length}/{(row.stages || []).length}</p>
          <p className="text-sm">{row.order_id} · {dateIST(row.order_date)} · {money(row.total)}</p>
          {isSuperAdmin && <p className="text-sm">Paid {money(row.paid)} · Due {money(row.balance)} · {row.payment_status || 'UNPAID'}</p>}
          <div className="flex gap-2"><button className="btn-outline btn-sm" onClick={() => setSelected(row.order_id)}>View order</button>
            {canEdit(row) && <button className="btn-outline btn-sm" onClick={() => setSelected(row.order_id, true)}>Edit</button>}</div>
        </article>)}</div>
      </> }
    {stats && stats.count > (state.data?.pageSize || 100) && <div className="mt-4 flex items-center justify-between gap-2">
      <button className="btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="text-sm">Page {page}</span>
      <button className="btn-outline btn-sm" disabled={page * (state.data?.pageSize || 100) >= stats.count} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </>
}

function NewLab({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', contactPerson: '', phone: '', email: '', address: '' })
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/labs', form); toast.success('Lab added'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Add lab" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    {[['name', 'Lab name'], ['contactPerson', 'Contact person'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address']].map(([key, label]) => <label key={key} className="block text-sm">{label}<input className="input" required={key === 'name'} type={key === 'email' ? 'email' : 'text'} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}
    <button className="btn-primary" disabled={busy}>Save lab</button>
  </form></Modal>
}

function OrderDetails({ id, labs, onClose, onChanged, startEditing, onExitEdit }) {
  const { canClinical, isClinicAdmin, user } = useAuth()
  const state = useApi('/api/clinic/operations/lab-orders/' + id)
  const [issueType, setIssueType] = useState('DEFECTIVE')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(startEditing)
  const order = state.data?.order
  const report = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/lab-orders/' + id + '/issues', { issueType, message }); setMessage(''); toast.success('Issue reported'); state.reload(); onChanged() }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  const canEdit = order && canClinical && (isClinicAdmin || order.ordered_by_doctor_id === user?.id) && order.status !== 'CANCELLED'
  const exitEdit = () => { setEditing(false); if (startEditing) onExitEdit() }
  if (editing && canEdit) return <LabOrderEditor clinicId={order.clinic_id} order={order} labs={labs} onClose={exitEdit} onSaved={() => { exitEdit(); state.reload(); onChanged() }} />
  return <section className="space-y-4">
    <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white py-3">
      <h2 className="text-xl font-semibold">Lab order {id}</h2><button className="btn-outline btn-sm" onClick={onClose}>Back to lab orders</button>
    </div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !order ? <Spinner label="Loading order..." /> : <div className="space-y-3">
      <p className="font-semibold"><Link className="text-blue-700" to={'/clinic/patients/' + encodeURIComponent(order.patient_id)}>{order.patient_name}</Link> · {order.lab_name}</p>
      {canEdit &&
        <button className="btn-outline btn-sm" onClick={() => setEditing(true)}>Edit order</button>}
      <p>{order.work_description}</p><p className="text-sm">{order.status} · {order.clinic_id} · Balance {money(order.balance_due)}</p>
      <p className="text-sm">Work type {order.work_type || '—'} · Shade {order.shade || '—'} · Due date {order.overall_due_date ? dateIST(order.overall_due_date) : '—'}</p>
      <p className="text-sm">Ordered by {order.ordered_by_doctor_name} · {dateIST(order.order_date)}</p>
      {order.visit_id && <Link className="text-sm text-blue-700" to={'/clinic/visits/' + order.visit_id}>Open linked visit</Link>}
      <h3 className="font-semibold">Stages ({(order.stages || []).filter((s) => s.status === 'COMPLETED').length}/{(order.stages || []).length} completed)</h3>
      {(order.stages || []).map((s) => <div key={s.stageId} className="border-b py-2 text-sm">
        <div className="flex justify-between gap-2"><strong>{s.stageName}</strong><Badge>{s.status}</Badge></div>
        {s.description && <p>{s.description}</p>}
        <p className="text-gray-500">Deadline {s.deadline ? dateIST(s.deadline) : '—'} · {s.price == null ? 'No price' : money(s.price)}</p>
        {s.completedAt && <p>Completed {dateIST(s.completedAt)} · {s.completedByName}</p>}
        {s.notes && <p>{s.notes}</p>}
      </div>)}
      {canClinical && <LabBilling id={id} canManage={isClinicAdmin} onChanged={() => { state.reload(); onChanged() }} />}
      <h3 className="font-semibold">Issues</h3>
      {(order.issues || []).length ? order.issues.map((i) => <div key={i.issueId} className="rounded border p-2 text-sm"><strong>{i.issueType} · {i.status}</strong><p>{i.message}</p>
        {i.reportedAt && <p className="text-gray-500">Reported {dateIST(i.reportedAt)} · {i.reportedByName}</p>}
        {i.resolvedAt && <p className="text-gray-500">Resolved {dateIST(i.resolvedAt)} · {i.resolvedByName} · {i.resolutionNote}</p>}
      </div>) : <p className="text-sm text-gray-500">No issues reported.</p>}
      {canClinical && <form className="space-y-2" onSubmit={report}><select className="input" value={issueType} onChange={(e) => setIssueType(e.target.value)}>{['DEFECTIVE', 'RETURNED', 'ERROR', 'OTHER'].map((v) => <option key={v}>{v}</option>)}</select>
        <textarea className="input" required placeholder="Describe issue" value={message} onChange={(e) => setMessage(e.target.value)} /><button className="btn-primary btn-sm" disabled={busy}>Report issue</button></form>}
    </div>}
  </section>
}

function LabBilling({ id, canManage, onChanged }) {
  const state = useApi('/api/clinic/operations/lab-orders/' + id + '/billing')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const billing = state.data?.billing
  const act = async (action) => {
    setBusy(true)
    try { await api.post('/api/clinic/operations/lab-orders/' + id + '/billing', { action, amount, notes }); toast.success('Billing updated'); setAmount(''); setNotes(''); state.reload(); onChanged() }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <section className="space-y-2 rounded border p-3"><h3 className="font-semibold">Lab billing</h3>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !billing ? <p className="text-sm">No billing record.</p> : <>
      <p className="text-sm">Total {money(billing.total_cost)} · Paid {money(billing.amount_paid)} · {billing.payment_status}</p>
      <p className="text-sm">Outstanding {money(Math.max(0, Number(billing.total_cost) - Number(billing.amount_paid)))} · {billing.clinic_approved ? 'Approved' : 'Awaiting approval'}</p>
      {(billing.stage_costs || []).map((s) => <p key={s.stageId} className="text-sm">{s.stageName} · {money(s.cost)}</p>)}
      {(billing.payment_history || []).map((p) => <p key={p.paymentId} className="text-sm">{dateIST(p.date)} · {money(p.amount)}</p>)}
      {canManage && (!billing.clinic_approved ? <button className="btn-outline btn-sm" disabled={busy} onClick={() => act('approve')}>Approve billing</button> :
        Number(billing.total_cost) > Number(billing.amount_paid) && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); act('pay') }}>
          <input className="input" required type="number" min=".01" step=".01" max={Math.round((Number(billing.total_cost) - Number(billing.amount_paid)) * 100) / 100} placeholder="Payment amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input className="input" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} /><button className="btn-primary btn-sm" disabled={busy}>Record payment</button>
        </form>)}
    </>}
  </section>
}
