import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Modal, Spinner } from '../../components/ui'
import { Retry } from './kit'
import SectionPagination from './SectionPagination'

export default function PatientGroupManager({ clinics, initialClinic, onClose, onChanged }) {
  const [clinic, setClinic] = useState(initialClinic)
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState('')
  const [busy, setBusy] = useState(false)
  const groups = useApi('/api/clinic/lists/patient-groups', { clinicId: clinic, page }, { enabled: Boolean(clinic) })
  const changed = () => { setEditing(null); setName(''); setRemoving(''); groups.reload(); onChanged() }
  const save = async (event) => {
    event.preventDefault(); setBusy(true)
    try {
      if (editing) await api.put('/api/clinic/lists/patient-groups/' + encodeURIComponent(editing.id), { name })
      else await api.post('/api/clinic/lists/patient-groups', { name, clinicId: clinic })
      toast.success('Group saved'); changed()
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  const remove = async (id) => {
    setBusy(true)
    try { await api.delete('/api/clinic/lists/patient-groups/' + encodeURIComponent(id)); toast.success('Group deleted'); changed() }
    catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  return <Modal title="Manage groups" onClose={onClose}><div className="space-y-4">
    <label className="block text-sm">Clinic<select className="input" value={clinic} onChange={(e) => { setClinic(e.target.value); setPage(1); setEditing(null); setName(''); setRemoving('') }}>
      {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
    </select></label>
    <form className="space-y-2" onSubmit={save}>
      <label className="block text-sm">{editing ? 'Rename group' : 'New group'}<input className="input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="flex gap-2"><button className="btn-primary" disabled={busy || !name.trim() || !clinic}>{editing ? 'Save name' : 'Add group'}</button>
        {editing && <button type="button" className="btn-outline" onClick={() => { setEditing(null); setName('') }}>Cancel</button>}</div>
    </form>
    {groups.error ? <Retry message={groups.error} onRetry={groups.reload} /> : groups.loading ? <Spinner label="Loading groups..." /> : <div className="space-y-2">
      {(groups.data?.items || []).map((g) => <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3">
        <div><strong>{g.name}</strong><p className="text-xs text-gray-500">{g.patientCount || 0} patients</p></div>
        <div className="flex gap-2"><button className="btn-outline btn-sm" disabled={busy} onClick={() => { setEditing(g); setName(g.name); setRemoving('') }}>Rename</button>
          {removing === g.id ? <><button className="btn-danger btn-sm" disabled={busy} onClick={() => remove(g.id)}>Confirm delete</button><button className="btn-outline btn-sm" onClick={() => setRemoving('')}>Cancel</button></> :
            <button className="btn-outline btn-sm" onClick={() => setRemoving(g.id)}>Delete</button>}</div>
      </div>)}
      {!groups.data?.items?.length && <p className="text-sm text-gray-500">No groups yet.</p>}
      <SectionPagination page={page} hasMore={groups.data?.hasMore} onPage={setPage} label="Group management pages" />
    </div>}
  </div></Modal>
}
