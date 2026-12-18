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

function AddModal({ onClose, onCreated, staff, onSaved }) {
  const { isSuperAdmin, user } = useAuth()
  const { clinics } = useClinic()
  const { data: labData } = useApi(isSuperAdmin ? '/api/clinic/operations/labs' : null)
  const { data: vendorData } = useApi(isSuperAdmin ? '/api/clinic/operations/vendors' : null)
  const [f, setF] = useState(() => staff
    ? { name: staff.name, email: staff.email, phone: staff.phone || '', role: staff.role, labId: staff.labId || '', clinicIds: staff.clinicIds || [], primaryClinicId: staff.primaryClinicId || '' }
    : { name: '', email: '', phone: '', role: 'RECEPTIONIST', labId: '', clinicIds: clinics.slice(0, 1).map((c) => c.clinicId), primaryClinicId: clinics[0]?.clinicId || '' })
  const [vendorId, setVendorId] = useState(staff?.vendorId || '')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const toggle = (id) => setF((s) => {
    const clinicIds = s.clinicIds.includes(id) ? s.clinicIds.filter((x) => x !== id) : [...s.clinicIds, id]
    return { ...s, clinicIds, primaryClinicId: clinicIds.includes(s.primaryClinicId) ? s.primaryClinicId : clinicIds[0] || '' }
  })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (staff) {
        await api.put('/api/clinic/staff/' + encodeURIComponent(staff.id), { ...f, vendorId: f.role === 'VENDOR' ? vendorId : null })
        toast.success('Staff account updated')
        onSaved()
        return
      }
      const { data } = await api.post('/api/clinic/staff', { ...f, vendorId: f.role === 'VENDOR' ? vendorId || null : null })
      onCreated({ name: f.name, password: data.tempPassword })
    } catch (err) {
      toast.error(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={staff ? 'Edit staff account' : 'Add staff account'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name *"><input className="input" value={f.name} onChange={set('name')} required maxLength={100} /></Field>
        <Field label="Email (their login) *"><input className="input" type="email" value={f.email} onChange={set('email')} readOnly={!!staff} required maxLength={120} autoCapitalize="none" /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} inputMode="tel" maxLength={20} /></Field>
        <Field label="Role *">
          <select className="input" value={f.role} disabled={staff?.id === user?.id} onChange={set('role')}>
            <option value="RECEPTIONIST">Receptionist</option>
            <option value="GENERAL_DOCTOR">Doctor</option>
            <option value="ASSISTANT_DOCTOR">Assistant doctor</option>
            {isSuperAdmin && <option value="SUPER_ADMIN">Super admin</option>}
            {isSuperAdmin && <option value="CLINIC_ADMIN">Clinic admin</option>}
            {isSuperAdmin && <option value="LAB_TECHNICIAN">Lab technician</option>}
            {isSuperAdmin && <option value="VENDOR">Vendor</option>}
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
          {f.clinicIds.length > 0 && <Field label="Primary clinic"><select className="input" value={f.primaryClinicId} onChange={set('primaryClinicId')}>
            {clinics.filter((c) => f.clinicIds.includes(c.clinicId)).map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
          </select></Field>}
        </div>}
        {f.role === 'VENDOR' && <Field label="Inventory vendor">
          <select className="input" required={!!staff} value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
            <option value="">{staff ? 'Select an active vendor' : 'Create vendor with this name'}</option>
            {(vendorData?.vendors || []).filter((v) => v.is_active).map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.name}</option>)}
          </select>
        </Field>}
        <button className="btn-primary w-full" disabled={busy || (f.role === 'LAB_TECHNICIAN' ? !f.labId : f.clinicIds.length === 0)}>{busy ? 'Saving...' : staff ? 'Save changes' : 'Create account'}</button>
      </form>
    </Modal>
  )
}

export default function Staff() {
  const { clinicName } = useClinic()
  const { isSuperAdmin, user } = useAuth()
  const { data, loading, error, reload } = useApi('/api/clinic/staff')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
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
              {(s.role !== 'VENDOR' || isSuperAdmin) && (
                <div className="mt-3 flex gap-2">
                  {isSuperAdmin && ['SUPER_ADMIN', 'CLINIC_ADMIN', 'GENERAL_DOCTOR', 'ASSISTANT_DOCTOR', 'RECEPTIONIST', 'LAB_TECHNICIAN', 'VENDOR'].includes(s.role) &&
                    <button className="btn-outline btn-sm" onClick={() => setEditing(s)}>Edit</button>}
                  {s.id !== user?.id && <><button className="btn-outline btn-sm flex-1" disabled={busy === s.id} onClick={() => toggleActive(s)}>{s.isActive ? 'Switch off' : 'Switch on'}</button>
                  <button className="btn-ghost btn-sm" disabled={busy === s.id} onClick={() => reset(s)}>Reset password</button></>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding && <AddModal onClose={() => setAdding(false)} onCreated={({ name, password }) => { setAdding(false); setShown({ title: 'Account created', name, password }); reload() }} />}
      {editing && <AddModal staff={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {shown && <Password {...shown} onClose={() => setShown(null)} />}
    </>
  )
}
