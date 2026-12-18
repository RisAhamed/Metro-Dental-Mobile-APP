import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Plus } from 'lucide-react'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import ChipInput from './ChipInput'
import PatientCatalogChips from './PatientCatalogChips'
import { BaselineVitalsFields, FamilyReferralFields } from './PatientProfileFields'
import { useClinic } from './ClinicContext'
import { Field, PageHeader, Retry } from './kit'

const BLOOD = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']

export default function PatientEdit({ patientId, onSaved, onCancel } = {}) {
  const route = useParams()
  const id = patientId || route.id
  const navigate = useNavigate()
  const { clinicId } = useClinic()
  const { data: p, loading, error, reload } = useApi(`/api/clinic/patients/${encodeURIComponent(id)}`)
  const referrals = useApi('/api/clinic/lists/referral-sources')
  const groupClinicId = p?.registered_clinic_id || clinicId
  const groups = useApi('/api/clinic/lists/patient-groups', { clinicId: groupClinicId })
  const [f, setF] = useState(null)
  const [busy, setBusy] = useState(false)
  const [createdReferrals, setCreatedReferrals] = useState([])
  const [referralDraft, setReferralDraft] = useState('')
  const [addingReferral, setAddingReferral] = useState(false)

  useEffect(() => {
    if (!p) return
    setF({
      practoPatientId: p.practo_patient_id || '', name: p.name, gender: p.gender,
      dateOfBirth: p.date_of_birth ? p.date_of_birth.slice(0, 10) : '', age: p.age ?? '',
      anniversary: p.anniversary ? p.anniversary.slice(0, 10) : '',
      referredById: p.referred_by_id || '', referredByName: p.referred_by_name || '',
      referredRelation: p.referred_relation || '', referredPatientId: p.referred_patient_id || '',
      baselineVitals: p.baseline_vitals || {},
      groups: p.groups || [], primaryPhone: p.primary_phone, secondaryPhone: p.secondary_phone || '',
      email: p.email || '', bloodGroup: p.blood_group || '', languagePreference: p.language_preference || 'English',
      street: p.address?.street || '', locality: p.address?.locality || '', city: p.address?.city || '', pincode: p.address?.pincode || '',
      allergies: p.allergies || [], pastDiseases: p.past_diseases || [], medicalHistory: p.medical_history || [],
      previousMedicineIntake: p.previous_medicine_intake || '', otherHistory: p.other_history || '', generalNotes: p.general_notes || '',
    })
  }, [p])

  if (loading && !p) return <Spinner label="Loading patient..." />
  if (error && !p) return <Retry message={error} onRetry={reload} />
  if (!f) return <Spinner label="Loading..." />
  const referralSources = [
    ...(referrals.data?.items || []),
    ...createdReferrals.filter((item) => !(referrals.data?.items || []).some((source) => source.id === item.id)),
    ...(f.referredById && f.referredByName && !(referrals.data?.items || []).some((item) => item.id === f.referredById)
      ? [{ id: f.referredById, name: f.referredByName }]
      : []),
  ]
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const setList = (k) => (v) => setF((s) => ({ ...s, [k]: v }))

  const addReferral = async () => {
    const name = referralDraft.trim()
    if (!name || addingReferral) return
    const select = (source) => {
      setF((state) => ({ ...state, referredById: source.id, referredByName: source.name, referredRelation: '', referredPatientId: '' }))
      setReferralDraft('')
    }
    const existing = referralSources.find((source) => source.name.toLowerCase() === name.toLowerCase())
    if (existing) return select(existing)
    setAddingReferral(true)
    try {
      const { data } = await api.post('/api/clinic/lists/referral-sources', { name, clinicId: groupClinicId })
      setCreatedReferrals((current) => [...current, data])
      select(data)
      toast.success('Referral source added')
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setAddingReferral(false)
    }
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { street, locality, city, pincode, groups: patientGroups, referredById, referredByName, ...rest } = f
      const body = { ...rest, address: { street, locality, city, pincode } }
      if (JSON.stringify(patientGroups) !== JSON.stringify(p.groups || [])) body.groups = patientGroups
      if (referredById !== (p.referred_by_id || '')) {
        body.referredById = referredById
        body.referredByName = referralSources.find((item) => item.id === referredById)?.name || referredByName
      }
      await api.patch(`/api/clinic/patients/${encodeURIComponent(id)}`, body)
      toast.success('Patient updated')
      if (onSaved) onSaved()
      else navigate(`/clinic/patients/${id}`, { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <>
      {!onSaved && <PageHeader title="Edit patient" back={`/clinic/patients/${id}`} />}
      <form onSubmit={save} className="card space-y-4 p-4">
        <Field label="Practo patient ID"><input className="input" value={f.practoPatientId} onChange={set('practoPatientId')} maxLength={100} /></Field>
        <Field label="Full name *"><input className="input" value={f.name} onChange={set('name')} required maxLength={100} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Gender *">
            <select className="input" value={f.gender} onChange={set('gender')}>
              <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
            </select>
          </Field>
          <Field label="Date of birth">
            <input type="date" className="input" value={f.dateOfBirth} onChange={(event) => setF((state) => ({ ...state, dateOfBirth: event.target.value, age: event.target.value ? '' : state.age }))} />
          </Field>
        </div>
        <Field label="Age (if DOB unknown)">
          <input type="number" className="input" value={f.age} onChange={(event) => setF((state) => ({ ...state, age: event.target.value, dateOfBirth: event.target.value ? '' : state.dateOfBirth }))} min="0" max="120" inputMode="numeric" />
        </Field>
        <Field label="Anniversary"><input type="date" className="input" value={f.anniversary} onChange={set('anniversary')} /></Field>
        {referrals.error && !referrals.data && <Retry message={referrals.error} onRetry={referrals.reload} />}
        <Field label="Referred by">
          <select className="input" value={f.referredById} onChange={(event) => {
            const source = referralSources.find((item) => item.id === event.target.value)
            setF((state) => ({ ...state, referredById: event.target.value, referredByName: source?.name || '', referredRelation: '', referredPatientId: '' }))
          }}>
            <option value="">Select</option>
            {referralSources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
          </select>
        </Field>
        <div className="flex gap-2">
          <input className="input" value={referralDraft} onChange={(event) => setReferralDraft(event.target.value)} maxLength={120} placeholder="Add a referral source" onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              addReferral()
            }
          }} />
          <button type="button" className="btn-outline btn-sm" disabled={!referralDraft.trim() || addingReferral} onClick={addReferral}><Plus size={14} /> Add new</button>
        </div>
        {f.referredByName?.toLowerCase() === 'family' && <FamilyReferralFields patientId={id} referringId={f.referredPatientId} relation={f.referredRelation}
          onChange={(patch) => setF((s) => ({ ...s, ...patch }))} />}
        <Field label="Phone *"><input className="input" value={f.primaryPhone} onChange={set('primaryPhone')} inputMode="tel" required maxLength={20} /></Field>
        <Field label="Second phone"><input className="input" value={f.secondaryPhone} onChange={set('secondaryPhone')} inputMode="tel" maxLength={20} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} maxLength={120} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Blood group">
            <select className="input" value={f.bloodGroup} onChange={set('bloodGroup')}>
              <option value="">Unknown</option>
              {BLOOD.map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Language"><input className="input" value={f.languagePreference} onChange={set('languagePreference')} maxLength={40} /></Field>
        </div>
        <Field label="Street"><input className="input" value={f.street} onChange={set('street')} maxLength={120} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Area"><input className="input" value={f.locality} onChange={set('locality')} maxLength={120} /></Field>
          <Field label="City"><input className="input" value={f.city} onChange={set('city')} maxLength={80} /></Field>
        </div>
        <Field label="Pincode"><input className="input" value={f.pincode} onChange={set('pincode')} inputMode="numeric" maxLength={10} /></Field>

        <ChipInput label="Allergies" value={f.allergies} onChange={setList('allergies')} placeholder="e.g. Penicillin" />
        <ChipInput label="Past diseases" value={f.pastDiseases} onChange={setList('pastDiseases')} placeholder="e.g. Diabetes" />
        <ChipInput label="Medical history" value={f.medicalHistory} onChange={setList('medicalHistory')} placeholder="e.g. Hypertension" />
        <BaselineVitalsFields value={f.baselineVitals} onChange={setList('baselineVitals')} />
        {groups.error && !groups.data && <Retry message={groups.error} onRetry={groups.reload} />}
        <PatientCatalogChips label="Groups" listKey="patient-groups" clinicId={groupClinicId} items={groups.data?.items} selected={f.groups} onChange={setList('groups')} />
        <Field label="Medicines taken now"><textarea className="input" rows={2} maxLength={1000} value={f.previousMedicineIntake} onChange={set('previousMedicineIntake')} /></Field>
        <Field label="Other history"><textarea className="input" rows={2} maxLength={1000} value={f.otherHistory} onChange={set('otherHistory')} /></Field>
        <Field label="General notes"><textarea className="input" rows={2} maxLength={2000} value={f.generalNotes} onChange={set('generalNotes')} /></Field>
        <div className="flex gap-2">{onCancel && <button type="button" className="btn-outline" disabled={busy} onClick={onCancel}>Cancel</button>}
          <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button></div>
      </form>
    </>
  )
}
