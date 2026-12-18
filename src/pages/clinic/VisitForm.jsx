import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { VISIT_TYPE } from './VisitsTab'
import { Field, PageHeader, Retry, todayIST } from './kit'
import { calendarDateIST } from './calendarTime'
import DentalChart from './DentalChart'
import { DoctorPicker, VisitAttachments, VisitBilling } from './VisitExtras'

const istDay = (iso) => (iso ? calendarDateIST(iso) : '')
const VITALS = [['age', 'Age'], ['weight', 'Weight (kg)'], ['bloodPressure', 'BP (e.g. 120/80)'], ['bloodSugar', 'Sugar'], ['pulseRate', 'Pulse'], ['spo2', 'SpO2 %']]

const blank = () => ({
  visitDate: todayIST(), visitType: 'NEW_PROBLEM', chiefComplaint: '', diagnosis: '', treatmentGiven: '', injectionGiven: false,
  vitalSigns: { age: '', weight: '', bloodPressure: '', bloodSugar: '', pulseRate: '', spo2: '' },
  dentalChartEntries: [], doctorsInvolved: [], treatmentCost: 0, additionalNotes: '', nextVisitDate: '', status: 'DRAFT',
})

/** One screen for: record a new visit, edit a visit, or just read it (receptionists). */
export default function VisitForm({ embeddedPatientId, embeddedVisitId, onClose } = {}) {
  const route = useParams()
  const patientParam = embeddedPatientId || route.patientId
  const visitId = embeddedVisitId === 'new' ? undefined : embeddedVisitId || route.visitId
  const isNew = !visitId
  const navigate = useNavigate()
  const { canClinical, isClinicStaff, isSuperAdmin, user } = useAuth()
  const { clinicId, clinics } = useClinic()
  const [selectedClinic, setSelectedClinic] = useState(clinicId)
  const patient = useApi('/api/clinic/patients/' + encodeURIComponent(patientParam || ''), {}, { enabled: isNew && Boolean(patientParam) })
  const { data, loading, error, reload } = useApi(`/api/clinic/visits/${encodeURIComponent(visitId || '')}`, {}, { enabled: !isNew })
  const [f, setF] = useState(blank())
  const [origDay, setOrigDay] = useState('')
  const [busy, setBusy] = useState(false)
  const [initialPayment, setInitialPayment] = useState({ amount: '', mode: 'CASH', notes: '' })

  useEffect(() => {
    if (!data) return
    const v = data.visit
    const vs = v.vital_signs || {}
    setOrigDay(istDay(v.visit_date))
    setF({
      visitDate: istDay(v.visit_date), visitType: v.visit_type, chiefComplaint: v.chief_complaint || '', diagnosis: v.diagnosis || '',
      treatmentGiven: v.treatment_given || '', injectionGiven: v.injection_given === true,
      vitalSigns: { age: vs.age ?? '', weight: vs.weight ?? '', bloodPressure: vs.bloodPressure ?? '', bloodSugar: vs.bloodSugar ?? '', pulseRate: vs.pulseRate ?? '', spo2: vs.spo2 ?? '' },
      dentalChartEntries: (v.dental_chart_entries || []).map((r) => ({ ...r, notes: r.notes || '' })),
      doctorsInvolved: v.doctors_involved || [],
      additionalNotes: v.additional_notes || '', nextVisitDate: istDay(v.next_visit_date), status: v.status,
    })
  }, [data])

  if (!isNew && loading && !data) return <Spinner label="Loading visit..." />
  if (!isNew && error && !data) return <Retry message={error} onRetry={reload} />

  const patientId = isNew ? patientParam : data?.visit.patient_id
  const inVisitClinic = isNew || isSuperAdmin || Boolean(user?.clinicIds?.includes(data?.visit?.clinic_id))
  const editable = canClinical && inVisitClinic && (isNew || data?.visit?.status !== 'COMPLETED')
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const setVital = (k) => (e) => setF((s) => ({ ...s, vitalSigns: { ...s.vitalSigns, [k]: e.target.value } }))
  const save = async (status, stay = false) => {
    setBusy(true)
    try {
      // keep the original time of day unless the date was changed
      const visitDate = isNew ? (f.visitDate === todayIST() ? new Date().toISOString() : `${f.visitDate}T12:00:00+05:30`) : f.visitDate === origDay ? undefined : `${f.visitDate}T12:00:00+05:30`
      const payload = { ...f, doctorsInvolved: isNew && !f.doctorsInvolved.length ? undefined : f.doctorsInvolved,
        treatmentCost: isNew ? f.treatmentCost : undefined, initialPayment: isNew ? initialPayment : undefined, status, visitDate, nextVisitDate: f.nextVisitDate ? `${f.nextVisitDate}T09:00:00+05:30` : null }
      if (isNew) {
        const { data: result } = await api.post('/api/clinic/visits', { ...payload, patientId, clinicId: selectedClinic })
        if (stay) {
          if (onClose) onClose(result.visitId)
          else navigate('/clinic/visits/' + encodeURIComponent(result.visitId), { replace: true })
          return
        }
      } else await api.put(`/api/clinic/visits/${encodeURIComponent(visitId)}`, payload)
      toast.success(status === 'COMPLETED' ? 'Visit completed' : 'Draft saved')
      if (onClose) onClose()
      else navigate(`/clinic/patients/${patientId}?tab=visits`, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <>
      {onClose ? <div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-xl font-semibold">{isNew ? 'Record a visit' : `Visit ${visitId}`}</h2>
        <button className="btn-outline btn-sm" onClick={() => onClose()}>Back to visits</button></div> :
        <PageHeader title={isNew ? 'Record a visit' : `Visit ${visitId}`} back={patientId ? `/clinic/patients/${patientId}?tab=visits` : '/clinic/patients'} />}
      {!editable && <p className="mb-3 rounded bg-secondary p-3 text-xs text-ink-500">{data?.visit?.status === 'COMPLETED' ? 'Completed visits are read-only.' : !inVisitClinic ? 'This visit belongs to another clinic and is read-only for your account.' : 'You can read visit records. Clinical staff can change them.'}</p>}
      <fieldset disabled={!editable || busy} className="space-y-4">
        <section className="card space-y-3 p-4">
        <h2 className="text-lg font-semibold">Visit information</h2>
        <Field label="Patient"><input className="input" disabled value={data?.visit?.patient_name || patient.data?.name || patientParam || ''} readOnly /></Field>
        {isNew && <Field label="Clinic"><select className="input" value={selectedClinic} onChange={(e) => {
          setSelectedClinic(e.target.value); setF((s) => ({ ...s, doctorsInvolved: [] }))
        }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" className="input" value={f.visitDate} onChange={set('visitDate')} required /></Field>
          <Field label="Type">
            <select className="input" value={f.visitType} onChange={set('visitType')}>
              {Object.entries(VISIT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="text-lg font-semibold">Vital signs</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {VITALS.map(([k, label]) => <Field key={k} label={label}><input className="input" value={f.vitalSigns[k]} onChange={setVital(k)}
              inputMode={k === 'bloodPressure' ? 'text' : 'decimal'} maxLength={20} /></Field>)}
          </div>
        </section>
        <section className="card space-y-3 p-4">
        <h2 className="text-lg font-semibold">Clinical details</h2>
        <Field label="Chief complaint"><textarea className="input" rows={2} maxLength={1000} value={f.chiefComplaint} onChange={set('chiefComplaint')} /></Field>
        <Field label="Diagnosis"><textarea className="input" rows={2} maxLength={1000} value={f.diagnosis} onChange={set('diagnosis')} /></Field>
        <Field label="Treatment given"><textarea className="input" rows={3} maxLength={2000} value={f.treatmentGiven} onChange={set('treatmentGiven')} /></Field>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={f.injectionGiven} onChange={(e) => setF((s) => ({ ...s, injectionGiven: e.target.checked }))} /> Injection given</label>

        </section>
        <section className="card space-y-4 p-4">
          <h2 className="text-lg font-semibold">Dental chart entries</h2>
          <DentalChart entries={f.dentalChartEntries} onChange={(entries) => setF((s) => ({ ...s, dentalChartEntries: entries }))} />
        </section>
        <section className="card p-4">
          <DoctorPicker clinicId={data?.visit?.clinic_id || selectedClinic} value={f.doctorsInvolved}
            onChange={(doctorsInvolved) => setF((s) => ({ ...s, doctorsInvolved }))} />
        </section>
        <section className="card space-y-3 p-4">
        <h2 className="text-lg font-semibold">Billing and payments</h2>
        {isNew && <Field label="Treatment cost"><input className="input" type="number" min="0" step="0.01" value={f.treatmentCost} onChange={set('treatmentCost')} /></Field>}

        {isNew && <section className="space-y-3 rounded-lg border border-border p-3">
          <h3 className="font-semibold">Initial payment</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount paid (optional)"><input className="input" type="number" min="0" step="0.01" max={Number(f.treatmentCost) || 0}
              value={initialPayment.amount} onChange={(e) => setInitialPayment((p) => ({ ...p, amount: e.target.value }))} /></Field>
            <Field label="Payment mode"><select className="input" value={initialPayment.mode}
              onChange={(e) => setInitialPayment((p) => ({ ...p, mode: e.target.value }))}>
              {['CASH', 'GPAY', 'PAYTM', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER'].map((mode) => <option key={mode}>{mode}</option>)}
            </select></Field>
          </div>
          <Field label="Payment notes"><input className="input" maxLength={500} value={initialPayment.notes}
            onChange={(e) => setInitialPayment((p) => ({ ...p, notes: e.target.value }))} /></Field>
        </section>}
        </section>
        <section className="card space-y-3 p-4">
        <h2 className="text-lg font-semibold">Additional notes and next visit</h2>
        <Field label="Additional notes"><textarea className="input" rows={2} maxLength={3000} value={f.additionalNotes} onChange={set('additionalNotes')} /></Field>
        <Field label="Next visit"><input type="date" className="input" value={f.nextVisitDate} onChange={set('nextVisitDate')} min={todayIST()} /></Field>
        </section>
      </fieldset>

      {!isNew && data?.visit && <>
        <VisitBilling key={visitId + '-billing'} visitId={visitId} visit={data.visit} canBill={isClinicStaff && inVisitClinic && data.visit.status !== 'COMPLETED'} readOnly={!isClinicStaff || !inVisitClinic || data.visit.status === 'COMPLETED'} />
        <VisitAttachments key={visitId + '-files'} visitId={visitId} patientId={patientId} clinicId={data.visit.clinic_id}
          legacy={data.visit.file_ids || []} canClinical={editable} />
      </>}

      {editable && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button className="btn-outline" disabled={busy} onClick={() => save('DRAFT')}>Save draft</button>
          <button className="btn-primary" disabled={busy} onClick={() => save('COMPLETED')}>{busy ? 'Saving...' : 'Complete visit'}</button>
        </div>
      )}
      {canClinical && isNew && <button className="btn-outline mt-3 w-full" disabled={busy} onClick={() => save('DRAFT', true)}>Save draft and attach files</button>}
    </>
  )
}
