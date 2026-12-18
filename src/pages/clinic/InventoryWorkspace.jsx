import { useEffect, useState } from 'react'
import { PURCHASE_PAYMENT_MODES } from '../../../shared/purchase-payment-modes.js'
import InventoryItemQuickAdd from './InventoryItemQuickAdd'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { Modal, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry, dateIST, todayIST } from './kit'
import SectionPagination from './SectionPagination'
import InventoryItemSelect from './InventoryItemSelect'

const tabs = [['inventory', 'Inventory'], ['vendors', 'Vendors'], ['purchases', 'Purchases']]
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export default function InventoryWorkspace({ module }) {
  const { clinicScope, clinicId, clinics } = useClinic()
  const { isClinicAdmin, isClinicStaff, isSuperAdmin } = useAuth()
  const [search, setSearch] = useState('')
  const [inventoryClinic, setInventoryClinic] = useState(clinicScope || '')
  useEffect(() => { setInventoryClinic(clinicScope || '') }, [clinicScope])
  const searchQuery = useDebounced(search, 300)
  const [low, setLow] = useState(false)
  const [category, setCategory] = useState('')
  const [vendor, setVendor] = useState('')
  const [payment, setPayment] = useState('')
  const [purchaseVendor, setPurchaseVendor] = useState('')
  const [from, setFrom] = useState(''), [to, setTo] = useState('')
  const [sort, setSort] = useState('newest')
  const [inventoryPage, setInventoryPage] = useState(1)
  useEffect(() => { setInventoryPage(1) }, [inventoryClinic, searchQuery, category, vendor, low])
  const [purchasePage, setPurchasePage] = useState(1)
  useEffect(() => { setPurchasePage(1) }, [clinicScope, searchQuery, payment, purchaseVendor, from, to, sort])
  const [suggestOpen, setSuggestOpen] = useState(false)
  const purchaseSuggestions = useApi('/api/clinic/operations/purchase-suggestions',
    { q: searchQuery, clinicId: clinicScope || undefined },
    { enabled: module === 'purchases' && suggestOpen && searchQuery.trim().length >= 2 })
  const [modal, setModal] = useState('')
  const [editing, setEditing] = useState(null)
  const [consuming, setConsuming] = useState(null)
  const [detailRevision, setDetailRevision] = useState(0)
  const [params] = useSearchParams()
  const purchaseId = /^[\w-]+$/.test(params.get('purchase') || '') ? params.get('purchase') : ''
  const purchaseLink = (id) => {
    const next = new URLSearchParams(params)
    if (id) next.set('purchase', id)
    else next.delete('purchase')
    return '?' + next.toString()
  }
  const detailType = params.get('detailType')
  const detailId = params.get('detailId')
  const detail = ['inventory', 'vendors'].includes(detailType) && /^[\w-]+$/.test(detailId || '')
    ? { type: detailType, id: detailId } : null
  const detailLink = (value) => {
    const next = new URLSearchParams(params)
    if (value) { next.set('detailType', value.type); next.set('detailId', value.id) }
    else { next.delete('detailType'); next.delete('detailId') }
    return '?' + next.toString()
  }
  const categories = useApi('/api/clinic/lists/inventory-categories', {}, { enabled: module === 'inventory' })
  const vendors = useApi('/api/clinic/operations/vendors', {}, { enabled: module === 'inventory' })
  const state = useApi('/api/clinic/operations/' + module, { clinicId: (module === 'inventory' ? inventoryClinic : clinicScope) || undefined,
    ...(module === 'purchases' ? { search: searchQuery, payment: isClinicAdmin ? payment : undefined, vendorId: purchaseVendor, from, to, sort, page: purchasePage } : {}),
    ...(module === 'inventory' ? { search: searchQuery, category, vendorId: vendor, low: String(low), page: inventoryPage } : {}) })
  const rows = (state.data?.[module === 'inventory' ? 'items' : module] || []).filter((r) => {
    if (module === 'inventory' && low && Number(r.quantity_in_stock) > Number(r.reorder_level || 0)) return false
    return module !== 'vendors' || !search || [r.name, r.email, r.phone].join(' ').toLowerCase().includes(search.toLowerCase())
  })
  const title = tabs.find(([key]) => key === module)[1]
  if (purchaseId) return <PurchasePayment key={purchaseId} id={purchaseId} backLink={purchaseLink('')} onChanged={state.reload} />
  const dialogs = <>
    {editing && <EditDetails type={module} row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setDetailRevision((n) => n + 1); state.reload() }} />}
    {consuming && <ConsumeStock item={consuming} onClose={() => setConsuming(null)} onSaved={() => { setConsuming(null); setDetailRevision((n) => n + 1); state.reload() }} />}
  </>
  if (detail && detail.type === module) return <>
    <StockDetail key={detail.type + ':' + detail.id} detail={detail} canSeeFinancials={isClinicAdmin} backLink={detailLink(null)} purchaseLink={purchaseLink}
      onEdit={isClinicAdmin ? setEditing : undefined} onConsume={isClinicStaff ? setConsuming : undefined} refreshKey={detailRevision} />
    {dialogs}
  </>
  return <>
    <PageHeader title={title} action={isClinicAdmin && <button className="btn-primary btn-sm" onClick={() => setModal(module)}>New {module === 'inventory' ? 'item' : module === 'vendors' ? 'vendor' : 'purchase'}</button>} />
    <div className="mb-4 flex flex-wrap gap-2">{tabs.map(([key, label]) => <Link key={key} to={'/clinic/operations/' + key} className={'rounded-md px-3 py-2 text-sm ' + (key === module ? 'bg-blue-600 text-white' : 'bg-gray-100')}>{label}</Link>)}</div>
    <Link className="mb-4 inline-block text-sm text-blue-700" to="/clinic/operations/purchase-orders">Purchase orders and returns</Link>
    <div className="mb-4 flex flex-wrap gap-3">
      <div className="relative max-w-sm flex-1" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSuggestOpen(false) }}>
        <input className="input" placeholder={module === 'purchases' ? 'Search product, vendor or purchase' : 'Search ' + title.toLowerCase()}
          value={search} onFocus={() => setSuggestOpen(true)} onChange={(e) => { setSearch(e.target.value); setPurchaseVendor(''); setSuggestOpen(true) }}
          onKeyDown={(e) => { if (e.key === 'Escape') setSuggestOpen(false) }} />
        {module === 'purchases' && suggestOpen && searchQuery.trim().length >= 2 && purchaseSuggestions.data &&
          <div className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border bg-white shadow-lg">
            {(purchaseSuggestions.data.vendors || []).map((v) => <button key={v.vendorId} className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
              onClick={() => { setPurchaseVendor(v.vendorId); setSearch(''); setSuggestOpen(false) }}>Vendor · {v.name}</button>)}
            {(purchaseSuggestions.data.products || []).map((v) => <button key={v.itemName} className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
              onClick={() => { setSearch(v.itemName); setSuggestOpen(false) }}>Product · {v.itemName} ({v.purchaseCount})</button>)}
            {(purchaseSuggestions.data.purchases || []).map((v) => <button key={v.purchaseId} className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
              onClick={() => { setSearch(v.purchaseNumber); setSuggestOpen(false) }}>{v.purchaseNumber} · {v.vendorName}</button>)}
            {!['vendors', 'products', 'purchases'].some((k) => purchaseSuggestions.data[k]?.length) && <p className="px-3 py-2 text-sm text-gray-500">No matches</p>}
          </div>}
      </div>
      {module === 'inventory' && <>
        {isSuperAdmin && <select aria-label="Inventory clinic" className="input max-w-48" value={inventoryClinic} onChange={(e) => setInventoryClinic(e.target.value)}>
          <option value="">All clinics</option>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
        </select>}
        <select aria-label="Category" className="input max-w-48" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{(categories.data?.items || []).map((c) => <option key={c.id}>{c.name}</option>)}</select>
        <select aria-label="Vendor" className="input max-w-48" value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">All vendors</option>{(vendors.data?.vendors || []).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select>
        {(category || vendor || low || search) && <button className="btn-ghost btn-sm" onClick={() => { setCategory(''); setVendor(''); setLow(false); setSearch('') }}>Clear filters</button>}
      </>}
      {module === 'inventory' && <label className="flex items-center gap-2"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Low stock</label>}
      {module === 'purchases' && <>
        <input aria-label="Purchase start date" className="input max-w-44" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input aria-label="Purchase end date" className="input max-w-44" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        {isClinicAdmin && <select aria-label="Payment status" className="input max-w-44" value={payment} onChange={(e) => setPayment(e.target.value)}><option value="">All payments</option>{['UNPAID', 'PARTIALLY_PAID', 'PAID'].map((v) => <option key={v}>{v}</option>)}</select>}
        <select aria-label="Purchase sort" className="input max-w-44" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Newest</option><option value="oldest">Oldest</option>
          {isClinicAdmin && <><option value="highest">Highest amount</option><option value="lowest">Lowest amount</option></>}
        </select>
        {(search || purchaseVendor || from || to || payment || sort !== 'newest') && <button className="btn-ghost btn-sm"
          onClick={() => { setSearch(''); setPurchaseVendor(''); setFrom(''); setTo(''); setPayment(''); setSort('newest'); setSuggestOpen(false) }}>Clear filters</button>}
        {purchaseVendor && <button className="btn-outline btn-sm" onClick={() => setPurchaseVendor('')}>Vendor: {purchaseVendor} ×</button>}
      </>}
    </div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading records..." /> : !rows.length ? <Empty text="No records found." /> :
      <div className={module === 'inventory' || module === 'vendors' ? 'grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'space-y-3'}>{rows.map((row) => <article key={row.item_id || row.vendor_id || row.purchase_id} className="card p-4">
        {module === 'inventory' && <><div className="flex justify-between gap-2"><Link className="text-left font-semibold text-blue-700" to={detailLink({ type: 'inventory', id: row.item_id })}>{row.name}</Link><Badge tone={row.quantity_in_stock <= (row.reorder_level || 0) ? 'amber' : 'green'}>{row.quantity_in_stock} {row.unit}</Badge></div>
          <p className="text-sm text-gray-500">{row.category} · Unit: {row.unit}</p>
          {isClinicAdmin && <p className="text-sm">{money(row.unit_price)} / {row.unit}</p>}
          <p className="mt-2 text-xs text-gray-500">{row.clinic_id}{row.last_purchase_date && ' · Last purchase ' + dateIST(row.last_purchase_date)}</p>
          <div className="mt-3 flex flex-wrap gap-2"><Link className="btn-outline btn-sm" to={detailLink({ type: 'inventory', id: row.item_id })}>View</Link>
            {isClinicStaff && row.is_active && <button className="btn-outline btn-sm" onClick={() => setConsuming(row)}>Consume</button>}</div></>}
        {module === 'vendors' && <><Link className="text-left font-semibold text-blue-700" to={detailLink({ type: 'vendors', id: row.vendor_id })}>{row.name}</Link><p className="text-sm text-gray-500">{[row.contact_person, row.phone, row.email, row.address].filter(Boolean).join(' · ')}</p></>}
        {isClinicAdmin && ['inventory', 'vendors'].includes(module) && <button className="btn-outline btn-sm mt-2" onClick={() => setEditing(row)}>Edit details</button>}
        {module === 'purchases' && <><div className="flex justify-between"><strong>{row.purchase_number} · {row.vendor_name}</strong>{row.payment_status && <Badge>{row.payment_status}</Badge>}</div>
          <p className="text-sm text-gray-500">{dateIST(row.purchase_date)} · {row.clinic_id} {row.total_amount != null && ' · ' + money(row.total_amount)}</p>
          <ul className="mt-2 text-sm">{(row.line_items || []).map((line, i) => <li key={i}>{line.itemName} × {line.quantity}</li>)}</ul></>}
        {module === 'purchases' && <Link className="btn-outline btn-sm mt-2 inline-block" to={purchaseLink(row.purchase_id)}>View purchase</Link>}
      </article>)}</div>}
    {module === 'inventory' && !state.loading && !state.error && <SectionPagination page={inventoryPage} hasMore={state.data?.hasMore} onPage={setInventoryPage} label="Inventory pages" />}
    {module === 'purchases' && !state.loading && !state.error && <SectionPagination page={purchasePage} hasMore={state.data?.hasMore} onPage={setPurchasePage} label="Purchase history pages" />}
    {modal && <InventoryForm type={modal} clinicId={clinicId} clinics={clinics} onClose={() => setModal('')} onSaved={() => { setModal(''); state.reload() }} />}
    {dialogs}
  </>
}

