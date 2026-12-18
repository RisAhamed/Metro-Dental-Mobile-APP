import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { Empty, Retry, dateIST } from './kit'
import { PrescriptionActions, PrescriptionDocument } from './PrescriptionDocument'
import ClinicPrint from './ClinicPrint'
import { useClinic } from './ClinicContext'
import SectionPagination from './SectionPagination'

export default function RxTab({ patientId, patient, onEdit }) {
  const { canClinical, isSuperAdmin, user } = useAuth()
  const { clinicName } = useClinic()
  const [page, setPage] = useState(1)
  const [params, setParams] = useSearchParams()
  const prescriptionId = params.get('prescription')
  const detail = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/prescriptions/' + encodeURIComponent(prescriptionId || ''), {}, { enabled: Boolean(prescriptionId) })
  const { data, loading, error, reload } = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/prescriptions', { page })
  const [selected, setSelected] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [busy, setBusy] = useState(false)
  const fetched = detail.data?.prescriptions?.[0]
  const openDetail = prescriptionId ? (fetched?.prescription_id === prescriptionId ? fetched : null) : selected
  const closeDetail = () => {
    setSelected(null)
    if (prescriptionId) {
      const next = new URLSearchParams(params)
      next.delete('prescription')
      setParams(next, { replace: true })
    }
  }
  const remove = async () => {
    setBusy(true)
    try { await api.delete('/api/clinic/prescriptions/' + deleteTarget.prescription_id); closeDetail(); setDeleteTarget(null); reload(); toast.success('Prescription deleted') }
    catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  if (loading && !data) return <Spinner label="Loading prescriptions..." />
  if (error && !data) return <Retry message={error} onRetry={reload} />
  return <>
    <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Prescriptions</h2>{canClinical && (onEdit ?
      <button className="btn-primary btn-sm" onClick={() => onEdit('new')}>New prescription</button> :
      <Link to={'/clinic/patients/' + patientId + '/prescriptions/new'} className="btn-primary btn-sm">New prescription</Link>)}</div>
    {!data?.prescriptions.length ? <Empty text="No prescriptions yet." /> : <ul className="space-y-2">{data.prescriptions.map((r) =>
      <li key={r.prescription_id} className="card flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <button className="text-left hover:underline" onClick={() => setSelected(r)}>
            <span className="block text-xs text-ink-500">{r.prescription_id} · {dateIST(r.date)}</span>
            <span className="block text-sm font-semibold">{r.doctor_name || 'Doctor not set'}</span>
          </button>
          <ul className="mt-2 space-y-1 text-sm">{(r.medicines || []).slice(0, 4).map((m, i) => <li key={i}>
            <strong>{m.drugName}</strong> <span className="text-ink-500">{[[m.strength, m.strengthUnit].filter(Boolean).join(' '),
              [m.duration, m.durationUnit].filter(Boolean).join(' '), m.legacyFrequency || [m.morning, m.noon, m.night].map((v) => v || '0').join('-'), m.beforeAfterFood].filter(Boolean).join(', ')}</span>
          </li>)}</ul>
          {r.notes && <p className="mt-1 text-xs italic text-ink-500">{r.notes}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <ClinicPrint label="Print"><PrescriptionDocument prescription={r} patient={patient} clinicName={clinicName(r.clinic_id)} /></ClinicPrint>
          {canClinical && (isSuperAdmin || user?.clinicIds.includes(r.clinic_id)) && (onEdit ?
            <button className="btn-outline btn-sm" onClick={() => onEdit(r.prescription_id)}>Edit</button> :
            <Link className="btn-outline btn-sm" to={'/clinic/patients/' + patientId + '/prescriptions/' + r.prescription_id}>Edit</Link>)}
          {isSuperAdmin && <button className="btn-outline btn-sm" onClick={() => setDeleteTarget(r)}>Delete</button>}
        </div>
      </li>)}</ul>}
    <SectionPagination page={page} hasMore={data?.hasMore} onPage={setPage} label="Prescription pages" />
    {prescriptionId && detail.error && <><Retry message={detail.error} onRetry={detail.reload} /><button className="btn-outline btn-sm" onClick={closeDetail}>Close</button></>}
    {prescriptionId && !detail.loading && !detail.error && detail.data && !openDetail && <p role="alert">Prescription not found. <button className="underline" onClick={closeDetail}>Close</button></p>}
    {openDetail && <Modal title={'Prescription ' + openDetail.prescription_id} onClose={closeDetail}>
      <p className="font-semibold">{patient?.name} · {patientId}</p>
      <p className="text-sm">{dateIST(openDetail.date)} · {openDetail.doctor_name || 'Doctor not set'}</p>
      <div className="my-3 overflow-x-auto"><table className="w-full border-collapse text-left text-sm">
        <thead><tr className="bg-secondary">{['Medicine', 'Strength', 'Duration', 'Morning / noon / night', 'Food'].map((label) => <th key={label} className="border p-2">{label}</th>)}</tr></thead>
        <tbody>{(openDetail.medicines || []).map((m, i) => <tr key={i}>
          {[m.drugName, [m.strength, m.strengthUnit].filter(Boolean).join(' '), [m.duration, m.durationUnit].filter(Boolean).join(' '),
            [m.morning, m.noon, m.night].some((v) => v != null && v !== '') ? [m.morning, m.noon, m.night].map((v) => v === '' || v == null ? '—' : v).join(' / ') : m.legacyFrequency,
            m.beforeAfterFood].map((value, j) => <td className="border p-2" key={j}>{value || '—'}</td>)}
        </tr>)}</tbody>
      </table></div>
      {(openDetail.medicines || []).filter((m) => m.instruction).map((m, i) => <p key={i} className="text-sm">{m.drugName} · {m.instruction}</p>)}
      {openDetail.notes && <p className="whitespace-pre-wrap text-sm">{openDetail.notes}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {canClinical && (isSuperAdmin || user?.clinicIds.includes(openDetail.clinic_id)) && (onEdit ?
          <button className="btn-primary btn-sm" onClick={() => onEdit(openDetail.prescription_id)}>Edit</button> :
          <Link className="btn-primary btn-sm" to={'/clinic/patients/' + patientId + '/prescriptions/' + openDetail.prescription_id}>Edit</Link>)}
        {isSuperAdmin && <button className="btn-outline btn-sm" onClick={() => { setDeleteTarget(openDetail); closeDetail() }}>Delete</button>}
        <PrescriptionActions prescription={openDetail} patient={patient} clinicName={clinicName(openDetail.clinic_id)} />
      </div>
    </Modal>}
    {deleteTarget && <Modal title="Delete prescription?" onClose={() => { if (!busy) setDeleteTarget(null) }}>
      <p className="text-sm">Delete {deleteTarget.prescription_id}? This cannot be undone.</p>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-outline btn-sm" disabled={busy} onClick={() => setDeleteTarget(null)}>Cancel</button>
        <button className="btn-primary btn-sm" disabled={busy} onClick={remove}>{busy ? 'Deleting...' : 'Delete'}</button></div>
    </Modal>}
  </>
}
