import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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
import { PrescriptionActions } from './PrescriptionDocument'
import { applyDrugSuggestion } from '../../lib/drugFrequency'

const blank = () => ({ drugName: '', strength: '', strengthUnit: 'mg', duration: '', durationUnit: 'day', morning: '', noon: '', night: '', beforeAfterFood: '', instruction: '' })
const fromServer = (m) => ({ ...blank(), ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v ?? ''])) })

function UnitSelect({ value, units, label, onChange }) {
  const options = value && !units.includes(value) ? [value, ...units] : units
  return <select className="input !w-20 shrink-0" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    {options.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
  </select>
}

/** Medicine name box that suggests drugs from the clinic's drug list. */
function DrugName({ value, clinicId, onChange, onPick }) {
  const q = useDebounced(value.trim(), 250)
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [opts, setOpts] = useState([])
  const [active, setActive] = useState(-1)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open || !q || q !== value.trim()) {
      setOpts([])
      setError('')
      return undefined
    }
    let off = false
    setError('')
    api.get('/api/clinic/drugs', { params: { search: q, clinicId } }).then((r) => !off && setOpts(r.data.drugs)).catch((e) => { if (!off) { setOpts([]); setError(errorMessage(e)) } })
    return () => {
      off = true
    }
  }, [q, open, clinicId, value])
  return (
    <div className="relative" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setActive(-1) } }}>
      <input className="input" role="combobox" aria-label="Medicine name" aria-autocomplete="list" aria-expanded={open && opts.length > 0}
        aria-controls={open && opts.length ? listId : undefined} aria-activedescendant={open && active >= 0 && opts[active] ? `${listId}-${active}` : undefined}
        placeholder="Medicine name *" value={value} maxLength={120} onFocus={() => setOpen(true)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); setOpts([]) }} onKeyDown={(e) => {
          if (e.key === 'Escape') { setOpen(false); setActive(-1) }
          if (open && opts.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setActive((i) => e.key === 'ArrowDown' ? (i + 1) % opts.length : (i <= 0 ? opts.length - 1 : i - 1)) }
          if (e.key === 'Enter' && open && opts[active]) { e.preventDefault(); onPick(opts[active]); setOpen(false); setActive(-1) }
        }} />
      {open && error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      {open && opts.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto border border-border bg-white shadow-soft">
          {opts.map((d, index) => (
            <li key={d.id} id={`${listId}-${index}`} role="option" aria-selected={active === index}>
              <button type="button" tabIndex={-1} className={`w-full p-2.5 text-left text-sm hover:bg-secondary ${active === index ? 'bg-secondary' : ''}`} onClick={() => { onPick(d); setOpen(false); setActive(-1) }}>{d.name}</button></li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LibraryDialog({ children, onClose }) {
  const panel = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    const root = panel.current
    const controls = () => [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')]
      .filter((el) => el.getClientRects().length)
    controls()[0]?.focus()
    const keydown = (event) => {
      if (event.target.closest('[role="dialog"]') !== root) return
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return }
      if (event.key !== 'Tab') return
      const items = controls()
      if (!items.length) { event.preventDefault(); return }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus() }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus() }
    }
    root.addEventListener('keydown', keydown)
    return () => { root.removeEventListener('keydown', keydown); previous?.focus?.() }
  }, [])
  return createPortal(<div ref={panel} role="dialog" aria-modal="true" aria-label="Drugs and templates" className="rx-library-overlay">
    <button type="button" className="btn-outline btn-sm mb-3" onClick={onClose}>Close library</button>{children}
  </div>, document.body)
}

export default function RxForm({ embeddedPatientId, embeddedRxId, onClose } = {}) {
  const route = useParams()
  const patientId = embeddedPatientId || route.patientId
  const rxId = embeddedRxId === 'new' ? undefined : embeddedRxId || route.rxId
  const isNew = !rxId
  const navigate = useNavigate()
  const { canClinical, role, user } = useAuth()
  const { clinicId, clinicName, clinics } = useClinic()
  const [selectedClinic, setSelectedClinic] = useState(clinicId)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const patient = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}`)
  const existing = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}/prescriptions/${encodeURIComponent(rxId || '')}`, {}, { enabled: !isNew })
  const [meds, setMeds] = useState([blank()])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [tplName, setTplName] = useState(null)
  const [tplDescription, setTplDescription] = useState('')
  const [libraryVersion, setLibraryVersion] = useState(0)
  const [instructionsOpen, setInstructionsOpen] = useState({})
  const [date, setDate] = useState(todayIST())
  const [doctorId, setDoctorId] = useState('')
  const [signature, setSignature] = useState(false)

  const rx = isNew ? null : existing.data?.prescriptions.find((r) => r.prescription_id === rxId)
  const recordClinic = rx?.clinic_id || selectedClinic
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

  const setMed = (i, k, v) => setMeds((s) => s.map((m, j) => (j === i ? { ...m, ...(['morning', 'noon', 'night'].includes(k) ? { legacyFrequency: '' } : {}), [k]: v } : m)))
  const pickDrug = (i, d) => {
    setMeds((s) => s.map((m, j) => j === i ? applyDrugSuggestion(m, d) : m))
  }
  const filled = meds.filter((m) => m.drugName.trim())

  const save = async () => {
    if (!filled.length) return toast.error('Add at least one medicine')
    if (filled.length !== meds.length) return toast.error('Enter a name for every medicine or remove the empty row')
    setBusy(true)
    try {
      const body = { medicines: filled, notes, clinicId: recordClinic, date: date + 'T12:00:00+05:30', doctorId: doctorId || user?.id,
        hasDigitalSignature: signature }
      if (isNew) await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/prescriptions`, body)
      else await api.put(`/api/clinic/prescriptions/${encodeURIComponent(rxId)}`, body)
      toast.success('Prescription saved')
      if (onClose) onClose(true)
      else navigate(`/clinic/patients/${patientId}?tab=rx`, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  const saveTemplate = async () => {
    try {
      await api.post('/api/clinic/prescription-templates', { name: tplName, description: tplDescription, medicines: filled, notes, clinicId: recordClinic })
      toast.success('Template saved')
      setLibraryVersion((v) => v + 1)
      setTplName(null)
      setTplDescription('')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const line = (m) => [m.drugName, [m.strength, m.strengthUnit].filter(Boolean).join(' '), m.legacyFrequency || ([m.morning, m.noon, m.night].some(Boolean) ? [m.morning || '0', m.noon || '0', m.night || '0'].join('-') : ''), m.beforeAfterFood, [m.duration, m.durationUnit].filter(Boolean).join(' '), m.instruction].filter(Boolean).join(' | ')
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
  const printPrescription = { prescription_id: rxId, patient_id: patientId, patient_name: p?.name,
    date: date + 'T12:00:00+05:30', doctor_name: (doctors.data || []).find((d) => d.id === doctorId)?.name || rx?.doctor_name || user?.name,
    medicines: filled, notes, has_digital_signature: signature }
  const library = canClinical && <PrescriptionLibrary key={libraryVersion} clinicId={recordClinic} role={role} userId={user?.id}
    onDrug={(d) => {
      const m = applyDrugSuggestion(blank(), d)
      setMeds((s) => s.length === 1 && !s[0].drugName ? [m] : [...s, m]); setLibraryOpen(false)
    }}
    onTemplate={(t) => {
      if (filled.length && !window.confirm('Replace the current medicines and notes with this template?')) return
      setMeds(t.medicines.map(fromServer)); setNotes(t.notes || ''); setLibraryOpen(false)
    }}
    onSaveTemplate={() => { setLibraryOpen(false); setTplName('') }} canSave={Boolean(filled.length)} />
  return (
    <>
      <div className="print:hidden">
        {onClose ? <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-xl font-semibold">{isNew ? 'New prescription' : `Edit ${rxId}`}</h2>
          <button type="button" className="btn-outline btn-sm" onClick={() => onClose(false)}>Back to prescriptions</button></div> :
          <PageHeader title={isNew ? 'New prescription' : rxId} back={`/clinic/patients/${patientId}?tab=rx`} />}
        {p && <p className="-mt-3 mb-3 text-sm text-ink-500">{p.name} · {p.patient_id}</p>}
        {!canClinical && <p className="mb-3 rounded bg-secondary p-3 text-xs text-ink-500">You can read prescriptions. Only doctors can change them.</p>}

        <div className="rx-form-container">
        {canClinical && <button type="button" className="rx-library-trigger btn-outline btn-sm" onClick={() => setLibraryOpen(true)}>Drugs &amp; templates</button>}
        <div className="rx-form-layout">
        {canClinical && !libraryOpen && <div className="rx-library-panel">{library}</div>}
        {libraryOpen && <LibraryDialog onClose={() => setLibraryOpen(false)}>{library}</LibraryDialog>}

        <div className="rx-form-main min-w-0">
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Clinic">{isNew && canClinical ? <select className="input" value={recordClinic} onChange={(event) => { setSelectedClinic(event.target.value); setDoctorId('') }}>
            {clinics.map((clinic) => <option key={clinic.clinicId} value={clinic.clinicId}>{clinic.name}</option>)}
          </select> : <p>{clinicName(recordClinic)}</p>}</Field>
          <Field label="Doctor">{canClinical ? <select className="input" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Current user</option>{(doctors.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select> : <p>{rx?.doctor_name || '—'}</p>}</Field>
          <Field label="Date"><input className="input" type="date" value={date} disabled={!canClinical} onChange={(e) => setDate(e.target.value)} required /></Field>
        </div>

        <fieldset disabled={!canClinical || busy} className="rx-editor mt-4">
          <div className="rx-table-heading" aria-hidden="true">{['Drug name', 'Strength', 'Duration', 'M', 'N', 'N', 'Food', ''].map((label, index) => <span key={index}>{label}</span>)}</div>
          {meds.map((m, i) => (
            <div key={i} className="rx-medicine-row">
              <div className="min-w-0"><DrugName value={m.drugName} clinicId={recordClinic} onChange={(v) => setMed(i, 'drugName', v)} onPick={(d) => pickDrug(i, d)} />
                {canClinical && <button type="button" className="text-xs text-blue-700" onClick={() => setInstructionsOpen((s) => ({ ...s, [i]: !(s[i] ?? Boolean(m.instruction)) }))}>
                  {(instructionsOpen[i] ?? Boolean(m.instruction)) ? 'Hide instruction' : '+ Add instruction'}</button>}
                {(instructionsOpen[i] ?? Boolean(m.instruction)) && <textarea className="input mt-1" rows={2} placeholder="Instruction (optional)" value={m.instruction} disabled={!canClinical} onChange={(e) => setMed(i, 'instruction', e.target.value)} maxLength={300} />}
              </div>
              <div className="rx-unit-field"><span>Strength</span><input className="input min-w-0" inputMode="decimal" aria-label="Strength" value={m.strength} onChange={(e) => setMed(i, 'strength', e.target.value)} maxLength={20} /><UnitSelect label="Strength unit" value={m.strengthUnit} units={['mg', 'ml', 'g', 'mcg']} onChange={(v) => setMed(i, 'strengthUnit', v)} /></div>
              <div className="rx-unit-field"><span>Duration</span><input className="input min-w-0" inputMode="decimal" aria-label="Duration" value={m.duration} onChange={(e) => setMed(i, 'duration', e.target.value)} maxLength={10} /><UnitSelect label="Duration unit" value={m.durationUnit} units={['day', 'week', 'month']} onChange={(v) => setMed(i, 'durationUnit', v)} /></div>
              <div className="rx-frequencies">
                {[['morning', 'Morning'], ['noon', 'Noon'], ['night', 'Night']].map(([k, label]) => (
                  <input key={k} type="number" min="0" step="any" className="input text-center" placeholder={label} aria-label={label} value={m[k]} onChange={(e) => setMed(i, k, e.target.value)} />
                ))}
              </div>
              <select className="input" aria-label="Food instructions" value={m.beforeAfterFood} onChange={(e) => setMed(i, 'beforeAfterFood', e.target.value)}>
                <option value="">Food: not specified</option>
                {[...new Set(['Before', 'After', 'With food', 'Before food', 'After food', ...(m.beforeAfterFood ? [m.beforeAfterFood] : [])])].map((food) => <option key={food}>{food}</option>)}
              </select>
              {meds.length > 1 && <button type="button" className="btn-ghost btn-sm" aria-label="Remove medicine" onClick={() => setMeds((s) => s.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
              {m.legacyFrequency && <div className="rx-row-extra"><Field label="Recorded frequency"><input className="input" value={m.legacyFrequency} maxLength={60} onChange={(e) => setMed(i, 'legacyFrequency', e.target.value)} /></Field></div>}
            </div>
          ))}
          {canClinical && <button type="button" className="btn-outline w-full" onClick={() => setMeds((s) => [...s, blank()])}><Plus size={14} /> Add medicine</button>}
          <Field label="Notes for the patient"><textarea className="input" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={signature} onChange={(e) => setSignature(e.target.checked)} /> Include digital signature indicator</label>
        </fieldset>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button className="btn-outline btn-sm" onClick={share}>Share</button>
          <PrescriptionActions prescription={printPrescription} patient={p} clinicName={clinicName(recordClinic)} />
          {canClinical && <button className="btn-outline btn-sm" disabled={!filled.length} onClick={() => setTplName('')}>Save template</button>}
        </div>
        {canClinical && <button className="btn-primary mt-3 w-full" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save prescription'}</button>}
        </div>
        </div>
        </div>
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