function StockDetail({ detail, canSeeFinancials, backLink, purchaseLink, onEdit, onConsume, refreshKey }) {
  const inventory = detail.type === 'inventory'
  const [page, setPage] = useState(1)
  const state = useApi('/api/clinic/operations/' + detail.type + '/' + detail.id + '/detail', { page })
  useEffect(() => { if (refreshKey) state.reload() }, [refreshKey])
  const record = inventory ? state.data?.item : state.data?.vendor
  const history = inventory ? state.data?.history : state.data?.purchases
  return <section className="mx-auto max-w-4xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">{record?.name || (inventory ? 'Inventory detail' : 'Vendor detail')}</h1>
      <div className="flex flex-wrap gap-2">
        {record && onEdit && <button className="btn-outline btn-sm" onClick={() => onEdit(record)}>Edit details</button>}
        {inventory && record?.is_active && onConsume && <button className="btn-outline btn-sm" onClick={() => onConsume(record)}>Consume stock</button>}
        <Link className="btn-outline btn-sm" to={backLink}>Back to {inventory ? 'inventory' : 'vendors'}</Link>
      </div>
    </div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !record ? <Spinner label="Loading details..." /> :
      <div className="space-y-4">
        {inventory ? <div className="space-y-1 text-sm">
          <p>{record.category} · {record.clinic_id}</p>
          <p>Stock: {record.quantity_in_stock} {record.unit} · Reorder level: {record.reorder_level}</p>
          <p>Last vendor: {record.vendor_name || '—'}</p>
          <p>Last purchase price: {record.last_purchase_price == null ? '—' : money(record.last_purchase_price)}</p>
          <p>Last purchase: {record.last_purchase_date ? dateIST(record.last_purchase_date) : '—'}</p>
        </div> : <>
          <p className="text-sm">{[record.contact_person, record.phone, record.email, record.address].filter(Boolean).join(' · ') || 'No contact details'}</p>
          {canSeeFinancials && state.data?.totals && <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {Object.entries({ Purchased: 'purchased', Paid: 'paid', Outstanding: 'outstanding' }).map(([label, key]) =>
              <div className="rounded-md bg-gray-100 p-3" key={key}><p className="text-xs">{label}</p><strong>{money(state.data.totals[key])}</strong></div>)}
          </div>}
        </>}
        <h3 className="font-semibold">{inventory ? 'Purchase history' : 'Recent purchases'}</h3>
        {!history?.length ? <p className="text-sm text-gray-500">No purchases found.</p> : history.map((p, i) =>
          <div className="rounded-md border p-3 text-sm" key={p.purchase_id + ':' + i}>
            <p className="font-medium">{p.purchase_number} · {dateIST(p.purchase_date)}</p>
            {inventory && <p>{p.vendor_name} · Qty {p.item.quantity}</p>}
            {canSeeFinancials && <p>{inventory ? money(p.item.unitPrice) + ' / unit · ' + money(p.item.totalPrice) : money(p.total_amount)} · {p.payment_status || '—'}</p>}
            <Link className="mt-2 inline-block text-blue-700 hover:underline" to={purchaseLink(p.purchase_id)}>View purchase{canSeeFinancials ? ' and payments' : ''}</Link>
          </div>)}
        {!state.loading && !state.error && <SectionPagination page={page} hasMore={state.data?.hasMore} onPage={setPage} label="Purchase history pages" />}
      </div>}
  </section>
}

