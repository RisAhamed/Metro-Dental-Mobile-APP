import { Link } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { Activity, Calendar, CheckCircle2, FileText, FolderOpen, History, Pill, Receipt, Scale, Stethoscope, User, Wallet, ClipboardList, X } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import VisitClinicalEditor from './VisitClinicalEditor'
import SectionPagination from './SectionPagination'
import { TIMELINE_SOURCES } from '../../../shared/patient-timeline-kinds.js'
import { calendarDateIST } from './calendarTime'
import { groupPatientTimeline } from '../../lib/patientTimelineGroups'
import { APPT_LABELS, APPT_TONE, Badge, Empty, Retry, dateIST, timeIST } from './kit'

const vitalCards = [
  ['bloodPressure', 'Blood pressure', 'mmHg'], ['pulseRate', 'Pulse rate', 'bpm'], ['spo2', 'SpO₂', '%'],
  ['bloodSugar', 'Blood sugar', 'mg/dL'], ['weight', 'Weight', 'kg'], ['age', 'Age', 'years'],
]
const currency = (value) => '₹' + Number(value || 0).toLocaleString('en-IN')

export const PATIENT_GROUPS = [
  { label: '', items: [['overview', 'Profile'], ['appointments', 'Appointments']] },
  { label: 'EMR', items: [['vitals', 'Vital Signs'], ['notes', 'Clinical Notes'], ['visits', 'Visits (Sessions)'], ['treatment-plans', 'Treatment Plans'], ['procedures', 'Completed Procedures'], ['files', 'Files'], ['rx', 'Prescriptions'], ['timeline', 'Timeline']] },
  { label: 'Billing', items: [['invoices', 'Invoices'], ['payments', 'Payments'], ['ledger', 'Ledger']] },
]

const sectionIcons = { overview: User, appointments: Calendar, vitals: Activity, notes: FileText, visits: Stethoscope,
  'treatment-plans': ClipboardList, procedures: CheckCircle2, files: FolderOpen, rx: Pill, timeline: History,
  invoices: Receipt, payments: Wallet, ledger: Scale }

