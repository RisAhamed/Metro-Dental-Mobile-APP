import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, Field, PageHeader, Retry } from './kit'
import { money } from '../../lib/format'
import { useClinic } from './ClinicContext'
import ClinicDefaults from './ClinicDefaults'
import SectionPagination from './SectionPagination'

const descriptions = {
  'sunday-tasks': 'Tasks and incentive amounts for Sunday work.',
  'surgery-types': 'Surgery types used in clinical records.',
  'referral-sources': 'Sources used when registering patients and appointments.',
  'medical-conditions': 'Conditions available in patient medical history.',
  'appointment-categories': 'Labels and colours used on appointments.',
  'patient-groups': 'Groups used to organize patient profiles.',
  procedures: 'Procedures and default costs for treatment plans.',
  'inventory-categories': 'Inventory categories and default units.',
}

function ItemModal({ list, item, clinicId, onClose, onDone }) {
  const [name, setName] = useState(item?.name || '')
  const [unit, setUnit] = useState(item?.unit || '')
  const [cost, setCost] = useState(item?.defaultCost ?? 0)
  const [color, setColor] = useState(item?.color || '#6B7280')
  const [amount, setAmount] = useState(item?.amount ?? 250)
  const [description, setDescription] = useState(item?.description || '')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const body = { name, ...(list.scoped ? { clinicId } : {}), ...(list.extra === 'unit' ? { unit } : {}), ...(list.extra === 'cost' ? { defaultCost: cost } : {}), ...(list.extra === 'color' ? { color } : {}), ...(list.extra === 'amount' ? { amount, description } : {}) }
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
        {list.extra === 'unit' && <Field label="Default unit"><input className="input" value={unit} maxLength={60} onChange={(e) => setUnit(e.target.value)} /></Field>}
        {list.extra === 'cost' && <Field label="Default cost (Rs.)"><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>}
        {list.extra === 'color' && <Field label="Colour"><input type="color" className="input !h-12 !p-1" value={color} onChange={(e) => setColor(e.target.value)} /></Field>}
        {list.extra === 'amount' && <><Field label="Incentive amount"><input className="input" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field><Field label="Description"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field></>}
        <button className="btn-primary w-full" disabled={busy || !name.trim() || (list.extra === 'unit' && !unit.trim())} onClick={save}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  )
}

export default function Lists() {
  const [params] = useSearchParams()
  return params.has('list') ? <ListEditor /> : <SettingsHome />
}

function SettingsHome() {
  const { isSuperAdmin, isClinicAdmin } = useAuth()
  const { clinics, clinicId } = useClinic()
  const catalog = useApi('/api/clinic/lists')
  return <>
    <PageHeader title="Settings" back="/clinic" />
    <section className="card mb-5 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Extensible lists</h2>
      <p className="mt-1 text-sm text-gray-500">Manage the lookup values used across the clinic.</p>
      {catalog.error ? <Retry message={catalog.error} onRetry={catalog.reload} /> : !catalog.data ? <Spinner label="Loading lists..." /> :
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {catalog.data.lists.map((list) => <Link key={list.key} to={'/clinic/lists?' + new URLSearchParams({ list: list.key })}
            className="rounded-lg border border-gray-200 p-4 hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-blue-600">
            <span className="font-medium">{list.title}</span>
            {descriptions[list.key] && <span className="mt-1 block text-xs text-gray-500">{descriptions[list.key]}</span>}
          </Link>)}
        </div>}
    </section>
    {isClinicAdmin && <>
      <section className="card mb-5 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Inventory &amp; vendors</h2>
        <p className="mt-1 text-sm text-gray-500">Manage inventory items, vendors and purchase orders.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link className="btn-primary" to="/clinic/operations/inventory">Inventory</Link>
          <Link className="btn-outline" to="/clinic/operations/vendors">Vendors</Link>
          <Link className="btn-outline" to="/clinic/operations/purchase-orders">Purchase orders</Link>
        </div>
      </section>
      <section className="card mb-5 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Payroll &amp; compensation</h2>
        <p className="mt-1 text-sm text-gray-500">Configure pay, working hours, targets and bonuses.</p>
        <Link className="btn-outline mt-3 inline-flex" to="/clinic/operations/settings">Payroll settings</Link>
      </section>
      <Link className="btn-outline mb-5 inline-flex" to="/clinic/staff">Manage users</Link>
    </>}
    {isSuperAdmin && <ClinicDefaults clinics={clinics} clinicId={clinicId} onDone={catalog.reload} />}
  </>
}

