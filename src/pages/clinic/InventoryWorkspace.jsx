import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Modal, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry, dateIST } from './kit'

const tabs = [['inventory', 'Inventory'], ['vendors', 'Vendors'], ['purchases', 'Purchases']]
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export default function InventoryWorkspace({ module }) {
  const { clinicScope, clinicId, clinics } = useClinic()
  const { isClinicAdmin, isClinicStaff } = useAuth()
  const [search, setSearch] = useState('')
  const [low, setLow] = useState(false)
  const [payment, setPayment] = useState('')
  const [modal, setModal] = useState('')
  const [editing, setEditing] = useState(null)
  const [purchaseId, setPurchaseId] = useState('')
  const state = useApi('/api/clinic/operations/' + module, { clinicId: clinicScope || undefined, ...(module === 'purchases' ? { search, payment } : {}) })
  const rows = (state.data?.[module === 'inventory' ? 'items' : module] || []).filter((r) => {
    if (module === 'inventory' && low && Number(r.quantity_in_stock) > Number(r.reorder_level || 0)) return false
    return module === 'purchases' || !search || [r.name, r.category, r.email, r.phone].join(' ').toLowerCase().includes(search.toLowerCase())
  })
  const consume = async (row) => {
    const quantity = window.prompt('Quantity to consume from ' + row.name, '1')
    if (!quantity) return
    try { await api.post('/api/clinic/operations/inventory/' + row.item_id + '/consume', { quantity, clinicId: row.clinic_id }); toast.success('Stock and consumption recorded'); state.reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }
  const title = tabs.find(([key]) => key === module)[1]
  return <>
    <PageHeader title={title} action={isClinicAdmin && <button className="btn-primary btn-sm" onClick={() => setModal(module)}>New {module === 'inventory' ? 'item' : module === 'vendors' ? 'vendor' : 'purchase'}</button>} />
    <div className="mb-4 flex flex-wrap gap-2">{tabs.map(([key, label]) => <Link key={key} to={'/clinic/operations/' + key} className={'rounded-md px-3 py-2 text-sm ' + (key === module ? 'bg-blue-600 text-white' : 'bg-gray-100')}>{label}</Link>)}</div>
    <Link className="mb-4 inline-block text-sm text-blue-700" to="/clinic/operations/purchase-orders">Purchase orders and returns</Link>
    <div className="mb-4 flex flex-wrap gap-3"><input className="input max-w-sm" placeholder={'Search ' + title.toLowerCase()} value={search} onChange={(e) => setSearch(e.target.value)} />
      {module === 'inventory' && <label className="flex items-center gap-2"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Low stock</label>}
      {module === 'purchases' && <select className="input max-w-44" value={payment} onChange={(e) => setPayment(e.target.value)}><option value="">All payments</option>{['UNPAID', 'PARTIALLY_PAID', 'PAID'].map((v) => <option key={v}>{v}</option>)}</select>}
    </div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading records..." /> : !rows.length ? <Empty text="No records found." /> :
      <div className="space-y-3">{rows.map((row) => <article key={row.item_id || row.vendor_id || row.purchase_id} className="card p-4">
        {module === 'inventory' && <><div className="flex justify-between gap-2"><strong>{row.name}</strong><Badge tone={row.quantity_in_stock <= (row.reorder_level || 0) ? 'amber' : 'green'}>{row.quantity_in_stock} {row.unit}</Badge></div>
          <p className="text-sm text-gray-500">{row.category} · {row.clinic_id} · {money(row.unit_price)}</p>{isClinicStaff && row.is_active && <button className="btn-outline btn-sm mt-2" onClick={() => consume(row)}>Consume</button>}</>}
        {module === 'vendors' && <><strong>{row.name}</strong><p className="text-sm text-gray-500">{[row.contact_person, row.phone, row.email, row.address].filter(Boolean).join(' · ')}</p></>}
        {isClinicAdmin && ['inventory', 'vendors'].includes(module) && <button className="btn-outline btn-sm mt-2" onClick={() => setEditing(row)}>Edit details</button>}
        {module === 'purchases' && <><div className="flex justify-between"><strong>{row.purchase_number} · {row.vendor_name}</strong>{row.payment_status && <Badge>{row.payment_status}</Badge>}</div>
          <p className="text-sm text-gray-500">{dateIST(row.purchase_date)} · {row.clinic_id} {row.total_amount != null && ' · ' + money(row.total_amount)}</p>
          <ul className="mt-2 text-sm">{(row.line_items || []).map((line, i) => <li key={i}>{line.itemName} × {line.quantity}</li>)}</ul></>}
        {module === 'purchases' && isClinicAdmin && <button className="btn-outline btn-sm mt-2" onClick={() => setPurchaseId(row.purchase_id)}>View payments</button>}
      </article>)}</div>}
    {modal && <InventoryForm type={modal} clinicId={clinicId} clinics={clinics} onClose={() => setModal('')} onSaved={() => { setModal(''); state.reload() }} />}
    {editing && <EditDetails type={module} row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload() }} />}
    {purchaseId && <PurchasePayment id={purchaseId} onClose={() => setPurchaseId('')} onChanged={state.reload} />}
  </>
}