function TimelineDetails({ row, patientId }) {
  const d = row.details || {}
  const details = [
    ['Title', d.title || d.name], ['Doctor', d.doctor || d.doctors], ['Status', d.status], ['Type', d.type],
    ['Category', d.category], ['Duration', d.duration && `${d.duration} min`], ['Token', d.token], ['Walk-in', d.walkIn && 'Yes'],
    ['Complaint', d.complaint || d.complaints], ['Diagnosis', d.diagnosis || d.diagnoses], ['Treatment', d.treatment],
    ['Observations', d.observations], ['Investigations', d.investigations], ['Injection given', d.injection && 'Yes'],
    ['Vitals', d.vitals && Object.entries(d.vitals).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`).join(', ')],
    ['Plan', d.plan], ['Procedures', d.count], ['Teeth', d.teeth], ['Total', d.total != null && `₹${Number(d.total).toLocaleString('en-IN')}`],
    ['Discount', d.discount != null && `₹${Number(d.discount).toLocaleString('en-IN')}`], ['Paid', d.paid != null && `₹${Number(d.paid).toLocaleString('en-IN')}`],
    ['Amount', d.amount != null && `₹${Number(d.amount).toLocaleString('en-IN')}`], ['Mode', d.mode], ['Recorded by', d.recordedBy], ['Notes', d.notes],
  ].filter(([, value]) => value !== false && value != null && value !== '' && (!Array.isArray(value) || value.length))
  const visit = ['Visit', 'Vital signs', 'Visit notes', 'Visit billing'].includes(row.kind)
  const links = {
    Appointment: '/clinic/appointments?' + new URLSearchParams({ date: calendarDateIST(row.date), appointment: row.id, ...(row.clinic_id ? { clinic: row.clinic_id } : {}) }),
    'Treatment plan': `/clinic/patients/${patientId}?` + new URLSearchParams({ tab: 'treatment-plans', plan: row.id }),
    Procedure: `/clinic/patients/${patientId}?` + new URLSearchParams({ tab: 'treatment-plans', plan: row.id }),
    Prescription: `/clinic/patients/${patientId}?` + new URLSearchParams({ tab: 'rx', prescription: row.id }), Invoice: `/clinic/invoices/${row.id}`,
    Payment: `/clinic/patients/${patientId}?tab=payments`, 'Clinical note': `/clinic/patients/${patientId}?tab=notes`, File: `/clinic/patients/${patientId}?tab=files`,
  }
  const link = visit ? `/clinic/patients/${patientId}?` + new URLSearchParams({ tab: 'visits', visitEdit: row.id }) : links[row.kind]
  return <><strong>{row.kind}</strong><p className="text-sm text-ink-500">{dateIST(row.date)}</p>
    <dl className="space-y-1 text-sm">{details.map(([label, value]) => <div key={label}><dt className="inline text-gray-500">{label} · </dt>
      <dd className="inline whitespace-pre-wrap">{Array.isArray(value) ? value.filter(Boolean).join(', ') : String(value)}</dd></div>)}</dl>
    {link && <Link className="text-sm text-blue-700" to={link}>Open {visit ? 'visit' : row.kind.toLowerCase()}</Link>}</>
}

export function PatientNavigation({ active, onSelect, patientName, onHide, desktopVisible = true }) {
  const mobileTabs = useRef(null)
  useEffect(() => {
    const bar = mobileTabs.current
    const current = bar?.querySelector('[aria-current="page"]')
    if (!bar || !current || !bar.clientWidth) return
    const bounds = bar.getBoundingClientRect(), item = current.getBoundingClientRect()
    if (item.left < bounds.left) bar.scrollLeft -= bounds.left - item.left
    else if (item.right > bounds.right) bar.scrollLeft += item.right - bounds.right
  }, [active])
  const navigation = <nav aria-label="Patient sections" className="rounded-lg border border-gray-200 bg-white p-2">
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
        <strong className="truncate text-sm">{patientName}</strong><button type="button" onClick={onHide} aria-label="Hide patient menu" className="text-gray-500"><X size={16} /></button>
      </div>
      {PATIENT_GROUPS.map((group) => <div key={group.label} className="mb-2">
        {group.label && <p className="px-3 py-2 text-xs font-semibold uppercase text-gray-500">{group.label}</p>}
        <div>
          {group.items.map(([key, label]) => { const Icon = sectionIcons[key]; return <button key={key} type="button" aria-current={active === key ? 'page' : undefined} onClick={() => onSelect(key)} className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${active === key ? 'bg-blue-50 font-medium text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}><Icon size={16} className="shrink-0" />{label}</button> })}
        </div>
      </div>)}
    </nav>
  return <aside className={`mb-4 w-full lg:mb-0 ${desktopVisible ? 'lg:w-56 lg:shrink-0' : 'lg:hidden'}`}>
    {desktopVisible && <div className="hidden lg:sticky lg:top-0 lg:block lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto">{navigation}</div>}
    <nav ref={mobileTabs} aria-label="Patient sections" className="flex gap-1 overflow-x-auto rounded-lg border bg-white p-2 lg:hidden">
      {PATIENT_GROUPS.flatMap((g) => g.items).map(([key, label]) => { const Icon = sectionIcons[key]; return <button key={key} type="button"
        aria-current={active === key ? 'page' : undefined} onClick={() => onSelect(key)}
        className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${active === key ? 'bg-blue-600 text-white' : 'bg-secondary text-ink-500'}`}>
        <Icon size={15} />{label}</button> })}
    </nav>
  </aside>
}

const timelineKinds = Object.keys(TIMELINE_SOURCES)

