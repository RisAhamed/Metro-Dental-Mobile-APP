import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { useClinic } from './ClinicContext'
import { useApi } from '../../lib/useApi'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, PageHeader, Retry } from './kit'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
const fields = {
  GENERAL_DOCTOR: [['gd_accumulated_salary', 'Base salary'], ['gd_sunday_earning', 'Sunday earnings'], ['gd_referral_incentives_total', 'Referral incentives'], ['gd_monthly_target_bonus', 'Target bonus']],
  ASSISTANT_DOCTOR: [['ad_regular_earning', 'Regular earnings'], ['ad_sunday_earning', 'Sunday earnings'], ['ad_weekly_bonuses_total', 'Weekly bonuses'], ['ad_sunday_task_incentives_total', 'Sunday task incentives']],
  RECEPTIONIST: [['rc_regular_earning', 'Regular earnings'], ['rc_overtime_earning', 'Overtime'], ['rc_weekly_bonuses_total', 'Weekly bonuses']],
}
const totals = { GENERAL_DOCTOR: 'gd_total_final_salary', ASSISTANT_DOCTOR: 'ad_total_final_salary', RECEPTIONIST: 'rc_total_final_salary' }
fields.CLINIC_ADMIN = fields.GENERAL_DOCTOR
totals.CLINIC_ADMIN = totals.GENERAL_DOCTOR

export default function PayrollWorkspace() {
  const { clinicScope, clinicId, clinics } = useClinic()
  const { isSuperAdmin } = useAuth()
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [daily, setDaily] = useState(false)
  const [incentive, setIncentive] = useState(false)
  const [busy, setBusy] = useState(false)
  const generate = async () => {
    if (!window.confirm('Generate draft payroll for the selected clinic and period? Existing drafts will be recalculated.')) return
    setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/payroll/generate', { clinicId, month, year })
      toast.success('Generated ' + data.count + ' drafts from ' + data.dailyEntryCount + ' daily entries')
      state.reload()
    } catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const state = useApi('/api/clinic/operations/payroll', { clinicId: clinicScope || undefined, month, year })
  const exportCsv = () => {
    const rows = [['Name', 'Role', 'Clinic', 'Status', 'Final salary'], ...(state.data?.records || []).map((r) => [r.user_name, r.user_role, r.clinic_id, r.status, r[totals[r.user_role]] || 0])]
    const csv = rows.map((row) => row.map((v) => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'payroll-' + year + '-' + month + '.csv'; a.click(); URL.revokeObjectURL(url)
  }
  return <>
    <PageHeader title={isSuperAdmin ? 'Payroll' : 'My payroll'} action={isSuperAdmin && <div className="flex flex-wrap gap-2"><button className="btn-outline btn-sm" onClick={() => setDaily(true)}>Calculate day</button><button className="btn-outline btn-sm" onClick={() => setIncentive(true)}>Add incentive</button><button className="btn-primary btn-sm" disabled={busy || !clinicScope} onClick={generate}>Generate drafts</button><button className="btn-outline btn-sm" onClick={exportCsv}>Export CSV</button></div>} />
    <div className="mb-4 flex gap-3"><select className="input max-w-40" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en', { month: 'long' })}</option>)}</select>
      <input className="input max-w-28" type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} /></div>
    {isSuperAdmin && !clinicScope && <p className="mb-3 text-sm text-amber-700">Select one clinic to generate payroll.</p>}
    {daily && <DailyForm clinicId={clinicId} clinics={clinics} onClose={() => setDaily(false)} />}
    {incentive && <IncentiveForm clinicId={clinicId} clinics={clinics} onClose={() => setIncentive(false)} />}
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading payroll..." /> : !state.data?.records.length ? <Empty text="No generated payroll for this period." /> :
      <div className="space-y-3">{state.data.records.map((r) => <article key={r.payroll_id} className="card p-4">
        <div className="flex justify-between"><strong>{r.user_name}</strong><Badge>{r.status}</Badge></div>
        <p className="text-sm text-gray-500">{r.user_role} · {r.clinic_id}</p>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">{(fields[r.user_role] || []).map(([key, label]) => <div key={key} className="flex justify-between gap-4 text-sm"><dt>{label}</dt><dd>{money(r[key])}</dd></div>)}</dl>
        <p className="mt-3 font-semibold">Final salary {money(r[totals[r.user_role]])}</p>
      </article>)}</div>}
  </>
}

function DailyForm({ clinicId, clinics, onClose }) {
  const staff = useApi('/api/clinic/staff')
  const [clinic, setClinic] = useState(clinicId)
  const [userId, setUserId] = useState('')
  const [date, setDate] = useState(today)
  const [revenue, setRevenue] = useState('0')
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/payroll/calculate-day', { clinicId: clinic, userId, date, dailyRevenue: revenue })
      toast.success('Daily earning ' + money(data.dailyEarning)); onClose()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Calculate daily payroll" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block">Clinic<select className="input" value={clinic} onChange={(e) => { setClinic(e.target.value); setUserId('') }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>
    <label className="block">Staff<select className="input" required value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Select staff</option>{(staff.data?.staff || []).filter((s) => s.isActive && s.primaryClinicId === clinic).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.role}</option>)}</select></label>
    <label className="block">Date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
    <label className="block">Daily revenue for doctor<input className="input" type="number" min="0" step=".01" value={revenue} onChange={(e) => setRevenue(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy}>Calculate and save</button>
  </form></Modal>
}

function IncentiveForm({ clinicId, clinics, onClose }) {
  const staff = useApi('/api/clinic/staff')
  const [clinic, setClinic] = useState(clinicId), [userId, setUserId] = useState('')
  const [type, setType] = useState('REFERRAL_1500'), [amount, setAmount] = useState('')
  const [date, setDate] = useState(today), [description, setDescription] = useState(''), [busy, setBusy] = useState(false)
  const roles = { REFERRAL_1500: ['GENERAL_DOCTOR', 'CLINIC_ADMIN'], WEEKLY_ATTENDANCE_500: ['ASSISTANT_DOCTOR'],
    SUNDAY_TASK: ['ASSISTANT_DOCTOR'], RC_WEEKLY_BONUS: ['RECEPTIONIST'] }
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/payroll/incentives', { clinicId: clinic, userId, type, amount, date, description }); toast.success('Incentive recorded'); onClose() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Record payroll incentive" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block">Clinic<select className="input" value={clinic} onChange={(e) => { setClinic(e.target.value); setUserId('') }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>
    <label className="block">Type<select className="input" value={type} onChange={(e) => { setType(e.target.value); setUserId('') }}>{Object.keys(roles).map((t) => <option key={t}>{t}</option>)}</select></label>
    <label className="block">Staff<select className="input" required value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Select staff</option>{(staff.data?.staff || []).filter((s) => s.isActive && s.primaryClinicId === clinic && roles[type].includes(s.role)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="block">Date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
    <label className="block">Amount<input className="input" type="number" min=".01" step=".01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
    <label className="block">Description<input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy}>Record incentive</button>
  </form></Modal>
}
