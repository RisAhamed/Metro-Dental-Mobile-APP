import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry, dateIST } from './kit'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
export default function PurchaseOrders() {
  const { clinicScope, clinicId, clinics } = useClinic()
  const { isClinicAdmin } = useAuth()
  const state = useApi('/api/clinic/operations/purchase-orders', { clinicId: clinicScope || undefined })
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState('')
  const [status, setStatus] = useState('')
  const rows = (state.data?.orders || []).filter((r) => !status || r.status === status)
  return <>
    <PageHeader title="Purchase orders" action={isClinicAdmin && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>New order</button>} />
    <div className="mb-4 flex flex-wrap gap-3"><Link className="text-blue-700" to="/clinic/operations/inventory">Inventory</Link><Link className="text-blue-700" to="/clinic/operations/purchases">Purchases</Link>
      <select className="input max-w-48" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['PENDING', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select></div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading orders..." /> : !rows.length ? <Empty text="No purchase orders found." /> :
      <div className="space-y-3">{rows.map((r) => <article key={r.order_id} className="card p-4"><div className="flex justify-between"><strong>{r.po_number} · {r.vendor_name}</strong><Badge>{r.status}</Badge></div>
        <p className="text-sm text-gray-500">{dateIST(r.order_date)} · {r.clinic_id} {r.net_amount != null && ' · ' + money(r.net_amount)}</p>
        <button className="btn-outline btn-sm mt-2" onClick={() => setSelected(r.order_id)}>View order</button></article>)}</div>}
    {creating && <NewOrder clinicId={clinicId} clinics={clinics} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); state.reload() }} />}
    {selected && <OrderActions order={state.data?.orders.find((r) => r.order_id === selected)} canManage={isClinicAdmin}
      onClose={() => setSelected('')} onChanged={() => { setSelected(''); state.reload() }} />}
  </>
}
function NewOrder({ clinicId, clinics, onClose, onSaved }) {
  const [clinic, setClinic] = useState(clinicId), [vendorId, setVendor] = useState('')
  const [lines, setLines] = useState([{ itemId: '', quantity: 1, unitPrice: 0 }])
  const [notes, setNotes] = useState(''), [busy, setBusy] = useState(false)
  const vendors = useApi('/api/clinic/operations/vendors')
  const items = useApi('/api/clinic/operations/inventory', { clinicId: clinic })
  const update = (i, patch) => setLines(lines.map((l, n) => n === i ? { ...l, ...patch } : l))
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/purchase-orders', { clinicId: clinic, vendorId, lines, notes }); toast.success('Order created'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="New purchase order" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block">Clinic<select className="input" value={clinic} onChange={(e) => { setClinic(e.target.value); setLines([{ itemId: '', quantity: 1, unitPrice: 0 }]) }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>
    <label className="block">Vendor<select className="input" required value={vendorId} onChange={(e) => setVendor(e.target.value)}><option value="">Select vendor</option>{(vendors.data?.vendors || []).filter((v) => v.is_active).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select></label>
    {lines.map((l, i) => <div className="space-y-2 rounded border p-3" key={i}>
      <select className="input" required value={l.itemId} onChange={(e) => { const item = items.data?.items.find((v) => v.item_id === e.target.value); update(i, { itemId: e.target.value, unitPrice: item?.unit_price || 0 }) }}><option value="">Select item</option>{(items.data?.items || []).filter((v) => v.is_active).map((v) => <option key={v.item_id} value={v.item_id}>{v.name}</option>)}</select>
      <div className="flex gap-2"><input aria-label="Quantity" className="input" required type="number" min="1" step="1" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} />
        <input aria-label="Unit price" className="input" required type="number" min="0" step=".01" value={l.unitPrice} onChange={(e) => update(i, { unitPrice: e.target.value })} /></div>
      {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</button>}
    </div>)}
    <button type="button" className="btn-outline btn-sm" onClick={() => setLines([...lines, { itemId: '', quantity: 1, unitPrice: 0 }])}>Add item</button>
    <p>Total {money(lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitPrice), 0))}</p>
    <input className="input" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
    <button className="btn-primary" disabled={busy}>Create order</button>
  </form></Modal>
}
function OrderActions({ order, canManage, onClose, onChanged }) {
  const [action, setAction] = useState('receive'), [itemId, setItem] = useState('')
  const [quantity, setQuantity] = useState(1), [reason, setReason] = useState('')
  const [amount, setAmount] = useState(''), [mode, setMode] = useState('CASH'), [busy, setBusy] = useState(false)
  if (!order) return null
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/purchase-orders/' + order.order_id + '/action', { action, itemId, quantity, reason, amount, mode })
      toast.success(data.credit > 0 ? 'Recorded. Vendor credit ' + money(data.credit) : 'Order updated'); onChanged()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={order.po_number} onClose={onClose}><div className="space-y-3">
    <p>{order.vendor_name} · {order.clinic_id} · {order.status}</p>
    {(order.line_items || []).map((l) => <div key={l.itemId} className="rounded border p-2 text-sm"><strong>{l.itemName}</strong><p>Ordered {l.quantityOrdered} · Delivered {l.quantityDelivered}</p></div>)}
    {canManage && <><p>Net {money(order.net_amount)} · Paid {money(order.amount_paid)} · Due {money(order.balance_due)}</p>
      {Number(order.amount_paid) > Number(order.net_amount) && <p>Vendor credit {money(Number(order.amount_paid) - Number(order.net_amount))}</p>}
      {(order.returns || []).map((r) => <p key={r.returnId} className="text-sm">Return · {r.itemName} × {r.quantity} · {money(r.amount)} · {r.reason}</p>)}
      {(order.payment_history || []).map((p) => <p key={p.paymentId} className="text-sm">Payment · {money(p.amount)} · {p.method}</p>)}
      <form className="space-y-2 border-t pt-3" onSubmit={save}>
        <select className="input" value={action} onChange={(e) => setAction(e.target.value)}><option value="receive">Receive stock</option><option value="return">Return stock</option><option value="pay">Record payment</option></select>
        {action === 'pay' ? <><input className="input" type="number" min=".01" step=".01" required placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{['CASH','GPAY','PHONEPE','PAYTM','DEBIT_CARD','CREDIT_CARD','BANK_TRANSFER','CHEQUE','OTHER'].map((m) => <option key={m}>{m}</option>)}</select></> :
          <><select className="input" required value={itemId} onChange={(e) => setItem(e.target.value)}><option value="">Select item</option>{(order.line_items || []).map((l) => <option key={l.itemId} value={l.itemId}>{l.itemName}</option>)}</select>
            <input className="input" required type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            {action === 'return' && <input className="input" required placeholder="Return reason" value={reason} onChange={(e) => setReason(e.target.value)} />}</>}
        <button className="btn-primary" disabled={busy}>Confirm {action}</button>
      </form></>}
  </div></Modal>
}
