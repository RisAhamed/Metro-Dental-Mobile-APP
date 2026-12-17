import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { Empty, Retry, dateIST } from './kit'

export default function RxTab({ patientId }) {
  const { canClinical, isSuperAdmin } = useAuth()
  const { data, loading, error, reload } = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/prescriptions')
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const remove = async () => {
    if (!window.confirm('Delete this prescription?')) return
    setBusy(true)
    try { await api.delete('/api/clinic/prescriptions/' + selected.prescription_id); setSelected(null); reload(); toast.success('Prescription deleted') }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  if (loading && !data) return <Spinner label="Loading prescriptions..." />
  if (error && !data) return <Retry message={error} onRetry={reload} />
  return <>
    <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Prescriptions</h2>{canClinical && <Link to={'/clinic/patients/' + patientId + '/prescriptions/new'} className="btn-primary btn-sm">New prescription</Link>}</div>
    {!data?.prescriptions.length ? <Empty text="No prescriptions yet." /> : <ul className="space-y-2">{data.prescriptions.map((r) =>
      <li key={r.prescription_id}><button className="card block w-full p-4 text-left" onClick={() => setSelected(r)}>
        <p className="text-sm font-semibold">{r.prescription_id} · {dateIST(r.date)}</p>
        <p className="text-xs text-ink-500">{r.doctor_name || 'Doctor not set'}</p>
        <p className="mt-1 text-sm">{(r.medicines || []).map((m) => m.drugName).join(', ')}</p>
      </button></li>)}</ul>}
    {selected && <Modal title={'Prescription ' + selected.prescription_id} onClose={() => setSelected(null)}>
      <p className="text-sm">{dateIST(selected.date)} · {selected.doctor_name || 'Doctor not set'}</p>
      <div className="my-3 space-y-2">{(selected.medicines || []).map((m, i) => <div className="rounded border p-3 text-sm" key={i}>
        <strong>{m.drugName}</strong><p>{[m.strength, m.strengthUnit].filter(Boolean).join(' ')} · {[m.duration, m.durationUnit].filter(Boolean).join(' ')}</p>
        <p>Morning / noon / night · {[m.morning || '0', m.noon || '0', m.night || '0'].join(' / ')}</p>
        <p>{[m.beforeAfterFood, m.instruction].filter(Boolean).join(' · ')}</p>
      </div>)}</div>
      {selected.notes && <p className="whitespace-pre-wrap text-sm">{selected.notes}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {canClinical && <Link className="btn-primary btn-sm" to={'/clinic/patients/' + patientId + '/prescriptions/' + selected.prescription_id}>Edit</Link>}
        {isSuperAdmin && <button className="btn-outline btn-sm" disabled={busy} onClick={remove}>Delete</button>}
      </div>
    </Modal>}
  </>
}
