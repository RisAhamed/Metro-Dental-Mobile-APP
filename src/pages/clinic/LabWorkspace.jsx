import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FlaskConical } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { Modal } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, PageHeader, Retry, dateIST } from './kit'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
const statuses = [['', 'All'], ['PENDING', 'Pending'], ['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']]
const payments = [['', 'All'], ['UNPAID', 'Unpaid'], ['PARTIALLY_PAID', 'Partially paid'], ['PAID', 'Paid'], ['OUTSTANDING', 'Outstanding']]

export default function LabWorkspace() {
  const { clinicScope, clinicId } = useClinic()
  const { canClinical, isClinicAdmin } = useAuth()
  const [status, setStatus] = useState('')
  const [payment, setPayment] = useState('')
  const [labId, setLabId] = useState('')
  const [creating, setCreating] = useState(false)
  const [newLab, setNewLab] = useState(false)
  const [selected, setSelected] = useState('')
  const state = useApi('/api/clinic/operations/lab-orders', { clinicId: clinicScope || undefined, status, payment, labId })
  const stats = state.data?.stats
  const filters = (options, value, setter) => options.map(([key, label]) => <button key={key} onClick={() => setter(key)} className={`rounded-md px-3 py-2 text-sm ${key === value ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{label}</button>)
  return <>
    <PageHeader title="Lab Orders" action={<div className="flex gap-2">{isClinicAdmin && <button className="btn-outline btn-sm" onClick={() => setNewLab(true)}>Add lab</button>}{canClinical && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>New lab order</button>}</div>} />
    {creating && <NewLabOrder clinicId={clinicId} labs={state.data?.labs || []} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); state.reload() }} />}
    {newLab && <NewLab onClose={() => setNewLab(false)} onSaved={() => { setNewLab(false); state.reload() }} />}
    {selected && <OrderDetails id={selected} labs={state.data?.labs || []} onClose={() => setSelected('')} onChanged={state.reload} />}
    {state.error && <Retry message={state.error} onRetry={state.reload} />}
    {stats && <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">{[
      ['Total orders', stats.count], ['Total amount', money(stats.total)], ['Pending', stats.byStatus.PENDING || 0],
      ['In progress', stats.byStatus.IN_PROGRESS || 0], ['Completed', stats.byStatus.COMPLETED || 0],
    ].map(([label, value]) => <div className="card p-4" key={label}><p className="text-xs uppercase text-gray-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>)}</div>}
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {filters(statuses, status, setStatus)}
      <span className="ml-2 text-sm text-gray-500">Payment</span>{filters(payments, payment, setPayment)}
      <select className="input !w-auto rounded-md" aria-label="Lab" value={labId} onChange={(e) => setLabId(e.target.value)}><option value="">All labs</option>{(state.data?.labs || []).map((lab) => <option key={lab.id} value={lab.id}>{lab.name}</option>)}</select>
      <button className="text-sm text-blue-700" onClick={() => { setStatus(''); setPayment(''); setLabId('') }}>Clear filters</button>
    </div>
    {state.loading ? <Spinner label="Loading lab orders..." /> : !state.data?.orders.length ? <div className="card flex flex-col items-center gap-3 p-12 text-gray-500"><FlaskConical size={36} /><p>No lab orders found</p><button className="text-blue-700" onClick={() => { setStatus(''); setPayment(''); setLabId('') }}>Clear filters</button></div> :
      <div className="space-y-3">{state.data.orders.map((row) => <article key={row.order_id} className="card p-4">
        <div className="flex flex-wrap justify-between gap-2"><Link className="font-semibold text-blue-700" to={`/clinic/patients/${row.patient_id}`}>{row.patient_name}</Link><Badge>{row.status}</Badge></div>
        <p className="text-sm text-gray-600">{row.lab_name} · {row.work_description}</p>
        <p className="text-sm text-gray-500">{row.order_id} · {dateIST(row.order_date)} · {money(row.total)} · Due {money(row.balance)}</p>
        <button className="btn-outline btn-sm mt-2" onClick={() => setSelected(row.order_id)}>View order</button>
      </article>)}</div>}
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

function OrderDetails({ id, labs, onClose, onChanged }) {
  const { canClinical, isClinicAdmin, user } = useAuth()
  const state = useApi('/api/clinic/operations/lab-orders/' + id)
  const [issueType, setIssueType] = useState('DEFECTIVE')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const order = state.data?.order
  const report = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/lab-orders/' + id + '/issues', { issueType, message }); setMessage(''); toast.success('Issue reported'); state.reload(); onChanged() }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  if (editing && order) return <EditLabOrder order={order} labs={labs} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); state.reload(); onChanged() }} />
  return <Modal title={'Lab order ' + id} onClose={onClose}>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !order ? <Spinner label="Loading order..." /> : <div className="space-y-3">
      <p className="font-semibold">{order.patient_name} · {order.lab_name}</p>
      {canClinical && (isClinicAdmin || order.ordered_by_doctor_id === user?.id) && order.status !== 'CANCELLED' &&
        <button className="btn-outline btn-sm" onClick={() => setEditing(true)}>Edit order</button>}
      <p>{order.work_description}</p><p className="text-sm">{order.status} · {order.clinic_id} · Due {money(order.balance_due)}</p>
      <h3 className="font-semibold">Stages</h3>
      {(order.stages || []).map((s) => <div key={s.stageId} className="flex justify-between border-b py-2 text-sm"><span>{s.stageName}</span><Badge>{s.status}</Badge></div>)}
      {canClinical && <LabBilling id={id} canManage={isClinicAdmin} onChanged={() => { state.reload(); onChanged() }} />}
      <h3 className="font-semibold">Issues</h3>
      {(order.issues || []).length ? order.issues.map((i) => <div key={i.issueId} className="rounded border p-2 text-sm"><strong>{i.issueType} · {i.status}</strong><p>{i.message}</p></div>) : <p className="text-sm text-gray-500">No issues reported.</p>}
      {canClinical && <form className="space-y-2" onSubmit={report}><select className="input" value={issueType} onChange={(e) => setIssueType(e.target.value)}>{['DEFECTIVE', 'RETURNED', 'ERROR', 'OTHER'].map((v) => <option key={v}>{v}</option>)}</select>
        <textarea className="input" required placeholder="Describe issue" value={message} onChange={(e) => setMessage(e.target.value)} /><button className="btn-primary btn-sm" disabled={busy}>Report issue</button></form>}
    </div>}
  </Modal>
}

function EditLabOrder({ order, labs, onClose, onSaved }) {
  const [form, setForm] = useState({ labId: order.lab_id, workDescription: order.work_description || '',
    workType: order.work_type || '', shade: order.shade || '', stages: (order.stages || []).map((s) => ({ ...s })) })
  const [busy, setBusy] = useState(false)
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const stage = (index, patch) => change('stages', form.stages.map((s, i) => i === index ? { ...s, ...patch } : s))
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.put('/api/clinic/operations/lab-orders/' + order.order_id, form); toast.success('Lab order updated'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={'Edit lab order ' + order.order_id} onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block text-sm">Lab<select className="input" value={form.labId} onChange={(e) => change('labId', e.target.value)}>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
    {[['workDescription','Work description'],['workType','Work type'],['shade','Shade']].map(([key,label]) =>
      <label className="block text-sm" key={key}>{label}<input className="input" required={key === 'workDescription'} value={form[key]} onChange={(e) => change(key,e.target.value)} /></label>)}
    {form.stages.map((s, i) => <div className="space-y-2 rounded border p-2" key={s.stageId || i}>
      <input className="input" required disabled={s.status === 'COMPLETED'} value={s.stageName} onChange={(e) => stage(i, { stageName: e.target.value })} />
      <input className="input" placeholder="Description" disabled={s.status === 'COMPLETED'} value={s.description || ''} onChange={(e) => stage(i, { description: e.target.value })} />
      <input className="input" type="date" disabled={s.status === 'COMPLETED'} value={(s.deadline || '').slice(0,10)} onChange={(e) => stage(i, { deadline: e.target.value })} />
      {s.status !== 'COMPLETED' && form.stages.length > 1 && <button type="button" onClick={() => change('stages', form.stages.filter((_, n) => i !== n))}>Remove stage</button>}
    </div>)}
    <button type="button" className="btn-outline btn-sm" onClick={() => change('stages', [...form.stages, { stageName: '' }])}>Add stage</button>
    <button className="btn-primary" disabled={busy}>Save order</button>
  </form></Modal>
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

function NewLabOrder({ clinicId, labs, onClose, onSaved }) {
  const [search, setSearch] = useState('')
  const patients = useApi('/api/clinic/patients', { search, limit: 10 }, { enabled: search.trim().length >= 2 })
  const [form, setForm] = useState({ patientId: '', labId: '', workDescription: '', workType: '', shade: '', stages: '' })
  const [busy, setBusy] = useState(false)
  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.post('/api/clinic/operations/lab-orders', { ...form, clinicId, stages: form.stages.split(',').map((stageName) => ({ stageName })) })
      toast.success('Lab order created')
      onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="New lab order" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block text-sm">Search patient<input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setForm((f) => ({ ...f, patientId: '' })) }} /></label>
    <select className="input" required value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}><option value="">Select patient</option>{(patients.data?.patients || []).map((p) => <option key={p.patient_id} value={p.patient_id}>{p.name} · {p.patient_id}</option>)}</select>
    <select className="input" required value={form.labId} onChange={(e) => setForm({ ...form, labId: e.target.value })}><option value="">Select lab</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
    {[['workDescription', 'Work description'], ['workType', 'Work type'], ['shade', 'Shade'], ['stages', 'Stages, separated by commas']].map(([key, label]) => <label key={key} className="block text-sm">{label}<input className="input" required={['workDescription', 'stages'].includes(key)} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}
    <button className="btn-primary" disabled={busy}>Save order</button>
  </form></Modal>
}
