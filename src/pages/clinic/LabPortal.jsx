import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { useApi, useDebounced } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { Badge, Empty, Retry, dateIST } from './kit'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
export default function LabPortal() {
  const { role, homePath, logout } = useAuth()
  const [params, setParams] = useSearchParams()
  const view = ['orders', 'finance'].includes(params.get('view')) ? params.get('view') : 'dashboard'
  const selected = params.get('order') || ''
  const [clinic, setClinic] = useState('')
  const [status, setStatus] = useState('')
  const [payment, setPayment] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const query = useDebounced(search.trim(), 300)
  const enabled = role === 'LAB_TECHNICIAN'
  const summary = useApi('/api/lab-portal/summary', { clinicId: view === 'finance' ? clinic || undefined : undefined, payment: view === 'finance' ? payment || undefined : undefined }, { enabled })
  const state = useApi('/api/lab-portal/orders', { clinicId: clinic || undefined, status: status || undefined,
    payment: payment || undefined, search: query || undefined, page }, { enabled: enabled && view !== 'dashboard' })
  const detail = useApi('/api/lab-portal/orders/' + encodeURIComponent(selected), {}, { enabled: enabled && Boolean(selected) })
  const setSelected = (id) => {
    const next = new URLSearchParams(params)
    if (id) next.set('order', id)
    else next.delete('order')
    setParams(next, { replace: !id })
  }
  const changeView = (nextView) => {
    setParams(nextView === 'dashboard' ? {} : { view: nextView })
    setStatus(''); setPayment(''); setSearch(''); setPage(1)
  }
  const change = (setter) => (event) => { setter(event.target.value); setPage(1) }
  if (role !== 'LAB_TECHNICIAN') return <Navigate to={homePath} replace />
  const stats = view === 'dashboard' && clinic ? summary.data?.byClinic?.[clinic] : summary.data?.combined
  const clinicName = (id) => summary.data?.byClinic?.[id]?.name || id
  const clear = () => { setClinic(''); setStatus(''); setPayment(''); setSearch(''); setPage(1) }
  return <div className="flex min-h-[100dvh] flex-col bg-gray-50 lg:flex-row">
    <aside className="border-b bg-white p-4 lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
      <h1 className="mb-4 text-xl font-bold text-blue-700">Dental Clinic</h1>
      <nav className="flex flex-wrap gap-2 lg:flex-col" aria-label="Lab navigation">
        {[['dashboard', 'Dashboard'], ['orders', 'Lab orders'], ['finance', 'Finance']].map(([key, label]) =>
          <button key={key} className={view === key ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => changeView(key)}>{label}</button>)}
      </nav>
    </aside>
    <main className="min-w-0 flex-1 p-4 sm:p-6">
      <header className="mb-5 flex items-center justify-between"><h2 className="text-2xl font-bold">{view === 'dashboard' ? 'Lab dashboard' : view === 'orders' ? 'Lab orders' : 'Lab finance'}</h2>
        <button className="btn-outline btn-sm" onClick={logout}>Log out</button></header>
      {!selected && <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter by clinic">
        {[['', 'Both clinics'], ['clinic_a', 'Kodambakkam'], ['clinic_b', 'Mylapore']].map(([id, label]) =>
          <button key={id} className={clinic === id ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => { setClinic(id); setPage(1) }}>{label}</button>)}
      </div>}
      {!selected && summary.error && <Retry message={summary.error} onRetry={summary.reload} />}
      {!selected && view === 'dashboard' && stats && <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">{[['Total orders', stats.total], ['Pending', stats.pending], ['In progress', stats.inProgress],
          ['Completed', stats.completed], ['Open issues', stats.openIssues]].map(([label, value]) => <div className="card p-4" key={label}>
            <p className="text-xs text-gray-500">{label}</p><p className="text-2xl font-semibold">{value}</p></div>)}</div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="card p-4"><h3 className="font-semibold">Amount paid</h3><p className="text-2xl text-green-700">{money(stats.amountPaid)}</p>
            <p className="text-xs">Paid {stats.paidCount} · Partial {stats.partialCount} · Unpaid {stats.unpaidCount}</p></div>
          <div className="card p-4"><h3 className="font-semibold">Outstanding</h3><p className="text-2xl text-orange-700">{money(stats.amountOutstanding)}</p></div>
          <div className="card p-4"><h3 className="font-semibold">Needs attention</h3><p className="text-2xl text-red-700">{stats.openIssues}</p>
            <button className="text-sm text-blue-700" onClick={() => changeView('orders')}>View orders</button></div>
        </div>
        <div className="card p-4"><h3 className="mb-3 font-semibold">By clinic</h3><div className="grid gap-3 md:grid-cols-2">
          {Object.values(summary.data.byClinic).map((c) => <div key={c.clinicId} className="rounded border p-4">
            <div className="flex items-center justify-between gap-2"><strong>{c.name}</strong>
              <button className="text-sm text-blue-700 hover:underline" onClick={() => { setClinic(c.clinicId); changeView('orders') }}>View orders</button></div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-center">
              {[['Total', c.total], ['Pending', c.pending], ['In progress', c.inProgress], ['Completed', c.completed],
                ['Open issues', c.openIssues], ['Paid', money(c.amountPaid)]].map(([label, value]) => <div key={label}>
                <p className="font-semibold">{value}</p><p className="text-xs text-gray-500">{label}</p></div>)}
            </div><p className="mt-2 text-sm text-gray-500">Outstanding {money(c.amountOutstanding)}</p>
          </div>)}</div></div>
      </div>}
      {!selected && view === 'finance' && stats && <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[['Total billed', stats.billed], ['Amount paid', stats.amountPaid], ['Outstanding', stats.amountOutstanding]].map(([label, value]) =>
          <div key={label} className="card p-4"><p className="text-sm text-gray-500">{label}</p><p className="text-2xl font-semibold">{money(value)}</p></div>)}
      </div>}
      {!selected && view !== 'dashboard' && <>
        <div className="card mb-4 flex flex-wrap gap-3 p-3">
          <input className="input !w-auto flex-1" placeholder="Search order, patient or work" value={search} onChange={change(setSearch)} />
          {view === 'orders' && <select aria-label="Order status" className="input !w-auto" value={status} onChange={change(setStatus)}>
            <option value="">All statuses</option>{['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select>}
          <select aria-label="Payment status" className="input !w-auto" value={payment} onChange={change(setPayment)}>
            <option value="">All payments</option>{['UNPAID', 'PARTIALLY_PAID', 'PAID'].map((s) => <option key={s}>{s}</option>)}</select>
          <button className="btn-outline btn-sm" onClick={clear}>Clear filters</button>
        </div>
        {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading lab orders..." /> :
          !state.data?.orders.length ? <Empty text="No lab orders found." /> : <div className="space-y-3">
            <LabOrderTable orders={state.data.orders} finance={view === 'finance'} clinicName={clinicName}
              orderLink={(id) => { const next = new URLSearchParams(params); next.set('order', id); return '?' + next.toString() }} />
            <div className="flex items-center gap-3"><button className="btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="text-sm">Page {page} · {state.data.total} orders</span>
              <button className="btn-outline btn-sm" disabled={page * 100 >= state.data.total} onClick={() => setPage(page + 1)}>Next</button></div>
          </div>}
      </>}
      {selected && <button className="mb-4 text-sm text-blue-700" onClick={() => setSelected('')}>Back to lab orders</button>}
      {selected && detail.loading && <Spinner label="Loading lab order..." />}
      {selected && detail.error && <div className="card mt-3 p-3"><Retry message={detail.error} onRetry={detail.reload} /><button onClick={() => setSelected('')}>Close</button></div>}
      {selected && detail.data?.order?.order_id === selected && <ManageOrder key={selected} order={detail.data.order} clinicName={clinicName}
        onChanged={() => { detail.reload(); state.reload(); summary.reload() }} />}
    </main>
  </div>
}

function LabOrderTable({ orders, finance, clinicName, orderLink }) {
  return <div className="card overflow-hidden">
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-left text-sm">
        <thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>
          {(finance ? ['Order', 'Clinic', 'Patient', 'Status', 'Total cost', 'Paid', 'Balance', 'Payment'] : ['Order', 'Clinic', 'Patient', 'Work description', 'Status', 'Stages']).map((h) => <th key={h} className="px-4 py-3">{h}</th>)}
        </tr></thead>
        <tbody className="divide-y">{orders.map((r) => <tr key={r.order_id} className="hover:bg-gray-50">
          <td className="px-4 py-3"><Link className="text-blue-700 hover:underline" to={orderLink(r.order_id)}>{r.order_id}</Link>
            {(r.issues || []).some((i) => i.status === 'OPEN') && <span className="ml-2 text-xs text-red-700">{(r.issues || []).filter((i) => i.status === 'OPEN').length} open</span>}</td>
          <td className="px-4 py-3">{clinicName(r.clinic_id)}</td><td className="px-4 py-3">{r.patient_name}</td>
          {!finance && <td className="px-4 py-3">{r.work_description}</td>}
          <td className="px-4 py-3"><Badge>{r.status}</Badge></td>
          {finance ? <><td className="px-4 py-3">{money(r.total_cost)}</td><td className="px-4 py-3">{money(r.billing_paid)}</td>
            <td className="px-4 py-3">{money(Math.max(0, Number(r.total_cost || 0) - Number(r.billing_paid || 0)))}</td>
            <td className="px-4 py-3"><Badge>{r.billing_status || 'UNPAID'}</Badge></td></> :
            <td className="px-4 py-3">{(r.stages || []).filter((s) => s.status === 'COMPLETED').length}/{(r.stages || []).length}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="divide-y md:hidden">{orders.map((r) => <article className="space-y-1 p-4" key={r.order_id}>
      <div className="flex justify-between gap-2"><Link className="text-blue-700" to={orderLink(r.order_id)}>{r.order_id}</Link><Badge>{r.status}</Badge></div>
      <p>{r.patient_name} · {clinicName(r.clinic_id)}</p><p className="text-sm text-gray-600">{r.work_description}</p>
      {finance ? <p className="text-sm">Billed {money(r.total_cost)} · Paid {money(r.billing_paid)} · Balance {money(Math.max(0, Number(r.total_cost || 0) - Number(r.billing_paid || 0)))}</p> :
        <p className="text-sm">Stages {(r.stages || []).filter((s) => s.status === 'COMPLETED').length}/{(r.stages || []).length}</p>}
    </article>)}</div>
  </div>
}

function ManageOrder({ order, clinicName, onChanged }) {
  const [costs, setCosts] = useState({})
  const [notes, setNotes] = useState({})
  const [resolving, setResolving] = useState('')
  const [resolution, setResolution] = useState('')
  const [busy, setBusy] = useState(false)
  if (!order) return null
  const act = async (path, body) => {
    setBusy(true)
    try { await api.post('/api/lab-portal/orders/' + order.order_id + path, body); toast.success('Updated'); onChanged() }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <div className="max-w-4xl space-y-4">
    <section className="card p-5">
      <div className="flex justify-between gap-3"><h2 className="text-2xl font-bold">{order.order_id}</h2><Badge>{order.status}</Badge></div>
      <p className="text-sm text-gray-500">{order.lab_name} · {clinicName(order.clinic_id)}</p>
      <dl className="mt-4 grid grid-cols-2 gap-4">{[['Patient', order.patient_name], ['Ordering doctor', order.ordered_by_doctor_name],
        ['Work type', order.work_type], ['Shade', order.shade], ['Total amount', money(order.total_cost ?? order.total_amount)],
        ['Work description', order.work_description]].map(([label, value]) => <div key={label}><dt className="text-sm text-gray-500">{label}</dt><dd className="font-medium">{value || '—'}</dd></div>)}</dl>
    </section>
    <h3 className="font-semibold">Stages ({(order.stages || []).filter((s) => s.status !== 'COMPLETED').length} remaining)</h3>
    {(order.stages || []).map((s) => <div key={s.stageId} className="space-y-2 rounded border p-3">
      <div className="flex justify-between"><strong>{s.stageName}</strong><Badge>{s.status}</Badge></div>
      {s.description && <p className="text-sm">{s.description}</p>}
      {s.deadline && <p className="text-sm text-gray-500">Due {dateIST(s.deadline)}</p>}
      {s.status !== 'COMPLETED' && order.status !== 'CANCELLED' && <>
        <label className="block text-sm">Stage cost<input className="input" type="number" min="0" step=".01" value={costs[s.stageId] ?? s.price ?? ''} onChange={(e) => setCosts({ ...costs, [s.stageId]: e.target.value })} /></label>
        <label className="block text-sm">Completion notes<textarea className="input" value={notes[s.stageId] || ''} onChange={(e) => setNotes({ ...notes, [s.stageId]: e.target.value })} /></label>
        <button className="btn-primary btn-sm" disabled={busy} onClick={() => { if (window.confirm('Mark this stage as completed?')) act('/complete-stage', { stageId: s.stageId, stageCost: costs[s.stageId] ?? s.price, notes: notes[s.stageId] }) }}>Complete stage</button></>}
      {s.status === 'COMPLETED' && <><p>{s.price == null ? 'No cost recorded' : money(s.price)}</p>{s.notes && <p>{s.notes}</p>}{s.completedAt && <p className="text-sm text-gray-500">Completed {dateIST(s.completedAt)} · {s.completedByName}</p>}</>}
    </div>)}
    <h3 className="font-semibold">Issues &amp; feedback ({(order.issues || []).filter((i) => i.status === 'OPEN').length} open)</h3>
    {!(order.issues || []).length && <p className="text-sm text-gray-500">No issues reported by doctors.</p>}
    {(order.issues || []).map((i) => <div key={i.issueId} className="rounded border p-3"><strong>{i.issueType} · {i.status}</strong><p>{i.message}</p>
      {i.reportedAt && <p className="text-sm text-gray-500">Reported {dateIST(i.reportedAt)} · {i.reportedByName}</p>}
      {i.resolvedAt && <p className="text-sm text-gray-500">Resolved {dateIST(i.resolvedAt)} · {i.resolvedByName} · {i.resolutionNote}</p>}
      {i.status === 'OPEN' && (resolving === i.issueId ? <div className="space-y-2"><textarea className="input" placeholder="Resolution note" value={resolution} onChange={(e) => setResolution(e.target.value)} />
        <button className="btn-primary btn-sm" disabled={busy} onClick={() => { if (window.confirm('Mark this issue as resolved?')) act('/issues/' + i.issueId + '/resolve', { note: resolution }) }}>Confirm resolution</button>
        <button className="btn-outline btn-sm ml-2" onClick={() => setResolving('')}>Cancel</button></div> :
        <button className="btn-outline btn-sm" disabled={busy} onClick={() => { setResolving(i.issueId); setResolution('') }}>Resolve</button>)}</div>)}
  </div>
}
