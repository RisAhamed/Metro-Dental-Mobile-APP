import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth, HR_ROLES } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, Field, PageHeader, Retry, ROLE_LABELS, dateIST, todayIST } from './kit'

const TYPES = { FULL_DAY: 'Full day', HALF_DAY: 'Half day', EMERGENCY: 'Emergency', SICK: 'Sick', PERMISSION: 'Permission' }
const TONE = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red', CANCELLED: 'gray' }

function dates(l) {
  const a = dateIST(l.start_date)
  const b = dateIST(l.end_date)
  return a === b ? a : `${a} - ${b}`
}

function ApplyModal({ clinicId, onClose, onDone }) {
  const [f, setF] = useState({ leaveType: 'FULL_DAY', startDate: todayIST(), endDate: todayIST(), halfDaySlot: 'MORNING', reason: '' })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const half = f.leaveType === 'HALF_DAY'

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/api/clinic/leaves', { ...f, endDate: half ? f.startDate : f.endDate, clinicId })
      toast.success('Leave request sent')
      onDone()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Apply for leave" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Type">
          <select className="input" value={f.leaveType} onChange={set('leaveType')}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={half ? 'Date' : 'From'}><input type="date" className="input" value={f.startDate} onChange={(e) => setF((s) => ({ ...s, startDate: e.target.value, endDate: e.target.value > s.endDate ? e.target.value : s.endDate }))} min={todayIST()} required /></Field>
          {!half && <Field label="To"><input type="date" className="input" value={f.endDate} onChange={set('endDate')} min={f.startDate} required /></Field>}
          {half && (
            <Field label="Which half">
              <select className="input" value={f.halfDaySlot} onChange={set('halfDaySlot')}>
                <option value="MORNING">Morning</option>
                <option value="AFTERNOON">Afternoon</option>
              </select>
            </Field>
          )}
        </div>
        <Field label="Reason"><textarea className="input" rows={3} maxLength={500} value={f.reason} onChange={set('reason')} /></Field>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending...' : 'Send request'}</button>
      </form>
    </Modal>
  )
}

function ReviewModal({ leave, action, onClose, onDone }) {
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      await api.put(`/api/clinic/leaves/${leave.leave_id}/review`, { action, reviewNotes: notes })
      toast.success(action === 'APPROVED' ? 'Leave approved' : 'Leave rejected')
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={action === 'APPROVED' ? 'Approve leave' : 'Reject leave'} onClose={onClose}>
      <p className="text-sm"><b>{leave.user_name}</b> · {TYPES[leave.leave_type]} · {dates(leave)}</p>
      <div className="mt-4">
        <Field label="Note (optional)"><textarea className="input" rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <button className={`mt-4 w-full ${action === 'APPROVED' ? 'btn-primary' : 'btn-danger'}`} disabled={busy} onClick={go}>
        {busy ? '...' : action === 'APPROVED' ? 'Approve' : 'Reject'}
      </button>
    </Modal>
  )
}

export default function Leaves() {
  const { role, isClinicAdmin } = useAuth()
  const { clinicId, clinics } = useClinic()
  const canApply = HR_ROLES.includes(role)
  const [params, setParams] = useSearchParams()
  const requestedClinic = params.get('clinic')
  const reviewClinic = clinics.some((c) => c.clinicId === requestedClinic) ? requestedClinic : clinicId
  const tab = isClinicAdmin && (params.get('view') === 'review' || !canApply) ? 'review' : 'mine'
  const setTab = (key) => setParams(key === 'review' ? { view: 'review' } : {})
  const [apply, setApply] = useState(false)
  const [review, setReview] = useState(null) // { leave, action }
  const [busy, setBusy] = useState('')

  const mine = useApi('/api/clinic/leaves', { mine: 'true' }, { enabled: canApply })
  const toReview = useApi('/api/clinic/leaves', { status: 'PENDING', clinicId: reviewClinic }, { enabled: isClinicAdmin && tab === 'review' })
  const list = tab === 'mine' ? mine : toReview
  const reloadAll = () => {
    mine.reload()
    toReview.reload()
  }

  const cancel = async (id) => {
    setBusy(id)
    try {
      await api.put(`/api/clinic/leaves/${id}/cancel`)
      reloadAll()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy('')
    }
  }

  const rows = tab === 'review' ? (list.data?.leaves || []) : list.data?.leaves || []

  return (
    <>
      <PageHeader title="Leave" action={canApply && <button className="btn-primary btn-sm" onClick={() => setApply(true)}>Apply</button>} />

      {canApply && isClinicAdmin && (
        <div className="mb-4 grid grid-cols-2 gap-2">
          {[['mine', 'My leave'], ['review', 'To review']].map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`btn-sm ${tab === k ? 'btn-primary' : 'btn-outline'}`}>{label}</button>
          ))}
        </div>
      )}

      {list.loading && !list.data ? <Spinner label="Loading..." /> : list.error && !list.data ? <Retry message={list.error} onRetry={list.reload} /> : rows.length === 0 ? (
        <Empty text={tab === 'review' ? 'Nothing waiting for review.' : 'You have not applied for any leave yet.'} />
      ) : (
        <ul className="space-y-3">
          {rows.map((l) => (
            <li key={l.leave_id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {tab === 'review' && <p className="truncate text-sm font-semibold">{l.user_name} <span className="font-normal text-ink-500">· {ROLE_LABELS[l.user_role] || l.user_role}</span></p>}
                  <p className="text-sm font-semibold">{TYPES[l.leave_type]} · {l.total_days} day{Number(l.total_days) === 1 ? '' : 's'}</p>
                  <p className="text-xs text-ink-500">{dates(l)}{l.half_day_slot ? ` · ${l.half_day_slot.toLowerCase()}` : ''}</p>
                </div>
                <Badge tone={TONE[l.status]}>{l.status[0] + l.status.slice(1).toLowerCase()}</Badge>
              </div>
              {l.reason && <p className="mt-2 text-sm text-ink-700">{l.reason}</p>}
              {l.review_notes && <p className="mt-2 text-xs text-ink-500">{l.reviewed_by_name}: {l.review_notes}</p>}
              {l.status === 'PENDING' && tab === 'review' && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button className="btn-primary btn-sm" onClick={() => setReview({ leave: l, action: 'APPROVED' })}>Approve</button>
                  <button className="btn-outline btn-sm" onClick={() => setReview({ leave: l, action: 'REJECTED' })}>Reject</button>
                </div>
              )}
              {l.status === 'PENDING' && tab === 'mine' && (
                <button className="btn-ghost btn-sm mt-3" disabled={busy === l.leave_id} onClick={() => cancel(l.leave_id)}>Cancel request</button>
              )}
            </li>
          ))}
        </ul>
      )}

      {apply && <ApplyModal clinicId={clinicId} onClose={() => setApply(false)} onDone={() => { setApply(false); reloadAll() }} />}
      {review && <ReviewModal {...review} onClose={() => setReview(null)} onDone={() => { setReview(null); reloadAll() }} />}
    </>
  )
}