function ListEditor() {
  const { isClinicAdmin, isSuperAdmin } = useAuth()
  const { clinicId, clinics } = useClinic()
  const [listClinic, setListClinic] = useState(clinicId)
  const [page, setPage] = useState(1)
  const catalog = useApi('/api/clinic/lists')
  const [params, setParams] = useSearchParams()
  const key = params.get('list') || 'medical-conditions'
  const setKey = (value) => { setProcedureSearch(''); setPage(1); setParams({ list: value }) }
  const list = catalog.data?.lists.find((l) => l.key === key)
  const [procedureSearch, setProcedureSearch] = useState('')
  const procedureQuery = useDebounced(procedureSearch.trim(), 300)
  const items = useApi(`/api/clinic/lists/${key}`, { all: 'true', page, ...(list?.scoped ? { clinicId: listClinic } : {}), ...(key === 'procedures' && procedureQuery ? { search: procedureQuery } : {}) }, { enabled: Boolean(list) })
  const [editing, setEditing] = useState(null) // 'new' | item
  const [confirm, setConfirm] = useState('')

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
      <PageHeader title={list?.title || 'Settings list'} back="/clinic/lists" action={canEdit && <button className="btn-primary btn-sm" onClick={() => setEditing('new')}><Plus size={14} /> Add</button>} />
      <select className="input mb-4" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Which list">
        {catalog.data.lists.map((l) => <option key={l.key} value={l.key}>{l.title}</option>)}
      </select>
      {list?.scoped && <label className="mb-4 block max-w-sm text-sm">Clinic
        <select className="input" value={listClinic} onChange={(e) => { setListClinic(e.target.value); setPage(1) }}>
          {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
        </select>
      </label>}
      {list?.adminOnly && !canEdit && <p className="mb-3 rounded bg-secondary p-3 text-xs text-ink-500">{list.superOnly ? 'Only the super admin can change this list.' : 'Only the clinic admin can change this list.'}</p>}
      {key === 'procedures' && <input className="input mb-3 max-w-sm" aria-label="Filter procedures" placeholder="Filter procedures..." maxLength={120} value={procedureSearch} onChange={(event) => { setProcedureSearch(event.target.value); setPage(1) }} />}

      {items.error && !items.data ? <Retry message={items.error} onRetry={items.reload} /> : !items.data ? <Spinner label="Loading..." /> : items.data.items.length === 0 ? (
          <Empty text={key === 'procedures' && procedureQuery ? 'No procedures found.' : 'This list is empty.'} />
      ) : (
        <ul className="space-y-2">
          {items.data.items.map((it) => (
            <li key={it.id} className={`card flex items-center justify-between gap-3 p-3.5 ${it.isActive ? '' : 'opacity-60'}`}>
              <div className="flex min-w-0 items-center gap-2.5">
                {it.color && <span className="h-4 w-4 shrink-0 rounded-full border border-border" style={{ background: it.color }} />}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{it.name}</p>
                  {it.unit && <p className="text-xs text-ink-500">Unit: {it.unit}</p>}
                  {it.defaultCost !== undefined && <p className="text-xs text-ink-500">{money(it.defaultCost)}</p>}
                  {it.amount !== undefined && <p className="text-xs text-ink-500">{money(it.amount)} {it.description}</p>}
                  {it.patientCount !== undefined && <p className="text-xs text-ink-500">{it.patientCount} patients</p>}
                  {list?.scoped && !it.clinicId && <p className="text-xs text-ink-500">Shared across clinics</p>}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!it.isActive && <Badge>Off</Badge>}
                {canEdit && (!list?.scoped || it.clinicId || isSuperAdmin) && (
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
      {!items.loading && !items.error && <SectionPagination page={page} hasMore={items.data?.hasMore} onPage={setPage} label="Settings list pages" />}
      {editing && <ItemModal list={list} clinicId={listClinic} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); items.reload() }} />}
    </>
  )
}
