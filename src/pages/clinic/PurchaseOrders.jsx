import { useEffect, useState } from 'react'
import SectionPagination from './SectionPagination'
import InventoryItemSelect from './InventoryItemSelect'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry, dateIST, todayIST } from './kit'
import { purchaseActionLines } from '../../../shared/purchase-actions.js'
import { PURCHASE_PAYMENT_MODES } from '../../../shared/purchase-payment-modes.js'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
export default function PurchaseOrders() {
  const { clinicScope, clinicId, clinics } = useClinic()
  const { isClinicAdmin } = useAuth()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const state = useApi('/api/clinic/operations/purchase-orders', { clinicId: clinicScope || undefined, status, page })
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState('')
  useEffect(() => { setPage(1); setSelected('') }, [clinicScope, status])
  const rows = state.data?.orders || []
  return <>
    <PageHeader title="Purchase orders" action={isClinicAdmin && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>New order</button>} />
    <div className="mb-4 flex flex-wrap gap-3"><Link className="text-blue-700" to="/clinic/operations/inventory">Inventory</Link><Link className="text-blue-700" to="/clinic/operations/purchases">Purchases</Link>
      <select className="input max-w-48" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['PENDING', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select></div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading orders..." /> : !rows.length ? <Empty text="No purchase orders found." /> :
      <div className="space-y-3">{rows.map((r) => <article key={r.order_id} className="card p-4"><div className="flex justify-between"><strong>{r.po_number} · {r.vendor_name}</strong><Badge>{r.status}</Badge></div>
        <p className="text-sm text-gray-500">{dateIST(r.order_date)} · {r.clinic_id} {r.net_amount != null && ' · ' + money(r.net_amount)}</p>
        <button className="btn-outline btn-sm mt-2" onClick={() => setSelected(r.order_id)}>View order</button></article>)}</div>}
    {!state.loading && !state.error && <SectionPagination page={page} hasMore={state.data?.hasMore} onPage={setPage} label="Purchase order pages" />}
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
      <InventoryItemSelect key={clinic + ':' + i} clinicId={clinic} value={l.itemId} onChange={(item) => update(i, { itemId: item?.item_id || '', unitPrice: item?.unit_price || 0 })} />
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
  const [paymentDate, setPaymentDate] = useState(todayIST()), [reference, setReference] = useState(''), [notes, setNotes] = useState('')
  if (!order) return null
  const actions = ['receive', 'return', 'pay'].filter((value) => value === 'pay'
    ? Number(order.balance_due) > 0 : purchaseActionLines(order, value).length > 0)
  const activeAction = actions.includes(action) ? action : actions[0]
  const eligible = purchaseActionLines(order, activeAction)
  const selectedLine = eligible.find((line) => line.itemId === itemId)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/purchase-orders/' + order.order_id + '/action', { action: activeAction, itemId, quantity, reason, amount, mode, paymentDate, reference, notes })
      toast.success(data.credit > 0 ? 'Recorded. Vendor credit ' + money(data.credit) : 'Order updated'); onChanged()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={order.po_number} onClose={onClose}><div className="space-y-3">
    <p>{order.vendor_name} · {order.clinic_id} · {order.status}</p>
    {(order.line_items || []).map((l) => <div key={l.itemId} className="rounded border p-2 text-sm"><strong>{l.itemName}</strong><p>Ordered {l.quantityOrdered} · Delivered {l.quantityDelivered} · Returned {(order.returns || []).filter((r) => r.itemId === l.itemId).reduce((s, r) => s + Number(r.quantity), 0)}</p></div>)}
    {canManage && <><p>Net {money(order.net_amount)} · Paid {money(order.amount_paid)} · Due {money(order.balance_due)}</p>
      {Number(order.amount_paid) > Number(order.net_amount) && <p>Vendor credit {money(Number(order.amount_paid) - Number(order.net_amount))}</p>}
      {(order.returns || []).map((r) => <p key={r.returnId} className="text-sm">Return · {r.itemName} × {r.quantity} · {money(r.amount)} · {r.reason}</p>)}
      {(order.payment_history || []).map((p) => <p key={p.paymentId} className="text-sm">Payment · {dateIST(p.date)} · {money(p.amount)} · {p.method}{p.reference ? ' · ' + p.reference : ''}{p.recordedByName ? ' · ' + p.recordedByName : ''}{p.notes ? ' · ' + p.notes : ''}</p>)}
      {order.status !== 'CANCELLED' && actions.length > 0 && <form className="space-y-2 border-t pt-3" onSubmit={save}>
        <select aria-label="Order action" className="input" value={activeAction} onChange={(e) => { setAction(e.target.value); setItem(''); setQuantity(1) }}>{actions.map((a) => <option key={a} value={a}>{{ receive: 'Receive stock', return: 'Return stock', pay: 'Record payment' }[a]}</option>)}</select>
        {activeAction === 'pay' ? <><input className="input" type="number" min=".01" max={Number(order.balance_due)} step=".01" required placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <label className="block text-sm">Payment mode<select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{PURCHASE_PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="block text-sm">Payment date<input className="input" type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></label>
          <label className="block text-sm">Reference<input className="input" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
          <label className="block text-sm">Notes<input className="input" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label></> :
          <><select aria-label="Order item" className="input" required value={itemId} onChange={(e) => { setItem(e.target.value); setQuantity(1) }}><option value="">Select item</option>{eligible.map((l) => <option key={l.itemId} value={l.itemId}>{l.itemName} · {l.available} available</option>)}</select>
            <input aria-label="Quantity" className="input" required type="number" min="1" max={selectedLine?.available || 1} step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            {activeAction === 'return' && <input className="input" required placeholder="Return reason" value={reason} onChange={(e) => setReason(e.target.value)} />}</>}
        <button className="btn-primary" disabled={busy}>Confirm {activeAction}</button>
      </form>}</>}
  </div></Modal>
}
