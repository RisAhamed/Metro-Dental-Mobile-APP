import { Link } from 'react-router-dom'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { APPT_LABELS, APPT_TONE, Badge, Empty, Retry, dateIST, timeIST } from './kit'

export const PATIENT_GROUPS = [
  { label: '', items: [['overview', 'Profile'], ['appointments', 'Appointments']] },
  { label: 'EMR', items: [['vitals', 'Vital Signs'], ['notes', 'Clinical Notes'], ['visits', 'Visits (Sessions)'], ['treatment-plans', 'Treatment Plans'], ['procedures', 'Completed Procedures'], ['files', 'Files'], ['rx', 'Prescriptions'], ['timeline', 'Timeline']] },
  { label: 'Billing', items: [['invoices', 'Invoices'], ['payments', 'Payments'], ['ledger', 'Ledger']] },
]

export function PatientNavigation({ active, onSelect }) {
  return <aside className="mb-4 lg:mb-0 lg:w-56 lg:shrink-0">
    <nav aria-label="Patient sections" className="rounded-lg border border-gray-200 bg-white p-2 lg:sticky lg:top-20">
      {PATIENT_GROUPS.map((group) => <div key={group.label} className="mb-2">
        {group.label && <p className="px-3 py-2 text-xs font-semibold uppercase text-gray-500">{group.label}</p>}
        <div className="flex gap-1 overflow-x-auto lg:block">
          {group.items.map(([key, label]) => <button key={key} type="button" aria-current={active === key ? 'page' : undefined} onClick={() => onSelect(key)} className={`shrink-0 rounded-md px-3 py-2 text-left text-sm lg:w-full ${active === key ? 'bg-blue-50 font-medium text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>)}
        </div>
      </div>)}
    </nav>
  </aside>
}

export function PatientRecords({ patientId, section, clinicName }) {
  const timeline = section === 'timeline'
  const path = `/api/clinic/patients/${encodeURIComponent(patientId)}/${timeline ? 'timeline' : 'sections/' + section}`
  const { data, loading, error, reload } = useApi(path)
  if (loading) return <Spinner label="Loading patient records..." />
  if (error) return <Retry message={error} onRetry={reload} />
  const rows = data?.records || []
  return <>
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{PATIENT_GROUPS.flatMap((g) => g.items).find(([key]) => key === section)?.[1]}</h2>
      {section === 'appointments' && <Link className="btn-primary btn-sm" to={`/clinic/appointments/new?patient=${encodeURIComponent(patientId)}`}>Add appointment</Link>}</div>
    {!rows.length ? <Empty text="No records in this section." /> :
      <div className="space-y-3">{rows.map((row, index) => <article key={row.id || row.appointment_id || row.visit_id || row.plan_id || row.invoice_id || row.payment_id || index} className="card space-y-2 p-4">
        {section === 'appointments' && <>
          <div className="flex justify-between gap-2"><strong>{dateIST(row.appointment_date)} · {timeIST(row.appointment_date)}</strong><Badge tone={APPT_TONE[row.status]}>{APPT_LABELS[row.status] || row.status}</Badge></div>
          <p>Dr. {row.doctor_name || 'Unassigned'} · {row.duration_minutes || '—'} min</p>
          <p className="text-sm text-ink-500">{row.category_name || ''} {row.is_walk_in ? ' · Walk-in' : ''} {row.token_number ? ' · Token ' + row.token_number : ''}</p>
          {row.planned_procedures && <p className="text-sm">{row.planned_procedures}</p>}
          <Link className="text-sm text-blue-700" to="/clinic/appointments">Open calendar</Link>
        </>}
        {section === 'vitals' && <>
          <strong>{dateIST(row.visit_date)}</strong>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(row.vital_signs || {}).filter(([, v]) => v != null && v !== '').map(([key, value]) =>
            <div key={key} className="rounded bg-secondary p-3"><span className="block text-xs text-ink-500">{{ bloodPressure: 'Blood pressure', pulseRate: 'Pulse', spo2: 'SpO₂', bloodSugar: 'Blood sugar', weight: 'Weight', age: 'Age' }[key] || key}</span><strong>{String(value)}</strong></div>)}</div>
          {row.visit_id && <Link className="text-sm text-blue-700" to={`/clinic/visits/${row.visit_id}`}>Open visit</Link>}
        </>}
        {section === 'procedures' && <>
          <strong>{row.procedureName}</strong><p className="text-sm">{row.plan_title || row.plan_id} · {dateIST(row.date)}</p>
          <p className="text-sm">Teeth {row.isFullMouth ? 'Full mouth' : (row.toothNumbers || []).join(', ') || '—'} · Qty {row.qty}</p>
          <p className="text-sm">Cost ₹{row.unitCost} · Discount ₹{row.discount || 0} · Total ₹{row.total}</p>
          {row.notes && <p className="text-sm">{row.notes}</p>}
          <Link className="text-sm text-blue-700" to={`/clinic/patients/${patientId}?tab=treatment-plans`}>Open treatment plans</Link>
        </>}
        {section === 'ledger' && <>
          <div className="flex justify-between"><strong>{row.kind} · {row.invoice_number || row.payment_id}</strong><span>{dateIST(row.date)}</span></div>
          <p className="text-sm">{row.kind === 'Invoice' ? 'Debit' : 'Credit'} ₹{row.grand_total ?? row.amount} · Balance ₹{row.running_balance}</p>
        </>}
        {section === 'timeline' && <>
          <strong>{row.kind}</strong><p className="text-sm text-ink-500">{dateIST(row.date)} · {row.clinic_id ? clinicName(row.clinic_id) : ''}</p>
          {row.kind === 'Visit' && <Link className="text-sm text-blue-700" to={`/clinic/visits/${row.id}`}>Open visit</Link>}
          {row.kind === 'Prescription' && <Link className="text-sm text-blue-700" to={`/clinic/patients/${patientId}/prescriptions/${row.id}`}>Open prescription</Link>}
          {row.kind === 'Treatment plan' && <Link className="text-sm text-blue-700" to={`/clinic/patients/${patientId}?tab=treatment-plans`}>Open plans</Link>}
          {row.kind === 'Invoice' && <Link className="text-sm text-blue-700" to={`/clinic/patients/${patientId}?tab=invoices`}>Open invoices</Link>}
          {row.kind === 'File' && <Link className="text-sm text-blue-700" to={`/clinic/patients/${patientId}?tab=files`}>Open files</Link>}
        </>}
        <p className="text-xs text-ink-500">{row.clinic_id && clinicName(row.clinic_id)}</p>
      </article>)}</div>}
  </>
}
