import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { useApi } from '../../lib/useApi'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, Retry, dateIST } from './kit'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
export default function LabPortal() {
  const { role, homePath, logout } = useAuth()
  const state = useApi('/api/lab-portal/orders', {}, { enabled: role === 'LAB_TECHNICIAN' })
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('')
  if (role !== 'LAB_TECHNICIAN') return <Navigate to={homePath} replace />
  const rows = (state.data?.orders || []).filter((r) => !filter || r.status === filter)
  return <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8">
    <header className="flex justify-between"><h1 className="text-2xl font-bold">Lab workspace</h1><button className="btn-outline btn-sm" onClick={logout}>Log out</button></header>
    <select className="input max-w-48" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All orders</option>{['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading lab orders..." /> : !rows.length ? <Empty text="No lab orders found." /> :
      rows.map((r) => <article className="card p-4" key={r.order_id}><div className="flex justify-between"><strong>{r.order_id} · {r.patient_name}</strong><Badge>{r.status}</Badge></div>
        <p className="text-sm">{r.work_description} · {dateIST(r.order_date)}</p>
        <p className="text-sm text-gray-500">Cost {money(r.total_cost)} · Paid {money(r.billing_paid)}</p>
        <button className="btn-outline btn-sm mt-2" onClick={() => setSelected(r.order_id)}>Manage stages and issues</button></article>)}
    {selected && <ManageOrder order={state.data?.orders.find((r) => r.order_id === selected)} onClose={() => setSelected('')} onChanged={state.reload} />}
  </main>
}

function ManageOrder({ order, onClose, onChanged }) {
  const [costs, setCosts] = useState({})
  const [busy, setBusy] = useState(false)
  if (!order) return null
  const act = async (path, body) => {
    setBusy(true)
    try { await api.post('/api/lab-portal/orders/' + order.order_id + path, body); toast.success('Updated'); onChanged() }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <Modal title={'Lab order ' + order.order_id} onClose={onClose}><div className="space-y-4">
    <p>{order.patient_name} · {order.work_description}</p>
    <h3 className="font-semibold">Stages</h3>
    {(order.stages || []).map((s) => <div key={s.stageId} className="space-y-2 rounded border p-3">
      <div className="flex justify-between"><strong>{s.stageName}</strong><Badge>{s.status}</Badge></div>
      {s.status !== 'COMPLETED' && order.status !== 'CANCELLED' && <><input className="input" type="number" min="0" step=".01" placeholder="Stage cost" value={costs[s.stageId] ?? ''} onChange={(e) => setCosts({ ...costs, [s.stageId]: e.target.value })} />
        <button className="btn-primary btn-sm" disabled={busy} onClick={() => act('/complete-stage', { stageId: s.stageId, stageCost: costs[s.stageId] })}>Complete stage</button></>}
      {s.status === 'COMPLETED' && <p>{money(s.price)}</p>}
    </div>)}
    <h3 className="font-semibold">Issues</h3>
    {(order.issues || []).map((i) => <div key={i.issueId} className="rounded border p-3"><strong>{i.issueType} · {i.status}</strong><p>{i.message}</p>
      {i.status === 'OPEN' && <button className="btn-outline btn-sm" disabled={busy} onClick={() => { const note = window.prompt('Resolution note'); if (note !== null) act('/issues/' + i.issueId + '/resolve', { note }) }}>Resolve</button>}</div>)}
  </div></Modal>
}