function ConsumeStock({ item, onClose, onSaved }) {
  const [quantity, setQuantity] = useState('1'), [notes, setNotes] = useState(''), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      await api.post('/api/clinic/operations/inventory/' + item.item_id + '/consume', { quantity, clinicId: item.clinic_id, notes })
      toast.success('Stock and consumption recorded'); onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Consume stock" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="font-semibold">{item.name}</p><p className="text-sm">Available: {item.quantity_in_stock} {item.unit}</p>
    <label className="block text-sm">Quantity<input className="input" type="number" required min="1" max={item.quantity_in_stock} step="1"
      value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
    <label className="block text-sm">Notes (optional)<textarea className="input" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy || Number(item.quantity_in_stock) < 1}>Record consumption</button>
  </form></Modal>
}

function EditDetails({ type, row, onClose, onSaved }) {
  const inventory = type === 'inventory'
  const [form, setForm] = useState({ name: row.name, category: row.category || '', unit: row.unit || '',
    reorderLevel: row.reorder_level ?? 10, unitPrice: row.unit_price ?? 0, vendorId: row.vendor_id || '',
    contactPerson: row.contact_person || '', phone: row.phone || '', email: row.email || '', address: row.address || '', isActive: row.is_active })
  const [busy, setBusy] = useState(false)
  const vendors = useApi('/api/clinic/operations/vendors', {}, { enabled: inventory })
  const categories = useApi('/api/clinic/lists/inventory-categories', {}, { enabled: inventory })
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
    {inventory ? <><CategoryField categories={categories.data?.items} value={form.category} onChange={(name, unit) => setForm((old) => ({ ...old, category: name, unit: unit || old.unit }))} />{field('unit', 'Unit', 'text', true)}
      {field('reorderLevel', 'Reorder level', 'number', true)}{field('unitPrice', 'Unit price', 'number', true)}
      <label className="block text-sm">Vendor<select className="input" value={form.vendorId} onChange={(e) => change('vendorId', e.target.value)}><option value="">None</option>{(vendors.data?.vendors || []).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select></label>
    </> : <>{field('contactPerson', 'Contact person')}{field('phone', 'Phone')}{field('email', 'Email', 'email')}{field('address', 'Address')}</>}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => change('isActive', e.target.checked)} /> Active</label>
    <button className="btn-primary" disabled={busy}>Save details</button>
  </form></Modal>
}

