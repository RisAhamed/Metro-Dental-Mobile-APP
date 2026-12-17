import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CalendarPlus, Pencil, Phone } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { money } from '../../lib/format'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import NotesTab from './NotesTab'
import VisitsTab from './VisitsTab'
import RxTab from './RxTab'
import FilesTab from './FilesTab'
import { PATIENT_GROUPS, PatientNavigation, PatientRecords } from './PatientSections'
import TreatmentPlanWorkspace from './TreatmentPlanWorkspace'
import PatientInvoices from './PatientInvoices'
import { APPT_LABELS, APPT_TONE, Badge, PageHeader, Retry, dateIST, timeIST } from './kit'

const TABS = PATIENT_GROUPS.flatMap((group) => group.items)

const Row = ({ label, value }) =>
  value ? (
    <div className="flex justify-between gap-4 border-b border-border py-2 text-sm last:border-0">
      <span className="text-ink-500">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  ) : null

const Tags = ({ title, items, tone = 'bg-secondary' }) =>
  items?.length ? (
    <div className="mt-3">
      <p className="mb-1 text-xs uppercase tracking-wider text-ink-500">{title}</p>
      <div className="flex flex-wrap gap-1.5">{items.map((x) => <span key={x} className={`rounded-full px-3 py-1 text-sm ${tone}`}>{x}</span>)}</div>
    </div>
  ) : null

export default function PatientDetail() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview'
  const { clinicName } = useClinic()
  const { data: p, loading, error, reload } = useApi(`/api/clinic/patients/${encodeURIComponent(id)}`)

  if (loading && !p) return <Spinner label="Loading patient..." />
  if (error && !p) return <Retry message={error} onRetry={reload} />

  const allergies = p.allergies || []
  return (
    <>
      <PageHeader title={p.name} back="/clinic/patients" action={<Link to={`/clinic/patients/${p.patient_id}/edit`} className="btn-outline btn-sm"><Pencil size={14} /> Edit</Link>} />
      <p className="-mt-3 mb-3 text-xs uppercase tracking-wider text-ink-500">{p.patient_id}{p.practo_patient_id ? ` · Practo ${p.practo_patient_id}` : ''}</p>

      {allergies.length > 0 && (
        <div className="mb-3 rounded border border-red-200 bg-red-50 p-2.5 text-sm text-red-800"><b>Allergies:</b> {allergies.join(', ')}</div>
      )}

      <div className="lg:flex lg:items-start lg:gap-5">
      <PatientNavigation active={tab} onSelect={(key) => setParams(key === 'overview' ? {} : { tab: key })} />
      <section className="min-w-0 flex-1" aria-label={TABS.find(([key]) => key === tab)?.[1]}>
      {['appointments', 'vitals', 'procedures', 'timeline', 'payments', 'ledger'].includes(tab) && <PatientRecords key={tab + id} patientId={id} section={tab} clinicName={clinicName} />}
      {tab === 'invoices' && <PatientInvoices patientId={id} />}
      {tab === 'treatment-plans' && <TreatmentPlanWorkspace patientId={id} />}

      {tab === 'notes' && <NotesTab patientId={p.patient_id} />}
      {tab === 'visits' && <VisitsTab patientId={p.patient_id} />}
      {tab === 'rx' && <RxTab patientId={p.patient_id} />}
      {tab === 'files' && <FilesTab patientId={p.patient_id} />}

      {tab === 'overview' && (
        <>
          <div className="card p-4">
            <Row label="Gender" value={p.gender && p.gender[0] + p.gender.slice(1).toLowerCase()} />
            <Row label="Age" value={p.age ? `${p.age} years` : null} />
            <Row label="Date of birth" value={p.date_of_birth ? dateIST(p.date_of_birth) : null} />
            <Row label="Blood group" value={p.blood_group} />
            <Row label="Anniversary" value={p.anniversary ? dateIST(p.anniversary) : null} />
            <Row label="Referred by" value={p.referred_by_name} />
            <Row label="Phone" value={p.primary_phone} />
            <Row label="Second phone" value={p.secondary_phone} />
            <Row label="Email" value={p.email} />
            <Row label="Street" value={p.address?.street} />
            <Row label="Locality" value={p.address?.locality} />
            <Row label="City" value={p.address?.city} />
            <Row label="Pincode" value={p.address?.pincode} />
            <Row label="Language" value={p.language_preference} />
            <Row label="Registered at" value={clinicName(p.registered_clinic_id)} />
            <Row label="Last visit" value={p.last_visit_date ? dateIST(p.last_visit_date) : null} />
            <Row label="Amount due" value={Number(p.total_due) > 0 ? money(p.total_due) : null} />
            <Tags title="Past diseases" items={p.past_diseases} />
            <Tags title="Medical history" items={p.medical_history} />
            <Tags title="Groups" items={p.groups} />
            {p.previous_medicine_intake && <p className="mt-3 text-sm"><span className="text-xs uppercase tracking-wider text-ink-500">Medicines now: </span>{p.previous_medicine_intake}</p>}
            {p.other_history && <p className="mt-3 whitespace-pre-wrap rounded bg-secondary p-3 text-sm">{p.other_history}</p>}
            {p.general_notes && <p className="mt-3 whitespace-pre-wrap rounded bg-secondary p-3 text-sm">{p.general_notes}</p>}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <a href={`tel:${p.primary_phone}`} className="btn-outline"><Phone size={14} /> Call</a>
              <Link to={`/clinic/appointments/new?patient=${p.patient_id}`} className="btn-primary"><CalendarPlus size={14} /> Book visit</Link>
            </div>
          </div>

          <h2 className="mb-3 mt-6 text-xs font-medium uppercase tracking-[0.2em] text-ink-500">Recent appointments</h2>
          {p.appointments.length === 0 ? <p className="card p-5 text-center text-sm text-ink-500">No appointments yet.</p> : (
            <ul className="space-y-2">
              {p.appointments.map((a) => (
                <li key={a.appointment_id} className="card flex items-center justify-between gap-3 p-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{dateIST(a.appointment_date)} · {timeIST(a.appointment_date)}</p>
                    <p className="truncate text-xs text-ink-500">{a.doctor_name}{a.planned_procedures ? ` · ${a.planned_procedures}` : ''}</p>
                  </div>
                  <Badge tone={APPT_TONE[a.status]}>{APPT_LABELS[a.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      </section>
      </div>
    </>
  )
}
