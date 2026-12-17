import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Field, PageHeader, Retry, dateIST, todayIST } from './kit'
import PrescriptionLibrary from './PrescriptionLibrary'

const blank = () => ({ drugName: '', strength: '', strengthUnit: 'mg', duration: '', durationUnit: 'days', morning: '', noon: '', night: '', beforeAfterFood: '', instruction: '' })
const fromServer = (m) => ({ ...blank(), ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v ?? ''])) })

/** Medicine name box that suggests drugs from the clinic's drug list. */
function DrugName({ value, onChange, onPick }) {
  const q = useDebounced(value.trim(), 250)
  const [open, setOpen] = useState(false)
  const [opts, setOpts] = useState([])
  useEffect(() => {
    if (!open || !q) {
      setOpts([])
      return undefined
    }
    let off = false
    api.get('/api/clinic/drugs', { params: { search: q } }).then((r) => !off && setOpts(r.data.drugs)).catch(() => {})
    return () => {
      off = true
    }
  }, [q, open])
  return (
    <div className="relative">
      <input className="input" placeholder="Medicine name *" value={value} maxLength={120} onFocus={() => setOpen(true)} onChange={(e) => { onChange(e.target.value); setOpen(true) }} />
      {open && opts.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto border border-border bg-white shadow-soft">
          {opts.map((d) => (
            <li key={d.id}><button type="button" className="w-full p-2.5 text-left text-sm hover:bg-secondary" onClick={() => { onPick(d); setOpen(false) }}>{d.name}</button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function RxForm() {
  const { patientId, rxId } = useParams()
  const isNew = !rxId
  const navigate = useNavigate()
  const { canClinical, role, user } = useAuth()
  const { clinicId, clinicName } = useClinic()
  const patient = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}`)
  const existing = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}/prescriptions`, {}, { enabled: !isNew })
  const [meds, setMeds] = useState([blank()])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [tplName, setTplName] = useState(null)
  const [tplDescription, setTplDescription] = useState('')
  const [date, setDate] = useState(todayIST())
  const [doctorId, setDoctorId] = useState('')
  const [signature, setSignature] = useState(false)

  const rx = isNew ? null : existing.data?.prescriptions.find((r) => r.prescription_id === rxId)
  const recordClinic = rx?.clinic_id || clinicId
  const doctors = useApi('/api/clinic/doctors', { clinicId: recordClinic }, { enabled: Boolean(recordClinic) && canClinical })
  useEffect(() => {
    if (!rx) return
    setMeds((rx.medicines || []).length ? rx.medicines.map(fromServer) : [blank()])
    setNotes(rx.notes || '')
    setDate(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date(rx.date)))
    setDoctorId(rx.doctor_id || '')
    setSignature(rx.has_digital_signature === true)
  }, [rx])

  if (!isNew && existing.loading && !existing.data) return <Spinner label="Loading prescription..." />
  if (!isNew && existing.error && !existing.data) return <Retry message={existing.error} onRetry={existing.reload} />
  if (!isNew && existing.data && !rx) return <Retry message="Prescription not found" />

  const setMed = (i, k, v) => setMeds((s) => s.map((m, j) => (j === i ? { ...m, [k]: v } : m)))
  const pickDrug = (i, d) => {
    const freq = /^(\d+)-(\d+)-(\d+)$/.exec(d.default_frequency || '')
    setMeds((s) => s.map((m, j) => (j !== i ? m : {
      ...m, drugName: d.name, strength: d.default_strength || m.strength, strengthUnit: d.default_strength_unit || m.strengthUnit,
      duration: d.default_duration || m.duration, durationUnit: d.default_duration_unit || m.durationUnit,
      ...(freq ? { morning: freq[1], noon: freq[2], night: freq[3] } : {}),
    })))
  }
  const filled = meds.filter((m) => m.drugName.trim())

  const save = async () => {
    if (!filled.length) return toast.error('Add at least one medicine')
    setBusy(true)
    try {
      const body = { medicines: filled, notes, clinicId: recordClinic, date: date + 'T12:00:00+05:30', doctorId: doctorId || user?.id,
        hasDigitalSignature: signature }
      if (isNew) await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/prescriptions`, body)
      else await api.put(`/api/clinic/prescriptions/${encodeURIComponent(rxId)}`, body)
      // new medicine names join the drug list so next time they are suggested
      filled.forEach((m) => api.post('/api/clinic/drugs', { name: m.drugName, defaultStrength: m.strength, defaultStrengthUnit: m.strengthUnit, defaultDuration: m.duration, defaultDurationUnit: m.durationUnit }).catch(() => {}))
      toast.success('Prescription saved')
      navigate(`/clinic/patients/${patientId}?tab=rx`, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  const saveTemplate = async () => {
    try {
      await api.post('/api/clinic/prescription-templates', { name: tplName, description: tplDescription, medicines: filled, notes, clinicId: recordClinic })
      toast.success('Template saved')
      setTplName(null)
      setTplDescription('')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const line = (m) => [m.drugName, [m.strength, m.strengthUnit].filter(Boolean).join(' '), [m.morning || '0', m.noon || '0', m.night || '0'].join('-'), m.beforeAfterFood, [m.duration, m.durationUnit].filter(Boolean).join(' '), m.instruction].filter(Boolean).join(' | ')
  const share = async () => {
    const p = patient.data
    const text = `Prescription ${rxId || ''}\nPatient: ${p?.name || ''}\nDate: ${dateIST(rx?.date || new Date().toISOString())}\n\n${filled.map((m, i) => `${i + 1}. ${line(m)}`).join('\n')}${notes ? `\n\n${notes}` : ''}`
    try {
      if (navigator.share) await navigator.share({ title: 'Prescription', text })
      else {
        await navigator.clipboard.writeText(text)
        toast.success('Copied to clipboard')
      }
    } catch { /* cancelled */ }
  }

  const p = patient.data
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={isNew ? 'New prescription' : rxId} back={`/clinic/patients/${patientId}?tab=rx`} />
        {p && <p className="-mt-3 mb-3 text-sm text-ink-500">{p.name} · {p.patient_id}</p>}
        {!canClinical && <p className="mb-3 rounded bg-secondary p-3 text-xs text-ink-500">You can read prescriptions. Only doctors can change them.</p>}

        {canClinical && <PrescriptionLibrary clinicId={recordClinic} role={role} userId={user?.id}
          onDrug={(d) => {
            const freq = /^(\d+)-(\d+)-(\d+)$/.exec(d.default_frequency || '')
            const m = { ...blank(), drugName: d.name, strength: d.default_strength || '', strengthUnit: d.default_strength_unit || 'mg',
              duration: d.default_duration || '', durationUnit: d.default_duration_unit || 'day',
              ...(freq ? { morning: freq[1], noon: freq[2], night: freq[3] } : {}) }
            setMeds((s) => s.length === 1 && !s[0].drugName ? [m] : [...s, m])
          }}
          onTemplate={(t) => {
            if (filled.length && !window.confirm('Replace the current medicines and notes with this template?')) return
            setMeds(t.medicines.map(fromServer)); setNotes(t.notes || '')
          }}
          onSaveTemplate={() => setTplName('')} canSave={Boolean(filled.length)} />}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Doctor">{canClinical ? <select className="input" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Current user</option>{(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select> : <p>{rx?.doctor_name || '—'}</p>}</Field>
          <Field label="Date"><input className="input" type="date" value={date} disabled={!canClinical} onChange={(e) => setDate(e.target.value)} required /></Field>
        </div>

        <fieldset disabled={!canClinical || busy} className="mt-4 space-y-3">
          {meds.map((m, i) => (
            <div key={i} className="card space-y-2.5 p-3.5">
              <div className="flex items-start gap-2">
                <div className="flex-1"><DrugName value={m.drugName} onChange={(v) => setMed(i, 'drugName', v)} onPick={(d) => pickDrug(i, d)} /></div>
                {meds.length > 1 && <button type="button" className="btn-ghost btn-sm" aria-label="Remove medicine" onClick={() => setMeds((s) => s.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex gap-1.5"><input className="input" placeholder="Strength" value={m.strength} onChange={(e) => setMed(i, 'strength', e.target.value)} maxLength={20} /><input className="input !w-20" aria-label="Unit" value={m.strengthUnit} onChange={(e) => setMed(i, 'strengthUnit', e.target.value)} maxLength={10} /></div>
                <div className="flex gap-1.5"><input className="input" placeholder="Duration" value={m.duration} onChange={(e) => setMed(i, 'duration', e.target.value)} maxLength={10} /><input className="input !w-20" aria-label="Unit" value={m.durationUnit} onChange={(e) => setMed(i, 'durationUnit', e.target.value)} maxLength={10} /></div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[['morning', 'Morning'], ['noon', 'Noon'], ['night', 'Night']].map(([k, label]) => (
                  <input key={k} className="input text-center" placeholder={label} aria-label={label} value={m[k]} onChange={(e) => setMed(i, k, e.target.value)} maxLength={5} />
                ))}
              </div>
              <select className="input" value={m.beforeAfterFood} onChange={(e) => setMed(i, 'beforeAfterFood', e.target.value)}>
                <option value="">Food: not specified</option><option>Before food</option><option>After food</option><option>With food</option>
              </select>
              <input className="input" placeholder="Instruction (optional)" value={m.instruction} onChange={(e) => setMed(i, 'instruction', e.target.value)} maxLength={300} />
            </div>
          ))}
          {canClinical && <button type="button" className="btn-outline w-full" onClick={() => setMeds((s) => [...s, blank()])}><Plus size={14} /> Add medicine</button>}
          <Field label="Notes for the patient"><textarea className="input" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={signature} onChange={(e) => setSignature(e.target.checked)} /> Include digital signature indicator</label>
        </fieldset>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button className="btn-outline btn-sm" onClick={share}>Share</button>
          <button className="btn-outline btn-sm" onClick={() => window.print()}>Print</button>
          {canClinical && <button className="btn-outline btn-sm" disabled={!filled.length} onClick={() => setTplName('')}>Save template</button>}
        </div>
        {canClinical && <button className="btn-primary mt-3 w-full" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save prescription'}</button>}
      </div>

      {/* what is printed */}
      <div className="hidden print:block">
        <h1 className="text-xl font-semibold">Metro Dental - {clinicName()}</h1>
        <p className="mt-2 text-sm">Patient: <b>{p?.name}</b> ({p?.patient_id}){p?.age ? `, ${p.age} y` : ''} · Date: {dateIST(rx?.date || new Date().toISOString())}</p>
        {rx?.doctor_name && <p className="text-sm">Doctor: {rx.doctor_name}</p>}
        <table className="mt-4 w-full border-collapse text-sm">
          <thead><tr className="border-b text-left"><th className="py-1">#</th><th>Medicine</th><th>Dose</th><th>M-N-N</th><th>Food</th><th>Days</th></tr></thead>
          <tbody>
            {filled.map((m, i) => (
              <tr key={i} className="border-b align-top">
                <td className="py-1">{i + 1}</td><td>{m.drugName}{m.instruction ? <div className="text-xs">{m.instruction}</div> : null}</td>
                <td>{[m.strength, m.strengthUnit].filter(Boolean).join(' ')}</td><td>{[m.morning || '0', m.noon || '0', m.night || '0'].join('-')}</td>
                <td>{m.beforeAfterFood}</td><td>{[m.duration, m.durationUnit].filter(Boolean).join(' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {notes && <p className="mt-4 whitespace-pre-wrap text-sm">{notes}</p>}
      </div>

      {tplName !== null && (
        <Modal title="Save as template" onClose={() => setTplName(null)}>
          <Field label="Template name"><input className="input" value={tplName} onChange={(e) => setTplName(e.target.value)} maxLength={80} placeholder="e.g. After extraction" /></Field>
          <Field label="Description"><textarea className="input" value={tplDescription} onChange={(e) => setTplDescription(e.target.value)} maxLength={200} /></Field>
          <button className="btn-primary mt-4 w-full" disabled={!tplName.trim()} onClick={saveTemplate}>Save template</button>
        </Modal>
      )}
    </>
  )
}