function CategoryField({ categories = [], value, onChange }) {
  if (!categories.length) return <label className="block text-sm">Category<input required className="input" value={value} onChange={(e) => onChange(e.target.value)} /></label>
  return <label className="block text-sm">Category<select required className="input" value={value} onChange={(e) => onChange(e.target.value, categories.find((c) => c.name === e.target.value)?.unit)}>
    <option value="">Select category</option>
    {value && !categories.some((c) => c.name === value) && <option value={value}>{value}</option>}
    {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
  </select></label>
}

function PurchasePayment({ id, backLink, onChanged }) {
  const { isClinicAdmin } = useAuth()
  const state = useApi('/api/clinic/operations/purchases/' + id)
  const [amount, setAmount] = useState(''), [mode, setMode] = useState('CASH'), [busy, setBusy] = useState(false)
  const [reference, setReference] = useState(''), [notes, setNotes] = useState('')
  const [paymentDate, setPaymentDate] = useState(todayIST())
  const p = state.data?.purchase
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/purchases/' + id + '/payment', { amount, mode, reference, notes, paymentDate }); toast.success('Payment recorded'); setAmount(''); setReference(''); setNotes(''); state.reload(); onChanged() }
    catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <section className="mx-auto max-w-3xl space-y-4">
    <Link className="btn-outline btn-sm inline-block" to={backLink}>Back to previous list</Link>
    <h1 className="text-2xl font-semibold">{p?.purchase_number || id}{p?.vendor_name ? ' — ' + p.vendor_name : ''}</h1>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !p ? <Spinner label="Loading purchase..." /> : <div className="space-y-3">
      <p>{p.vendor_name} · {dateIST(p.purchase_date)} · {p.clinic_id}</p>
      {p.invoice_number && <p>Invoice: {p.invoice_number}</p>}
      <h3 className="font-semibold">Line items</h3>
      <div className="card p-4">{(p.line_items || []).map((l, i) => <div className="flex justify-between gap-2 border-b py-2 text-sm" key={i}>
        <span>{l.itemName} × {l.quantity} {l.unit}</span>{isClinicAdmin && l.totalPrice != null && <strong>{money(l.totalPrice)}</strong>}</div>)}</div>
      {p.notes && <p>Notes: {p.notes}</p>}
      {isClinicAdmin && <><p>{p.payment_status} · Total {money(p.total_amount)} · Paid {money(p.amount_paid)} · Due {money(p.balance_due)}</p>
      <h3 className="font-semibold">Payment history</h3>
      {!(state.data.payments || []).length && <p className="text-sm text-gray-500">No payments yet.</p>}
      {(state.data.payments || []).map((r) => <p key={r.payment_id} className="text-sm">{dateIST(r.payment_date)} · {money(r.amount)} · {r.mode} · {r.reference || '—'} · {r.recorded_by_name}{r.notes ? ' · ' + r.notes : ''}</p>)}
      {Number(p.balance_due) > 0 && <form className="space-y-2" onSubmit={save}>
        <input className="input" required type="number" min=".01" max={p.balance_due} step=".01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{PURCHASE_PAYMENT_MODES.map((v) => <option key={v}>{v}</option>)}</select>
        <label className="block text-sm">Payment date<input className="input" type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></label>
        <input className="input" placeholder="Payment reference" value={reference} onChange={(e) => setReference(e.target.value)} />
        <input className="input" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button className="btn-primary" disabled={busy}>Record payment</button>
      </form>}</>}
    </div>}
  </section>
}

