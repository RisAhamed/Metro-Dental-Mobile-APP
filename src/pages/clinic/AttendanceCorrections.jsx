import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { HR_ROLES, useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, Field, Retry, dateIST, todayIST } from './kit'

const types = { MISSED_CLOCK_IN: 'Missed clock in', MISSED_CLOCK_OUT: 'Missed clock out', WRONG_TIME: 'Wrong time', OTHER: 'Other' }
export default function AttendanceCorrections({ initialTab }) {
  const { role, isClinicAdmin, user } = useAuth()
  const { clinicId, clinicName, clinics } = useClinic()
  const canRequest = HR_ROLES.includes(role)
  const [params] = useSearchParams()
  const requestedClinic = params.get('clinic')
  const reviewClinic = clinics.some((c) => c.clinicId === requestedClinic) ? requestedClinic : clinicId
  const [tab, setTab] = useState(canRequest && params.get('mine') === '1' ? 'mine' : isClinicAdmin && params.get('review') === '1' ? 'review' : initialTab || (canRequest ? 'mine' : 'review'))
  const [request, setRequest] = useState(false)
  const [notes, setNotes] = useState({}), [busy, setBusy] = useState('')
  const [reviewStatus, setReviewStatus] = useState('PENDING')
  const state = useApi('/api/clinic/attendance-corrections', { clinicId: tab === 'review' ? reviewClinic : clinicId, mine: tab === 'mine' ? 'true' : 'false',
    status: tab === 'review' ? reviewStatus || undefined : undefined })
  const submitReview = async (id, action) => {
    setBusy(id)
    try {
      await api.put('/api/clinic/attendance-corrections/' + id, { action, notes: notes[id] || '' })
      toast.success('Review saved'); setNotes((old) => { const next = { ...old }; delete next[id]; return next }); state.reload()
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy('') }
  }
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Attendance corrections</h2>
      {canRequest && <button className="btn-primary btn-sm" onClick={() => setRequest(true)}>Request correction</button>}</div>
    {canRequest && isClinicAdmin && <div className="flex gap-2">{[['mine', 'My requests'], ['review', 'Review requests']].map(([key, label]) =>
      <button key={key} className={tab === key ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setTab(key)}>{label}</button>)}</div>}
    {tab === 'review' && isClinicAdmin && <label className="block text-sm">Review status
      <select className="input" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
        <option value="PENDING">Pending</option><option value="APPROVED">Approved</option>
        <option value="REJECTED">Rejected</option><option value="">All</option>
      </select></label>}
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading corrections..." /> :
      !state.data?.corrections.length ? <Empty text="No correction requests." /> :
      state.data.corrections.map((r) => <article key={r.correction_id} className="card space-y-2 p-4">
        <div className="flex justify-between"><strong>{r.requested_by_name} · {types[r.request_type] || r.request_type}</strong><Badge>{r.status}</Badge></div>
        <p className="text-sm">{r.date_string} · {clinicName(r.clinic_id)}</p>
        <p className="text-sm">Original {r.original_clock_in ? dateIST(r.original_clock_in) + ' ' + new Date(r.original_clock_in).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'} / {r.original_clock_out ? new Date(r.original_clock_out).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</p>
        <p className="text-sm">Requested {r.requested_clock_in ? new Date(r.requested_clock_in).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'} / {r.requested_clock_out ? new Date(r.requested_clock_out).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</p>
        <p>{r.reason}</p>{r.review_notes && <p className="text-sm">{r.review_notes}</p>}
        {tab === 'review' && isClinicAdmin && r.status === 'PENDING' && r.requested_by !== user.id &&
          (role === 'SUPER_ADMIN' || !['CLINIC_ADMIN', 'SUPER_ADMIN'].includes(r.requester_role)) &&
          <div className="space-y-2 border-t pt-3">
            <Field label="Review notes (optional)"><input className="input" maxLength={500} value={notes[r.correction_id] || ''}
              onChange={(e) => setNotes((old) => ({ ...old, [r.correction_id]: e.target.value }))} /></Field>
            <div className="flex gap-2">
              <button className="btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => submitReview(r.correction_id, 'APPROVED')}>Approve</button>
              <button className="btn-outline btn-sm" disabled={Boolean(busy)} onClick={() => submitReview(r.correction_id, 'REJECTED')}>Reject</button>
            </div>
          </div>}
      </article>)}
    {request && <Request clinicId={clinicId} onClose={() => setRequest(false)} onSaved={() => { setRequest(false); setTab('mine'); state.reload() }} />}
  </section>
}
function Request({ clinicId, onClose, onSaved }) {
  const [date, setDate] = useState(todayIST), [type, setType] = useState('WRONG_TIME')
  const [start, setStart] = useState(''), [end, setEnd] = useState(''), [reason, setReason] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      await api.post('/api/clinic/attendance-corrections', { clinicId, dateString: date, requestType: type, reason,
        requestedClockIn: start ? date + 'T' + start + ':00+05:30' : null, requestedClockOut: end ? date + 'T' + end + ':00+05:30' : null })
      toast.success('Correction requested'); onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Request attendance correction" onClose={onClose}><form className="space-y-3" onSubmit={submit}>
    <Field label="Date"><input className="input" type="date" required max={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
    <Field label="Reason type"><select className="input" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    <Field label="Requested clock in (IST)"><input className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
    <Field label="Requested clock out (IST)"><input className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
    <Field label="Reason"><textarea className="input" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    <button className="btn-primary" disabled={busy}>Submit request</button>
  </form></Modal>
}