function PatientTimelineView({ rows, patientId, clinicName, filter, onFilter }) {
  const [visibleDays, setVisibleDays] = useState(5)
  const days = groupPatientTimeline(rows, filter)
  return <>
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Patient timeline</h2>
      <span className="text-xs text-ink-500">{rows.length} activities</span>
    </div>
    <div className="mb-4 flex gap-2 overflow-x-auto pb-2" aria-label="Filter timeline">
      {['All', ...timelineKinds].map((kind) => <button key={kind} type="button" aria-pressed={filter === kind}
        className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${filter === kind ? 'bg-blue-600 text-white' : 'bg-secondary text-ink-500'}`}
        onClick={() => { onFilter(kind); setVisibleDays(5) }}>{kind}</button>)}
    </div>
    {!days.length ? <Empty text="No activity recorded for this filter." /> : <>
      {days.slice(0, visibleDays).map(([day, entries]) => <section key={day} className="mb-5">
        <div className="mb-2 flex items-center gap-3"><h3 className="font-semibold">{dateIST(day + 'T12:00:00+05:30')}</h3>
          <span className="h-px flex-1 bg-gray-200" /><span className="text-xs text-ink-500">{entries.length} activities</span></div>
        <div className="space-y-2">{entries.map((row, index) => <article key={`${row.kind}-${row.id}-${index}`} className="card space-y-2 border-l-4 border-l-blue-400 p-4">
          <TimelineDetails row={row} patientId={patientId} />
          {row.clinic_id && <p className="text-xs text-ink-500">{clinicName(row.clinic_id)}</p>}
        </article>)}</div>
      </section>)}
      {visibleDays < days.length && <button className="btn-outline w-full" onClick={() => setVisibleDays((n) => n + 5)}>Show earlier days</button>}
    </>}
  </>
}

export function PatientRecords({ patientId, section, clinicName }) {
  const { canClinical, isSuperAdmin, user } = useAuth()
  const [editingVisit, setEditingVisit] = useState(null)
  const [page, setPage] = useState(1)
  const [timelineFilter, setTimelineFilter] = useState('All')
  const timeline = section === 'timeline'
  const path = `/api/clinic/patients/${encodeURIComponent(patientId)}/${timeline ? 'timeline' : 'sections/' + section}`
  const { data, loading, error, reload } = useApi(path, section === 'procedures' ? {} : { page, ...(timeline ? { kind: timelineFilter } : {}) })
  if (loading) return <Spinner label="Loading patient records..." />
  if (error) return <Retry message={error} onRetry={reload} />
  const rows = data?.records || []
  if (timeline) return <>
    <PatientTimelineView key={patientId + ':' + page} rows={rows} patientId={patientId} clinicName={clinicName} filter={timelineFilter}
      onFilter={(kind) => { setTimelineFilter(kind); setPage(1) }} />
    <SectionPagination page={page} hasMore={data?.hasMore} onPage={setPage} />
  </>
  return <>
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{PATIENT_GROUPS.flatMap((g) => g.items).find(([key]) => key === section)?.[1]}</h2>
      {section === 'appointments' && <Link className="btn-primary btn-sm" to={`/clinic/appointments/new?patient=${encodeURIComponent(patientId)}&returnToPatient=1`}>Add appointment</Link>}</div>
    {!rows.length ? <Empty text="No records in this section." /> :
      <div className="space-y-3">{rows.map((row, index) => <article key={timeline ? `${row.kind}-${row.id}-${index}` : row.id || row.appointment_id || row.visit_id || (section === 'procedures' ? `${row.plan_id}-${row.procedureId}-${index}` : row.plan_id) || row.invoice_id || row.payment_id || index} className="card space-y-2 p-4">
        {section === 'appointments' && <>
          <div className="flex justify-between gap-2"><strong>{dateIST(row.appointment_date)} · {timeIST(row.appointment_date)}</strong><Badge tone={APPT_TONE[row.status]}>{APPT_LABELS[row.status] || row.status}</Badge></div>
          <p>Dr. {row.doctor_name || 'Unassigned'} · {row.duration_minutes || '—'} min</p>
          <p className="text-sm text-ink-500">{row.category_name || ''} {row.is_walk_in ? ' · Walk-in' : ''} {row.token_number ? ' · Token ' + row.token_number : ''}</p>
          {row.planned_procedures && <p className="text-sm">{row.planned_procedures}</p>}
          <Link className="text-sm text-blue-700" to={'/clinic/appointments?' + new URLSearchParams({
            date: calendarDateIST(row.appointment_date), appointment: row.appointment_id, ...(row.clinic_id ? { clinic: row.clinic_id } : {}),
          }).toString()}>Open in calendar</Link>
        </>}
        {section === 'vitals' && <>
          <div className="flex items-center justify-between gap-2"><strong>{dateIST(row.visit_date)}</strong>
            {canClinical && (isSuperAdmin || user?.clinicIds.includes(row.clinic_id)) &&
              <button className="btn-outline btn-sm" onClick={() => setEditingVisit(row)}>Edit vital signs</button>}</div>
          {(row.doctors_involved || []).some((d) => d.doctorName) && <p className="text-sm text-gray-500">
            {(row.doctors_involved || []).map((d) => d.doctorName).filter(Boolean).join(' · ')}</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{vitalCards.filter(([key]) => row.vital_signs?.[key] != null && row.vital_signs[key] !== '').map(([key, label, unit]) =>
            <div key={key} className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-center"><span className="block text-xs uppercase text-ink-500">{label}</span><strong className="block text-lg">{String(row.vital_signs[key])}</strong><span className="text-xs text-ink-500">{unit}</span></div>)}</div>
          {row.visit_id && <Link className="text-sm text-blue-700" to={`/clinic/patients/${patientId}?` + new URLSearchParams({ tab: 'visits', visitEdit: row.visit_id })}>Open visit</Link>}
        </>}
        {section === 'procedures' && <>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-ink-500">{row.date ? dateIST(row.date) : 'Completion date not recorded'}</p>
            <span className="rounded border border-orange-200 bg-orange-50 px-2 py-1 text-xs text-orange-800">{row.plan_title || row.plan_id}</span></div>
          <strong>{row.procedureName} {Number(row.qty) > 1 && `×${row.qty}`}</strong>
          <p className="text-sm text-ink-500">Teeth · {row.isFullMouth ? 'Full mouth' : (row.toothNumbers || []).join(', ') || '—'}</p>
          <div className="grid grid-cols-3 gap-2 text-sm">{[['Cost', Number(row.unitCost || 0) * Number(row.qty || 1)], ['Discount', row.discount], ['Total', row.total]].map(([label, value]) =>
            <div key={label}><span className="block text-xs text-ink-500">{label}</span><strong>{currency(value)}</strong></div>)}</div>
          {row.notes && <p className="whitespace-pre-wrap text-sm">{row.notes}</p>}
          {(row.completedByName || row.completedBy) && <p className="text-xs text-ink-500">Completed by {row.completedByName || row.completedBy}</p>}
          <Link className="text-sm text-blue-700" to={`/clinic/patients/${encodeURIComponent(patientId)}?` + new URLSearchParams({ tab: 'treatment-plans', plan: row.plan_id })}>Open treatment plan</Link>
        </>}
        {section === 'ledger' && <>
          <div className="flex justify-between"><strong>{row.kind} · {row.invoice_number || row.payment_id}</strong><span>{dateIST(row.date)}</span></div>
          <p className="text-sm">{row.kind === 'Invoice' ? 'Debit' : 'Credit'} ₹{row.grand_total ?? row.amount} · Balance ₹{row.running_balance}</p>
        </>}
        {section === 'timeline' && <TimelineDetails row={row} patientId={patientId} />}
        <p className="text-xs text-ink-500">{row.clinic_id && clinicName(row.clinic_id)}</p>
      </article>)}</div>}
    {editingVisit && <VisitClinicalEditor visit={editingVisit} onClose={() => setEditingVisit(null)}
      onSaved={() => { setEditingVisit(null); reload() }} />}
    {!timeline && section !== 'procedures' && <SectionPagination page={page} hasMore={data?.hasMore} onPage={setPage} />}
  </>
}
