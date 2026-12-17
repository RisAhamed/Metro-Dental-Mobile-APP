import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, Field, PageHeader, Retry } from './kit'
import { money } from '../../lib/format'

function ItemModal({ list, item, onClose, onDone }) {
  const [name, setName] = useState(item?.name || '')
  const [cost, setCost] = useState(item?.defaultCost ?? 0)
  const [color, setColor] = useState(item?.color || '#6B7280')
  const [amount, setAmount] = useState(item?.amount ?? 250)
  const [description, setDescription] = useState(item?.description || '')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const body = { name, ...(list.extra === 'cost' ? { defaultCost: cost } : {}), ...(list.extra === 'color' ? { color } : {}), ...(list.extra === 'amount' ? { amount, description } : {}) }
      if (item) await api.put(`/api/clinic/lists/${list.key}/${encodeURIComponent(item.id)}`, body)
      else await api.post(`/api/clinic/lists/${list.key}`, body)
      toast.success('Saved')
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <Modal title={`${item ? 'Edit' : 'Add to'} ${list.title.toLowerCase()}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Name"><input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        {list.extra === 'cost' && <Field label="Default cost (Rs.)"><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>}
        {list.extra === 'color' && <Field label="Colour"><input type="color" className="input !h-12 !p-1" value={color} onChange={(e) => setColor(e.target.value)} /></Field>}
        {list.extra === 'amount' && <><Field label="Incentive amount"><input className="input" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field><Field label="Description"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field></>}
        <button className="btn-primary w-full" disabled={busy || !name.trim()} onClick={save}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  )
}

export default function Lists() {
  const { isClinicAdmin, isSuperAdmin } = useAuth()
  const catalog = useApi('/api/clinic/lists')
  const [params, setParams] = useSearchParams()
  const key = params.get('list') || 'medical-conditions'
  const setKey = (value) => setParams({ list: value })
  const items = useApi(`/api/clinic/lists/${key}`, { all: 'true' })
  const [editing, setEditing] = useState(null) // 'new' | item
  const [confirm, setConfirm] = useState('')

  const list = catalog.data?.lists.find((l) => l.key === key)
  const canEdit = list && (!list.superOnly || isSuperAdmin) && (!list.adminOnly || isClinicAdmin)

  const toggle = async (it) => {
    try {
      await api.put(`/api/clinic/lists/${key}/${encodeURIComponent(it.id)}`, { isActive: !it.isActive })
      items.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const remove = async (it) => {
    try {
      await api.delete(`/api/clinic/lists/${key}/${encodeURIComponent(it.id)}`)
      setConfirm('')
      items.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  if (catalog.loading && !catalog.data) return <Spinner label="Loading lists..." />
  if (catalog.error && !catalog.data) return <Retry message={catalog.error} onRetry={catalog.reload} />

  return (
    <>
      <PageHeader title="Settings" back="/clinic" action={canEdit && <button className="btn-primary btn-sm" onClick={() => setEditing('new')}><Plus size={14} /> Add</button>} />
      <div className="card mb-5 p-4">
        <h2 className="font-semibold">Extensible lists</h2>
        <p className="mb-3 text-sm text-gray-500">Manage the lookup values used across the clinic.</p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{catalog.data.lists.map((list) => <button key={list.key} onClick={() => setKey(list.key)} className={`rounded-lg border p-3 text-left text-sm font-medium ${key === list.key ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-gray-200'}`}>{list.title}</button>)}</div>
      </div>
      {isClinicAdmin && <div className="card mb-5 p-4"><h2 className="mb-2 font-semibold">Clinic administration</h2><div className="flex flex-wrap gap-3">
        <Link className="text-blue-700" to="/clinic/operations/inventory">Inventory</Link>
        <Link className="text-blue-700" to="/clinic/operations/vendors">Vendors</Link>
        <Link className="text-blue-700" to="/clinic/operations/settings">Payroll settings</Link>
        <Link className="text-blue-700" to="/clinic/staff">Users</Link>
      </div></div>}
      <select className="input mb-4" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Which list">
        {catalog.data.lists.map((l) => <option key={l.key} value={l.key}>{l.title}</option>)}
      </select>
      {list?.adminOnly && !isClinicAdmin && <p className="mb-3 rounded bg-secondary p-3 text-xs text-ink-500">Only the clinic admin can change this list.</p>}

      {items.loading && !items.data ? <Spinner label="Loading..." /> : items.error && !items.data ? <Retry message={items.error} onRetry={items.reload} /> : items.data.items.length === 0 ? (
        <Empty text="This list is empty." />
      ) : (
        <ul className="space-y-2">
          {items.data.items.map((it) => (
            <li key={it.id} className={`card flex items-center justify-between gap-3 p-3.5 ${it.isActive ? '' : 'opacity-60'}`}>
              <div className="flex min-w-0 items-center gap-2.5">
                {it.color && <span className="h-4 w-4 shrink-0 rounded-full border border-border" style={{ background: it.color }} />}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{it.name}</p>
                  {it.defaultCost !== undefined && <p className="text-xs text-ink-500">{money(it.defaultCost)}</p>}
                  {it.amount !== undefined && <p className="text-xs text-ink-500">{money(it.amount)} {it.description}</p>}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!it.isActive && <Badge>Off</Badge>}
                {canEdit && (
                  <>
                    <button className="btn-ghost btn-sm" onClick={() => setEditing(it)}>Edit</button>
                    {key === 'patient-groups'
                      ? (confirm === it.id ? <button className="btn-danger btn-sm" onClick={() => remove(it)}>Sure?</button> : <button className="btn-ghost btn-sm" onClick={() => setConfirm(it.id)}>Delete</button>)
                      : <button className="btn-ghost btn-sm" onClick={() => toggle(it)}>{it.isActive ? 'Off' : 'On'}</button>}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <ItemModal list={list} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); items.reload() }} />}
    </>
  )
}
