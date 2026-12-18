import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CalendarPlus, Menu, Pencil, Phone } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { money } from '../../lib/format'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import NotesTab from './NotesTab'
import VisitsTab from './VisitsTab'
import VisitForm from './VisitForm'
import RxTab from './RxTab'
import RxForm from './RxForm'
import { useAuth } from '../../context/AuthContext'
import FilesTab from './FilesTab'
import { PATIENT_GROUPS, PatientNavigation, PatientRecords } from './PatientSections'
import TreatmentPlanWorkspace from './TreatmentPlanWorkspace'
import PatientInvoices from './PatientInvoices'
import PatientLedger from './PatientLedger'
import PatientEdit from './PatientEdit'
import { calendarDateIST } from './calendarTime'
import { APPT_LABELS, APPT_TONE, Badge, PageHeader, Retry, dateIST, timeIST } from './kit'

const TABS = PATIENT_GROUPS.flatMap((group) => group.items)

const Row = ({ label, value }) =>
  (
    <div className="min-w-0 py-2 text-sm">
      <span className="block text-ink-500">{label}</span>
      <span className="block break-words font-medium">{value == null || value === '' ? '—' : value}</span>
    </div>
  )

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
  const { canClinical } = useAuth()
  const rxEdit = params.get('rxEdit')
  const visitEdit = params.get('visitEdit')
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview'
  const [showPatientMenu, setShowPatientMenu] = useState(true)
  const [editingProfile, setEditingProfile] = useState(false)
  const { clinicName } = useClinic()
  const { data: p, loading, error, reload } = useApi(`/api/clinic/patients/${encodeURIComponent(id)}`)

  if (loading && !p) return <Spinner label="Loading patient..." />
  if (error && !p) return <Retry message={error} onRetry={reload} />

  const allergies = p.allergies || []
  return (
    <>
      <PageHeader title={p.name} back="/clinic/patients" action={<button type="button" onClick={() => setEditingProfile(true)} className="btn-outline btn-sm"><Pencil size={14} /> Edit</button>} />
      {editingProfile && <Modal title="Edit patient details" wide onClose={() => setEditingProfile(false)}>
        <PatientEdit patientId={p.patient_id} onCancel={() => setEditingProfile(false)} onSaved={() => { setEditingProfile(false); reload() }} />
      </Modal>}
      <p className="-mt-3 mb-3 text-xs uppercase tracking-wider text-ink-500">{[p.patient_id, p.gender, p.age != null ? `${p.age} years` : '', p.practo_patient_id ? `Practo ${p.practo_patient_id}` : ''].filter(Boolean).join(' · ')}</p>

      {allergies.length > 0 && (
        <div className="mb-3 rounded border border-red-200 bg-red-50 p-2.5 text-sm text-red-800"><b>Allergies:</b> {allergies.join(', ')}</div>
      )}

      <div className="lg:flex lg:items-start lg:gap-5">
      <PatientNavigation desktopVisible={showPatientMenu} active={tab} patientName={p.name} onHide={() => setShowPatientMenu(false)} onSelect={(key) => {
        setParams(key === 'overview' ? {} : { tab: key })
      }} />
      <section className="min-w-0 flex-1" aria-label={TABS.find(([key]) => key === tab)?.[1]}>
      {!showPatientMenu && <button type="button" className="btn-outline btn-sm mb-3 hidden lg:inline-flex" aria-label="Show patient menu" onClick={() => setShowPatientMenu(true)}><Menu size={16} /> Patient menu</button>}
      {['appointments', 'vitals', 'procedures', 'timeline'].includes(tab) && <PatientRecords key={tab + id} patientId={id} section={tab} clinicName={clinicName} />}
      {['payments', 'ledger'].includes(tab) && <PatientLedger key={tab + id} patientId={id} paymentsOnly={tab === 'payments'} />}
      {tab === 'invoices' && <PatientInvoices patientId={id} patient={p} />}
      {tab === 'treatment-plans' && <TreatmentPlanWorkspace patientId={id} />}

      {tab === 'notes' && <NotesTab patientId={p.patient_id} />}
      {tab === 'visits' && (visitEdit && (visitEdit !== 'new' || canClinical) ?
        <VisitForm key={visitEdit} embeddedPatientId={p.patient_id} embeddedVisitId={visitEdit} onClose={(savedId) =>
          setParams(savedId ? { tab: 'visits', visitEdit: savedId } : { tab: 'visits' })} /> :
        <VisitsTab patientId={p.patient_id} onOpen={(value) => setParams({ tab: 'visits', visitEdit: value })} />)}
      {tab === 'rx' && (rxEdit && canClinical ? <RxForm key={rxEdit} embeddedPatientId={p.patient_id} embeddedRxId={rxEdit}
        onClose={() => setParams({ tab: 'rx' })} /> : <RxTab patientId={p.patient_id} patient={p} onEdit={(value) => setParams({ tab: 'rx', rxEdit: value })} />)}
      {tab === 'files' && <FilesTab patientId={p.patient_id} />}

      {tab === 'overview' && (
        <>
          <div className="card space-y-5 p-5">
            <section><h2 className="mb-2 font-semibold">Contact details</h2><div className="grid gap-x-5 sm:grid-cols-2">
            <Row label="Primary phone" value={p.primary_phone} />
            <Row label="Secondary phone" value={p.secondary_phone} />
            <Row label="Email" value={p.email} />
            <Row label="Address" value={[p.address?.street, p.address?.locality, p.address?.city, p.address?.pincode].filter(Boolean).join(', ')} />
            </div></section>
            <section><h2 className="mb-2 font-semibold">Personal details</h2><div className="grid gap-x-5 sm:grid-cols-2">
            <Row label="Date of birth" value={p.date_of_birth ? dateIST(p.date_of_birth) : null} />
            <Row label="Blood group" value={p.blood_group} />
            <Row label="Anniversary" value={p.anniversary ? dateIST(p.anniversary) : null} />
            <Row label="Language" value={p.language_preference} />
            <Row label="Referred by" value={p.referred_by_name} />
            <Row label="Primary doctor" value={p.primary_doctor_name} />
            {p.referred_relation && <Row label="Relationship" value={p.referred_relation} />}
            {p.referred_patient_id && <Row label="Referring patient" value={p.referred_patient_id} />}
            <Row label="Registered at" value={clinicName(p.registered_clinic_id)} />
            {p.last_visit_date && <Row label="Last visit" value={dateIST(p.last_visit_date)} />}
            {Number(p.total_due) > 0 && <Row label="Amount due" value={money(p.total_due)} />}
            </div></section>
            <section><h2 className="font-semibold">Medical history</h2>
            <Tags title="Past diseases" items={p.past_diseases} />
            <Tags title="Allergies" items={p.allergies} />
            <Tags title="Medical history" items={p.medical_history} />
            {![p.past_diseases, p.allergies, p.medical_history].some((items) => items?.length) && <p className="mt-2 text-sm text-ink-500">No medical conditions recorded.</p>}
            {p.previous_medicine_intake && <p className="mt-3 text-sm"><span className="text-xs uppercase tracking-wider text-ink-500">Medicines now: </span>{p.previous_medicine_intake}</p>}
            {p.other_history && <p className="mt-3 whitespace-pre-wrap rounded bg-secondary p-3 text-sm">{p.other_history}</p>}
            {p.general_notes && <p className="mt-3 whitespace-pre-wrap rounded bg-secondary p-3 text-sm">{p.general_notes}</p>}
            </section>
            <section><h2 className="font-semibold">Groups</h2>
              {p.groups?.length ? <Tags title="Patient groups" items={p.groups} /> : <p className="mt-2 text-sm text-ink-500">No groups assigned.</p>}
            </section>
            {p.baseline_vitals && <section><h2 className="mb-2 font-semibold">Baseline vital signs</h2>
              <div className="grid gap-x-5 sm:grid-cols-2">{[['heightCm', 'Height (cm)'], ['weightKg', 'Weight (kg)'], ['bloodPressure', 'Blood pressure'],
                ['bloodSugar', 'Blood sugar'], ['pulseRate', 'Pulse rate'], ['spo2', 'SpO₂ (%)']].map(([key, label]) =>
                <Row key={key} label={label} value={p.baseline_vitals[key]} />)}</div>
            </section>}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <a href={`tel:${p.primary_phone}`} className="btn-outline"><Phone size={14} /> Call</a>
              <Link to={`/clinic/appointments/new?patient=${encodeURIComponent(p.patient_id)}&returnToPatient=1`} className="btn-primary"><CalendarPlus size={14} /> Book visit</Link>
            </div>
          </div>

          <h2 className="mb-3 mt-6 text-xs font-medium uppercase tracking-[0.2em] text-ink-500">Recent appointments</h2>
          {p.appointments.length === 0 ? <p className="card p-5 text-center text-sm text-ink-500">No appointments yet.</p> : (
            <ul className="space-y-2">
              {p.appointments.map((a) => (
                <li key={a.appointment_id}><Link to={'/clinic/appointments?' + new URLSearchParams({
                  date: calendarDateIST(a.appointment_date), appointment: a.appointment_id, ...(a.clinic_id ? { clinic: a.clinic_id } : {}),
                })} className="card flex items-center justify-between gap-3 p-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{dateIST(a.appointment_date)} · {timeIST(a.appointment_date)}</p>
                    <p className="truncate text-xs text-ink-500">{a.doctor_name}{a.planned_procedures ? ` · ${a.planned_procedures}` : ''}</p>
                  </div>
                  <Badge tone={APPT_TONE[a.status]}>{APPT_LABELS[a.status]}</Badge>
                </Link></li>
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
