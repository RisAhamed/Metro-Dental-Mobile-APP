import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Modal } from '../../components/ui'
import { UploadModal, openPatientFile } from './FilesTab'
import { PATIENT_FILE_ACCEPT, PATIENT_FILE_TYPES, PATIENT_FILE_MAX_BYTES } from '../../../shared/patient-files'
import { Field, Retry } from './kit'
import SectionPagination from './SectionPagination'

export const SPECIALTIES = ['Orthodontist', 'Periodontist', 'Endodontist', 'Prosthodontist', 'Oral Surgeon', 'Pedodontist', 'General Dentist', 'Oral Medicine', 'Implantologist']
const modes = ['CASH', 'GPAY', 'PAYTM', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER']
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export function DoctorPicker({ clinicId, value, onChange }) {
  const doctors = useApi('/api/clinic/doctors', { clinicId }, { enabled: !!clinicId })
  const toggle = (doctor) => {
    const selected = value.some((d) => d.doctorId === doctor.id)
    onChange(selected ? value.filter((d) => d.doctorId !== doctor.id)
      : [...value, { doctorId: doctor.id, doctorName: doctor.name, role: 'General Dentist' }])
  }
  return <section className="space-y-2">
    <h3 className="font-semibold">Doctors involved</h3>
    {doctors.error && <Retry message={doctors.error} onRetry={doctors.reload} />}
    {doctors.loading && <p className="text-sm">Loading doctors…</p>}
    {!doctors.loading && !doctors.error && !doctors.data?.length && <p className="text-sm text-ink-500">No doctors available in this clinic.</p>}
    <div className="flex flex-wrap gap-2">{(doctors.data || []).map((doctor) => {
      const selected = value.some((d) => d.doctorId === doctor.id)
      return <button key={doctor.id} type="button" aria-pressed={selected} onClick={() => toggle(doctor)}
        className={selected ? 'btn-primary btn-sm' : 'btn-outline btn-sm'}>{doctor.name}</button>
    })}</div>
    {value.map((doctor, i) => <div key={doctor.doctorId} className="flex flex-wrap items-center gap-2 rounded border border-border bg-secondary p-2 text-sm">
      <span className="min-w-24 flex-1">{doctor.doctorName}</span>
      <select className="input !w-auto" aria-label={`Specialty for ${doctor.doctorName}`} value={doctor.role || 'General Dentist'}
        onChange={(event) => onChange(value.map((d, j) => j === i ? { ...d, role: event.target.value } : d))}>
        {!SPECIALTIES.includes(doctor.role) && doctor.role && <option>{doctor.role}</option>}
        {SPECIALTIES.map((specialty) => <option key={specialty}>{specialty}</option>)}
      </select>
      <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button>
    </div>)}
  </section>
}

export function VisitBilling({ visitId, visit, canBill, readOnly }) {
  const [cost, setCost] = useState(visit.treatment_cost || 0)
  const [billing, setBilling] = useState({ cost: Number(visit.treatment_cost || 0), paid: Number(visit.amount_paid || 0), status: visit.payment_status, payments: visit.payments || [] })
  const [modal, setModal] = useState(false)
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState('CASH')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const base = '/api/clinic/visits/' + encodeURIComponent(visitId)
  const saveCost = async () => {
    setBusy(true)
    try {
      const { data } = await api.put(base + '/billing', { treatmentCost: cost })
      setBilling((b) => ({ ...b, cost: data.treatmentCost, paid: data.amountPaid, status: data.paymentStatus }))
      toast.success('Visit cost updated')
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  const pay = async () => {
    setBusy(true)
    try {
      const { data } = await api.post(base + '/payments', { amount, mode, notes })
      setBilling((b) => ({ ...b, paid: data.amountPaid, status: data.paymentStatus, payments: [...b.payments, data.payment] }))
      setModal(false); setAmount(''); setNotes('')
      toast.success('Payment recorded')
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  return <section className="card mt-4 space-y-3 p-4">
    <h3 className="font-semibold">Visit billing</h3>
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Treatment cost"><input className="input" type="number" min="0" step="0.01" value={cost} disabled={readOnly} onChange={(e) => setCost(e.target.value)} /></Field>
      {!readOnly && <button type="button" className="btn-outline" disabled={busy || Number(cost) === billing.cost} onClick={saveCost}>Save cost</button>}
    </div>
    <p className="text-sm">Cost {money(billing.cost)} · Paid {money(billing.paid)} · Balance {money(billing.cost - billing.paid)} · {billing.status}</p>
    {canBill && billing.cost > billing.paid && <button type="button" className="btn-primary" onClick={() => { setAmount(String(Math.round((billing.cost - billing.paid) * 100) / 100)); setModal(true) }}>Record payment</button>}
    {billing.payments.map((p, i) => <p key={p.paymentId || i} className="text-sm">{money(p.amount)} · {p.mode} · {p.date?.slice(0, 10)} {p.notes || ''}</p>)}
    {modal && <Modal title="Record visit payment" onClose={busy ? () => {} : () => setModal(false)}>
      <div className="space-y-3">
        <Field label="Amount"><input className="input" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Mode"><select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{modes.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Notes"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <button className="btn-primary w-full" disabled={busy} onClick={pay}>Save payment</button>
      </div>
    </Modal>}
  </section>
}

export function VisitAttachments({ visitId, patientId, clinicId, legacy = [], canClinical }) {
  const [page, setPage] = useState(1)
  const files = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/files', { visitId, page })
  const [chosen, setChosen] = useState(null)
  const [removed, setRemoved] = useState([])
  const [confirm, setConfirm] = useState('')
  const input = useRef(null)
  const rows = (files.data?.files || []).filter((f) => f.visit_id === visitId && !removed.includes(f.file_id))
  const linkedKeys = new Set(files.data?.linkedKeys || [])
  const old = legacy.filter((f) => !linkedKeys.has(f.fileId) && !removed.includes(f.fileId) && !removed.includes(f.fileId + ':legacy'))
  const open = openPatientFile
  const remove = async (id) => {
    try { await api.delete('/api/clinic/files/' + encodeURIComponent(id)); setRemoved((r) => [...r, id, rows.find((f) => f.file_id === id)?.r2_key]); setConfirm(''); files.reload() }
    catch (e) { toast.error(errorMessage(e)) }
  }
  const removeLegacy = async (key) => {
    try {
      await api.delete('/api/clinic/visits/' + encodeURIComponent(visitId) + '/file', { params: { key } })
      setRemoved((r) => [...r, key]); setConfirm('')
    } catch (e) { toast.error(errorMessage(e)) }
  }
  return <section className="card mt-4 space-y-3 p-4">
    <h3 className="font-semibold">Session files</h3>
    {canClinical && <><button type="button" className="btn-outline" onClick={() => input.current?.click()}>Upload file</button>
      <input ref={input} type="file" accept={PATIENT_FILE_ACCEPT} className="hidden" onChange={(e) => {
        const file = e.target.files?.[0]; e.target.value = ''
        if (file && !PATIENT_FILE_TYPES[file.type]) toast.error('Unsupported file type')
        else if (file && file.size > 0 && file.size <= PATIENT_FILE_MAX_BYTES) setChosen(file)
        else if (file) toast.error('File is too large (max 10 MB)')
      }} /></>}
    {files.error && <Retry message={files.error} onRetry={files.reload} />}
    {rows.map((f) => <div key={f.file_id} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{f.file_name}</span>
      <button className="btn-outline btn-sm" onClick={() => open('/api/clinic/files/' + encodeURIComponent(f.file_id) + '/url')}>View</button>
      <button className="btn-outline btn-sm" onClick={() => open('/api/clinic/files/' + encodeURIComponent(f.file_id) + '/url', { download: '1' })}>Download</button>
      {canClinical && <button className="btn-ghost btn-sm" onClick={() => confirm === f.file_id ? remove(f.file_id) : setConfirm(f.file_id)}>{confirm === f.file_id ? 'Confirm delete' : 'Delete'}</button>}
    </div>)}
    {!files.loading && !files.error && <SectionPagination page={page} hasMore={files.data?.hasMore} onPage={setPage} label="Session attachment pages" />}
    {old.map((f) => <div key={f.fileId} className="flex items-center gap-2 text-sm"><span>{f.fileName}</span>
      <button className="btn-outline btn-sm" onClick={() => open('/api/clinic/visits/' + encodeURIComponent(visitId) + '/file-url', { key: f.fileId })}>View</button>
      <button className="btn-outline btn-sm" onClick={() => open('/api/clinic/visits/' + encodeURIComponent(visitId) + '/file-url', { key: f.fileId, download: '1' })}>Download</button>
      {canClinical && <button className="btn-ghost btn-sm" onClick={() => confirm === f.fileId ? removeLegacy(f.fileId) : setConfirm(f.fileId)}>{confirm === f.fileId ? 'Confirm delete' : 'Delete'}</button>}</div>)}
    {!rows.length && !old.length && !files.loading && <p className="text-sm text-ink-500">No session files.</p>}
    {chosen && <UploadModal patientId={patientId} visitId={visitId} clinicId={clinicId} file={chosen}
      onClose={() => setChosen(null)} onDone={() => { setChosen(null); files.reload() }} />}
  </section>
}
