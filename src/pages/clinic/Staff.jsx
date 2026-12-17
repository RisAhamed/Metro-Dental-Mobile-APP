import { useState } from 'react'
import toast from 'react-hot-toast'
import { Plus } from 'lucide-react'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, Field, PageHeader, Retry, ROLE_LABELS } from './kit'

function Password({ title, name, password, onClose }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password)
      toast.success('Copied')
    } catch {
      toast.error('Could not copy - please write it down')
    }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm">Give this temporary password to <b>{name}</b> privately. It is shown <b>only once</b>.</p>
      <p className="my-4 select-all break-all rounded border border-border bg-secondary p-4 text-center font-mono text-lg">{password}</p>
      <p className="mb-4 text-xs text-ink-500">After the first login they should open the account page (round button at the top) and change it.</p>
      <div className="grid grid-cols-2 gap-3">
        <button className="btn-outline" onClick={copy}>Copy</button>
        <button className="btn-primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  )
}

function AddModal({ onClose, onCreated }) {
  const { isSuperAdmin } = useAuth()
  const { clinics } = useClinic()
  const { data: labData } = useApi(isSuperAdmin ? '/api/clinic/operations/labs' : null)
  const [f, setF] = useState({ name: '', email: '', phone: '', role: 'RECEPTIONIST', labId: '', clinicIds: clinics.slice(0, 1).map((c) => c.clinicId) })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const toggle = (id) => setF((s) => ({ ...s, clinicIds: s.clinicIds.includes(id) ? s.clinicIds.filter((x) => x !== id) : [...s.clinicIds, id] }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/staff', { ...f, primaryClinicId: f.clinicIds[0] })
      onCreated({ name: f.name, password: data.tempPassword })
    } catch (err) {
      toast.error(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal title="Add staff account" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name *"><input className="input" value={f.name} onChange={set('name')} required maxLength={100} /></Field>
        <Field label="Email (their login) *"><input className="input" type="email" value={f.email} onChange={set('email')} required maxLength={120} autoCapitalize="none" /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} inputMode="tel" maxLength={20} /></Field>
        <Field label="Role *">
          <select className="input" value={f.role} onChange={set('role')}>
            <option value="RECEPTIONIST">Receptionist</option>
            <option value="GENERAL_DOCTOR">Doctor</option>
            <option value="ASSISTANT_DOCTOR">Assistant doctor</option>
            {isSuperAdmin && <option value="CLINIC_ADMIN">Clinic admin</option>}
            {isSuperAdmin && <option value="LAB_TECHNICIAN">Lab technician</option>}
          </select>
        </Field>
        {f.role === 'LAB_TECHNICIAN' ? (
          <Field label="Assigned lab *">
            <select className="input" value={f.labId} onChange={set('labId')} required>
              <option value="">Select an active lab</option>
              {(labData?.labs || []).map((lab) => <option key={lab.id} value={lab.id}>{lab.name}</option>)}
            </select>
          </Field>
        ) : <div>
          <span className="label">Works at *</span>
          <div className="flex flex-wrap gap-3">
            {clinics.map((c) => (
              <label key={c.clinicId} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={f.clinicIds.includes(c.clinicId)} onChange={() => toggle(c.clinicId)} />
                {c.name}
              </label>
            ))}
          </div>
        </div>}
        <button className="btn-primary w-full" disabled={busy || (f.role === 'LAB_TECHNICIAN' ? !f.labId : f.clinicIds.length === 0)}>{busy ? 'Creating...' : 'Create account'}</button>
      </form>
    </Modal>
  )
}

export default function Staff() {
  const { clinicName } = useClinic()
  const { data, loading, error, reload } = useApi('/api/clinic/staff')
  const [adding, setAdding] = useState(false)
  const [shown, setShown] = useState(null) // { title, name, password }
  const [busy, setBusy] = useState('')

  const toggleActive = async (s) => {
    setBusy(s.id)
    try {
      await api.put(`/api/clinic/staff/${s.id}/active`, { active: !s.isActive })
      toast.success(s.isActive ? `${s.name} switched off` : `${s.name} switched on`)
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy('')
    }
  }
  const reset = async (s) => {
    setBusy(s.id)
    try {
      const res = await api.post(`/api/clinic/staff/${s.id}/reset-password`)
      setShown({ title: 'New temporary password', name: s.name, password: res.data.tempPassword })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <PageHeader title="Staff" action={<button className="btn-primary btn-sm" onClick={() => setAdding(true)}><Plus size={14} /> Add</button>} />
      {loading && !data ? <Spinner label="Loading staff..." /> : error && !data ? <Retry message={error} onRetry={reload} /> : data.staff.length === 0 ? (
        <Empty text="No staff accounts yet. Tap Add to create the first one." />
      ) : (
        <ul className="space-y-3">
          {data.staff.map((s) => (
            <li key={s.id} className={`card p-4 ${s.isActive ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.name}</p>
                  <p className="truncate text-xs text-ink-500">{s.email}</p>
                  <p className="text-xs text-ink-500">{ROLE_LABELS[s.role] || s.role} · {s.labId || s.clinicIds.map((id) => clinicName(id)).join(', ')}</p>
                </div>
                <Badge tone={s.isActive ? 'green' : 'gray'}>{s.isActive ? 'Active' : 'Off'}</Badge>
              </div>
              {s.role !== 'VENDOR' && (
                <div className="mt-3 flex gap-2">
                  <button className="btn-outline btn-sm flex-1" disabled={busy === s.id} onClick={() => toggleActive(s)}>{s.isActive ? 'Switch off' : 'Switch on'}</button>
                  <button className="btn-ghost btn-sm" disabled={busy === s.id} onClick={() => reset(s)}>Reset password</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding && <AddModal onClose={() => setAdding(false)} onCreated={({ name, password }) => { setAdding(false); setShown({ title: 'Account created', name, password }); reload() }} />}
      {shown && <Password {...shown} onClose={() => setShown(null)} />}
    </>
  )
}
