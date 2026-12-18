import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { PageHeader, Retry } from './kit'
import { useClinic } from './ClinicContext'

const groups = [
  ['General doctors', ['general_doctor_base_daily_pay', 'general_doctor_daily_work_hours', 'general_doctor_daily_revenue_target',
    'general_doctor_monthly_revenue_target', 'general_doctor_monthly_target_cap']],
  ['Assistant doctors', ['assistant_monthly_base_pay', 'assistant_daily_work_hours']],
  ['Receptionists', ['receptionist_monthly_base_pay', 'receptionist_daily_work_hours', 'receptionist_overtime_rate', 'receptionist_weekly_bonus']],
  ['Incentives and working days', ['working_days_per_month', 'referral_incentive_amount', 'weekly_attendance_bonus_amount']],
]
const label = (key) => key.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())

function SettingsForm({ clinicId, current, reload }) {
  const initial = Object.fromEntries(groups.flatMap(([, keys]) => keys.map((key) => [key, String(current[key] ?? '')])))
  const [saved, setSaved] = useState(initial)
  const [form, setForm] = useState(initial)
  const [hours, setHours] = useState(current.working_hours || { start: '09:00', end: '20:00' })
  const [savedHours, setSavedHours] = useState(hours)
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    const changes = Object.fromEntries(Object.entries(form).filter(([k, v]) => v !== saved[k]))
    if (hours.start !== savedHours.start || hours.end !== savedHours.end) changes.working_hours = hours
    if (!Object.keys(changes).length) return toast('No changes to save')
    setBusy(true)
    try {
      await api.put('/api/clinic/operations/settings/' + encodeURIComponent(clinicId), changes)
      setSaved({ ...form }); setSavedHours({ ...hours }); reload(); toast.success('Settings saved')
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <form className="max-w-3xl space-y-4" onSubmit={save}>
    <section className="card p-4"><h2 className="mb-3 font-semibold">Clinic working hours</h2>
      <div className="grid grid-cols-2 gap-3">{['start', 'end'].map((key) => <label key={key} className="text-sm">{label(key)}
        <input type="time" required className="input" value={hours[key] || ''} onChange={(e) => setHours((h) => ({ ...h, [key]: e.target.value }))} /></label>)}</div>
    </section>
    {groups.map(([title, keys]) => <section key={title} className="card p-4"><h2 className="mb-3 font-semibold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">{keys.map((key) => <label key={key} className="text-sm">{label(key)}
        <input className="input" type="number" min="0" step="any" required={form[key] !== ''} value={form[key]}
          onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} /></label>)}</div>
    </section>)}
    <button className="btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save settings'}</button>
  </form>
}

export default function SettingsWorkspace() {
  const { clinicId, clinics } = useClinic()
  const [selected, setSelected] = useState(clinicId)
  const state = useApi('/api/clinic/operations/settings', { clinicId: selected }, { enabled: Boolean(selected) })
  const current = state.data?.settings.find((s) => s.clinic_id === selected)
  return <>
    <PageHeader title="Clinic settings" />
    <label className="mb-4 block max-w-sm text-sm">Clinic<select className="input" value={selected} onChange={(e) => setSelected(e.target.value)}>
      {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
    </select></label>
    <div className="mb-4 flex flex-wrap gap-3 text-sm text-blue-700">
      <Link to="/clinic/lists">Extensible lists</Link><Link to="/clinic/operations/inventory">Inventory</Link>
      <Link to="/clinic/operations/vendors">Vendors</Link><Link to="/clinic/operations/purchase-orders">Purchase orders</Link>
    </div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading settings..." /> :
      <SettingsForm key={selected} clinicId={selected} current={current || {}} reload={state.reload} />}
  </>
}