function EditDetails({ type, row, onClose, onSaved }) {
  const inventory = type === 'inventory'
  const [form, setForm] = useState({ name: row.name, category: row.category || '', unit: row.unit || '',
    reorderLevel: row.reorder_level ?? 10, unitPrice: row.unit_price ?? 0, vendorId: row.vendor_id || '',
    contactPerson: row.contact_person || '', phone: row.phone || '', email: row.email || '', address: row.address || '', isActive: row.is_active })
  const [busy, setBusy] = useState(false)
  const vendors = useApi('/api/clinic/operations/vendors', {}, { enabled: inventory })
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  const field = (key, label, kind = 'text', required = false) => <label className="block text-sm">{label}<input className="input" type={kind} required={required} min={kind === 'number' ? 0 : undefined} step={key === 'unitPrice' ? '.01' : undefined} value={form[key]} onChange={(e) => change(key, e.target.value)} /></label>
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.put('/api/clinic/operations/' + type + '/' + (row.item_id || row.vendor_id), form); toast.success('Details saved'); onSaved() }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <Modal title={inventory ? 'Edit inventory item' : 'Edit vendor'} onClose={onClose}><form className="space-y-3" onSubmit={save}>
    {field('name', 'Name', 'text', true)}
    {inventory ? <>{field('category', 'Category', 'text', true)}{field('unit', 'Unit', 'text', true)}
      {field('reorderLevel', 'Reorder level', 'number', true)}{field('unitPrice', 'Unit price', 'number', true)}
      <label className="block text-sm">Vendor<select className="input" value={form.vendorId} onChange={(e) => change('vendorId', e.target.value)}><option value="">None</option>{(vendors.data?.vendors || []).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select></label>
    </> : <>{field('contactPerson', 'Contact person')}{field('phone', 'Phone')}{field('email', 'Email', 'email')}{field('address', 'Address')}</>}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => change('isActive', e.target.checked)} /> Active</label>
    <button className="btn-primary" disabled={busy}>Save details</button>
  </form></Modal>
}

function PurchasePayment({ id, onClose, onChanged }) {
  const state = useApi('/api/clinic/operations/purchases/' + id)
  const [amount, setAmount] = useState(''), [mode, setMode] = useState('CASH'), [busy, setBusy] = useState(false)
  const p = state.data?.purchase
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/purchases/' + id + '/payment', { amount, mode }); toast.success('Payment recorded'); setAmount(''); state.reload(); onChanged() }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <Modal title={'Purchase ' + id} onClose={onClose}>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !p ? <Spinner label="Loading purchase..." /> : <div className="space-y-3">
      <p>{p.vendor_name} · {p.payment_status}</p><p>Total {money(p.total_amount)} · Paid {money(p.amount_paid)} · Due {money(p.balance_due)}</p>
      {(state.data.payments || []).map((r) => <p key={r.payment_id} className="text-sm">{dateIST(r.payment_date)} · {money(r.amount)} · {r.mode}</p>)}
      {Number(p.balance_due) > 0 && <form className="space-y-2" onSubmit={save}>
        <input className="input" required type="number" min=".01" max={p.balance_due} step=".01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{['CASH','GPAY','PHONEPE','PAYTM','DEBIT_CARD','CREDIT_CARD','BANK_TRANSFER','CHEQUE','OTHER'].map((v) => <option key={v}>{v}</option>)}</select>
        <button className="btn-primary" disabled={busy}>Record payment</button>
      </form>}
    </div>}
  </Modal>
}