function InventoryForm({ type, clinicId, clinics, onClose, onSaved }) {
  const [form, setForm] = useState({ clinicId, name: '', category: '', unit: '', reorderLevel: 10, unitPrice: 0, contactPerson: '', phone: '', email: '', address: '', vendorId: '', purchaseDate: '', invoiceNumber: '', fullAmount: '', amountPaid: '', paymentMode: '', notes: '' })
  const [lines, setLines] = useState([{ itemId: '', quantity: 1, unitPrice: 0 }])
  const [busy, setBusy] = useState(false)
  const [quickAdd, setQuickAdd] = useState(false)
  const vendors = useApi('/api/clinic/operations/vendors', {}, { enabled: type === 'purchases' || type === 'inventory' })
  const categories = useApi('/api/clinic/lists/inventory-categories', {}, { enabled: type === 'inventory' })
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const field = (key, label, required = false, inputType = 'text') => <label className="block text-sm">{label}<input className="input" type={inputType} step={inputType === 'number' ? (key === 'reorderLevel' ? '1' : '.01') : undefined} min={inputType === 'number' ? 0 : undefined} required={required} value={form[key]} onChange={(e) => change(key, e.target.value)} /></label>
  const editLine = (index, patch) => setLines((old) => old.map((line, i) => i === index ? { ...line, ...patch } : line))
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try { await api.post('/api/clinic/operations/' + type, { ...form, lines }); toast.success('Record saved'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <><Modal title={'New ' + (type === 'inventory' ? 'inventory item' : type === 'vendors' ? 'vendor' : 'purchase')} onClose={onClose}>
    <form className="space-y-3" onSubmit={save}>
      {type !== 'vendors' && <label className="block text-sm">Clinic<select className="input" value={form.clinicId} onChange={(e) => { change('clinicId', e.target.value); setLines([{ itemId: '', quantity: 1, unitPrice: 0 }]) }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>}
      {type === 'inventory' && <>{field('name', 'Item name', true)}<CategoryField categories={categories.data?.items} value={form.category} onChange={(name, unit) => setForm((old) => ({ ...old, category: name, unit: unit || old.unit }))} />{field('unit', 'Unit', true)}
        {field('reorderLevel', 'Reorder level', true, 'number')}{field('unitPrice', 'Unit price', true, 'number')}
        <label className="block text-sm">Vendor<select className="input" value={form.vendorId} onChange={(e) => change('vendorId', e.target.value)}><option value="">None</option>{(vendors.data?.vendors || []).filter((v) => v.is_active).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select></label></>}
      {type === 'vendors' && <>{field('name', 'Vendor name', true)}{field('contactPerson', 'Contact person')}{field('phone', 'Phone')}{field('email', 'Email', false, 'email')}{field('address', 'Address')}</>}
      {type === 'purchases' && <>
        <label className="block text-sm">Vendor<select required className="input" value={form.vendorId} onChange={(e) => change('vendorId', e.target.value)}><option value="">Select vendor</option>{(vendors.data?.vendors || []).filter((v) => v.is_active).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}</select></label>
        {field('purchaseDate', 'Purchase date', false, 'date')}{field('invoiceNumber', 'Invoice number')}
        {lines.map((line, i) => <div key={i} className="rounded-md border p-2">
          <InventoryItemSelect key={form.clinicId + ':' + i} clinicId={form.clinicId} value={line.itemId} onChange={(item) => editLine(i, { itemId: item?.item_id || '', unitPrice: item?.unit_price || 0 })} />
          <div className="flex gap-2"><input aria-label="Quantity" className="input" type="number" min="1" step="1" required value={line.quantity} onChange={(e) => editLine(i, { quantity: e.target.value })} /><input aria-label="Unit price" className="input" type="number" min="0" step=".01" required value={line.unitPrice} onChange={(e) => editLine(i, { unitPrice: e.target.value })} /></div>
          {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))}>Remove</button>}
        </div>)}
        <button type="button" className="btn-outline btn-sm" onClick={() => setLines([...lines, { itemId: '', quantity: 1, unitPrice: 0 }])}>Add item</button>
        <button type="button" className="btn-outline btn-sm" onClick={() => setQuickAdd(true)}>Add to catalog</button>
        <p>Computed total {money(lines.reduce((sum, l) => sum + Number(l.quantity) * Number(l.unitPrice), 0))}</p>
        {field('fullAmount', 'Full invoice amount (optional)', false, 'number')}
        <p className="text-sm text-gray-500">Leave blank to use the computed total.</p>
        {field('amountPaid', 'Amount paid', false, 'number')}
        {Number(form.amountPaid) > 0 && <>
          <label className="block text-sm">Payment mode<select className="input" required value={form.paymentMode} onChange={(e) => change('paymentMode', e.target.value)}>
            <option value="">Select mode</option>{PURCHASE_PAYMENT_MODES.map((mode) => <option key={mode}>{mode}</option>)}
          </select></label>
          {field('paymentReference', 'Payment reference')}
        </>}{field('notes', 'Notes')}
      </>}
      <button className="btn-primary" disabled={busy}>Save</button>
    </form>
  </Modal>{quickAdd && <InventoryItemQuickAdd clinicId={form.clinicId} onClose={() => setQuickAdd(false)} onCreated={({ itemId, unitPrice }) => {
    setQuickAdd(false); setLines((old) => old.some((line) => line.itemId === itemId) ? old :
      old.length === 1 && !old[0].itemId ? [{ itemId, quantity: 1, unitPrice }] : [...old, { itemId, quantity: 1, unitPrice }]);
  }} />}</>
}