function InventoryForm({ type, clinicId, clinics, onClose, onSaved }) {
  const [form, setForm] = useState({ clinicId, name: '', category: '', unit: '', contactPerson: '', phone: '', email: '', address: '', vendorId: '', purchaseDate: '', invoiceNumber: '', amountPaid: '', paymentMode: '', notes: '' })
  const [lines, setLines] = useState([{ itemId: '', quantity: 1, unitPrice: 0 }])
  const [busy, setBusy] = useState(false)
  const vendors = useApi('/api/clinic/operations/vendors', {}, { enabled: type === 'purchases' })
  const items = useApi('/api/clinic/operations/inventory', { clinicId: form.clinicId }, { enabled: type === 'purchases' })
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const field = (key, label, required = false, inputType = 'text') => <label className="block text-sm">{label}<input className="input" type={inputType} required={required} value={form[key]} onChange={(e) => change(key, e.target.value)} /></label>
  const editLine = (index, patch) => setLines((old) => old.map((line, i) => i === index ? { ...line, ...patch } : line))
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try { await api.post('/api/clinic/operations/' + type, { ...form, lines }); toast.success('Record saved'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={'New ' + (type === 'inventory' ? 'inventory item' : type === 'vendors' ? 'vendor' : 'purchase')} onClose={onClose}>
    <form className="space-y-3" onSubmit={save}>
      {type !== 'vendors' && <label className="block text-sm">Clinic<select className="input" value={form.clinicId} onChange={(e) => { change('clinicId', e.target.value); setLines([{ itemId: '', quantity: 1, unitPrice: 0 }]) }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>}
      {type === 'inventory' && <>{field('name', 'Item name', true)}{field('category', 'Category', true)}{field('unit', 'Unit', true)}</>}
      {type === 'vendors' && <>{field('name', 'Vendor name', true)}{field('contactPerson', 'Contact person')}{field('phone', 'Phone')}{field('email', 'Email', false, 'email')}{field('address', 'Address')}</>}
      {type === 'purchases' && <>
        <label className="block text-sm">Vendor<select required className="input" value={form.vendorId} onChange={(e) => change('vendorId', e.target.value)}><option value="">Select vendor</option>{(vendors.data?.vendors || []).filter((v) => v.is_active).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select></label>
        {field('purchaseDate', 'Purchase date', false, 'date')}{field('invoiceNumber', 'Invoice number')}
        {lines.map((line, i) => <div key={i} className="rounded-md border p-2">
          <select required className="input" value={line.itemId} onChange={(e) => { const item = items.data?.items.find((v) => v.item_id === e.target.value); editLine(i, { itemId: e.target.value, unitPrice: item?.unit_price || 0 }) }}><option value="">Select item</option>{(items.data?.items || []).filter((v) => v.is_active).map((v) => <option key={v.item_id} value={v.item_id}>{v.name}</option>)}</select>
          <div className="flex gap-2"><input aria-label="Quantity" className="input" type="number" min="1" step="1" required value={line.quantity} onChange={(e) => editLine(i, { quantity: e.target.value })} /><input aria-label="Unit price" className="input" type="number" min="0" step=".01" required value={line.unitPrice} onChange={(e) => editLine(i, { unitPrice: e.target.value })} /></div>
          {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</button>}
        </div>)}
        <button type="button" className="btn-outline btn-sm" onClick={() => setLines([...lines, { itemId: '', quantity: 1, unitPrice: 0 }])}>Add item</button>
        <p>Total {money(lines.reduce((sum, l) => sum + Number(l.quantity) * Number(l.unitPrice), 0))}</p>
        {field('amountPaid', 'Amount paid', false, 'number')}{field('paymentMode', 'Payment mode')}{field('notes', 'Notes')}
      </>}
      <button className="btn-primary" disabled={busy}>Save</button>
    </form>
  </Modal>
}
