import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { useClinic } from './ClinicContext'
import { useApi } from '../../lib/useApi'
import { saveExport } from '../../lib/saveExport'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, PageHeader, Retry } from './kit'
import ClinicPrint from './ClinicPrint'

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
const daysKey = { GENERAL_DOCTOR: 'gd_total_days_worked', CLINIC_ADMIN: 'gd_total_days_worked',
  ASSISTANT_DOCTOR: 'ad_total_days_worked', RECEPTIONIST: 'rc_total_days_worked' }

export default function PayrollWorkspace() {
  const { clinicScope, clinicId, clinics } = useClinic()
  const { isSuperAdmin } = useAuth()
  const [periodToday] = useState(today)
  const [month, setMonth] = useState(Number(periodToday.slice(5, 7)))
  const [year, setYear] = useState(Number(periodToday.slice(0, 4)))
  const [useRange, setUseRange] = useState(false)
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)
  const [daily, setDaily] = useState(false)
  const [incentive, setIncentive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(null)
  const generate = async () => {
    if (!window.confirm('Generate draft payroll for the selected clinic and period? Existing drafts will be recalculated.')) return
    setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/payroll/generate', { clinicId, ...(useRange ? { startDate, endDate } : { month, year }) })
      toast.success('Generated ' + data.count + ' drafts from ' + data.dailyEntryCount + ' daily entries')
      state.reload()
    } catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const state = useApi('/api/clinic/operations/payroll', { clinicId: clinicScope || undefined, ...(useRange ? { startDate, endDate } : { month, year }) },
    { enabled: !useRange || Boolean(startDate && endDate && startDate <= endDate) })
  const exportExcel = async () => {
    try {
      const { default: ExcelJS } = await import('exceljs')
      const book = new ExcelJS.Workbook()
      const sheet = book.addWorksheet('Payroll')
      sheet.columns = ['Name', 'Role', 'Clinic', 'Days worked', 'Base salary', 'Sunday / overtime pay', 'Referrals', 'Monthly bonus', 'Weekly bonus', 'Sunday tasks', 'Total salary', 'Status'].map((header) => ({ header, width: 22 }))
      for (const r of state.data?.records || []) {
        const gd = ['GENERAL_DOCTOR', 'CLINIC_ADMIN'].includes(r.user_role), rc = r.user_role === 'RECEPTIONIST'
        const prefix = gd ? 'gd' : rc ? 'rc' : 'ad'
        const base = gd ? r.gd_accumulated_salary : rc ? r.rc_regular_earning : r.ad_regular_earning
        const extra = gd ? r.gd_sunday_earning : rc ? r.rc_overtime_earning : r.ad_sunday_earning
        sheet.addRow([r.user_name, r.user_role, r.clinic_id, Number(r[prefix + '_total_days_worked'] || 0),
          Number(base || 0), Number(extra || 0), Number(gd ? r.gd_referral_incentives_total || 0 : 0),
          Number(gd ? r.gd_monthly_target_bonus || 0 : 0), Number(gd ? 0 : rc ? r.rc_weekly_bonuses_total || 0 : r.ad_weekly_bonuses_total || 0),
          Number(!gd && !rc ? r.ad_sunday_task_incentives_total || 0 : 0), Number(r[totals[r.user_role]] || 0), r.status])
      }
      sheet.getRow(1).font = { bold: true }
      const buffer = await book.xlsx.writeBuffer()
      await saveExport(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        'payroll-' + (useRange ? startDate + '-to-' + endDate : year + '-' + month) + '.xlsx')
    } catch { toast.error('Excel export failed') }
  }
  const exportCsv = async () => {
    const rows = [['Name', 'Role', 'Clinic', 'Status', 'Final salary'], ...(state.data?.records || []).map((r) => [r.user_name, r.user_role, r.clinic_id, r.status, r[totals[r.user_role]] || 0])]
    const csv = rows.map((row) => row.map((v) => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(',')).join('\n')
    try {
      await saveExport(new Blob([csv], { type: 'text/csv;charset=utf-8' }),
        'payroll-' + (useRange ? startDate + '-to-' + endDate : year + '-' + month) + '.csv')
    } catch { toast.error('CSV export failed') }
  }
  return <>
    <PageHeader title={isSuperAdmin ? 'Payroll' : 'My payroll'} action={isSuperAdmin && <div className="flex flex-wrap gap-2"><button className="btn-outline btn-sm" onClick={() => setDaily(true)}>Calculate day</button><button className="btn-outline btn-sm" onClick={() => setIncentive(true)}>Add incentive</button><button className="btn-primary btn-sm" disabled={busy || !clinicScope || (useRange && (!startDate || !endDate || startDate > endDate))} onClick={generate}>Generate drafts</button><button className="btn-outline btn-sm" disabled={!state.data?.records?.length} onClick={exportCsv}>Export CSV</button><button className="btn-outline btn-sm" disabled={!state.data?.records?.length} onClick={exportExcel}>Export Excel</button></div>} />
    <div className="mb-4 flex flex-wrap items-center gap-3">
      {isSuperAdmin && <label className="flex items-center gap-2"><input type="checkbox" checked={useRange} onChange={(e) => setUseRange(e.target.checked)} /> Custom date range</label>}
      {useRange ? <><input aria-label="Start date" className="input max-w-44" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /><input aria-label="End date" className="input max-w-44" type="date" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} /></> :
        <><select className="input max-w-40" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en', { month: 'long' })}</option>)}</select>
        <input className="input max-w-28" type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} /></>}
    </div>
    {isSuperAdmin && !clinicScope && <p className="mb-3 text-sm text-amber-700">Select one clinic to generate payroll.</p>}
    {daily && <DailyForm clinicId={clinicId} clinics={clinics} onClose={() => setDaily(false)} />}
    {incentive && <IncentiveForm clinicId={clinicId} clinics={clinics} onClose={() => setIncentive(false)} />}
    {selected && <Modal title="Payroll details" onClose={() => setSelected(null)}><PayrollBreakdown record={selected} /></Modal>}
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading payroll..." /> : !state.data?.records.length ? <Empty text="No generated payroll for this period." /> :
      <>
      <div className="hidden overflow-x-auto rounded-lg border border-gray-200 md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600"><tr>{['Staff', 'Role', 'Clinic', 'Days', 'Regular / base', 'Sunday / overtime', 'Total', 'Status', 'Details'].map((label) => <th key={label} className="whitespace-nowrap px-4 py-3">{label}</th>)}</tr></thead>
          <tbody>{state.data.records.map((r) => {
            const gd = ['GENERAL_DOCTOR', 'CLINIC_ADMIN'].includes(r.user_role)
            const rc = r.user_role === 'RECEPTIONIST'
            const base = gd ? r.gd_accumulated_salary : rc ? r.rc_regular_earning : r.ad_regular_earning
            const extra = gd ? r.gd_sunday_earning : rc ? r.rc_overtime_earning : r.ad_sunday_earning
            return <tr key={r.payroll_id} className="border-t border-gray-200">
              <td className="px-4 py-3 font-medium">{r.user_name}</td>
              <td className="px-4 py-3">{r.user_role}</td><td className="px-4 py-3">{r.clinic_id}</td>
              <td className="px-4 py-3">{r[daysKey[r.user_role]] ?? 0}</td>
              <td className="whitespace-nowrap px-4 py-3">{money(base)}</td>
              <td className="whitespace-nowrap px-4 py-3">{money(extra)}</td>
              <td className="whitespace-nowrap px-4 py-3 font-semibold">{money(r[totals[r.user_role]])}</td>
              <td className="px-4 py-3"><Badge>{r.status}</Badge></td>
              <td className="px-4 py-3"><button className="btn-outline btn-sm" onClick={() => setSelected(r)}>View</button></td>
            </tr>
          })}</tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">{state.data.records.map((r) => <article key={r.payroll_id} className="card p-4">
        <div className="flex justify-between"><strong>{r.user_name}</strong><Badge>{r.status}</Badge></div>
        <p className="text-sm text-gray-500">{r.user_role} · {r.clinic_id}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Days worked</p><strong>{r[daysKey[r.user_role]] ?? 0}</strong></div>
          <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Total salary</p><strong>{money(r[totals[r.user_role]])}</strong></div>
          {['GENERAL_DOCTOR', 'CLINIC_ADMIN'].includes(r.user_role) && <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Revenue</p><strong>{money(r.gd_total_monthly_revenue)}</strong></div>}
        </div>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">{(fields[r.user_role] || []).map(([key, label]) => <div key={key} className="flex justify-between gap-4 text-sm"><dt>{label}</dt><dd>{money(r[key])}</dd></div>)}</dl>
        <p className="mt-3 border-t pt-3 font-semibold">Final salary {money(r[totals[r.user_role]])}</p>
        <button className="btn-outline btn-sm mt-3" onClick={() => setSelected(r)}>View breakdown</button>
      </article>)}</div>
      </>}
  </>
}

function PayrollBreakdown({ record: r }) {
  const lines = fields[r.user_role] || []
  const total = money(r[totals[r.user_role]])
  const document = <div>
    <h2 className="text-xl font-semibold">{r.user_name}</h2>
    <p className="text-sm text-gray-600">{r.user_role} · {r.clinic_id} · {r.month}/{r.year}</p>
    <p className="my-3">Status {r.status} · Days worked {r[daysKey[r.user_role]] ?? 0}</p>
    <h3 className="font-semibold">Breakdown</h3>
    <dl className="space-y-2">{lines.map(([key, label]) => <div key={key} className="flex justify-between gap-4"><dt>{label}</dt><dd>{money(r[key])}</dd></div>)}</dl>
    <p className="mt-3 flex justify-between border-t pt-3 font-semibold"><span>Total salary</span><span>{total}</span></p>
  </div>
  return <div className="space-y-4">{document}<ClinicPrint label="Print / Save PDF">{document}</ClinicPrint></div>
}

function DailyForm({ clinicId, clinics, onClose }) {
  const staff = useApi('/api/clinic/staff')
  const [clinic, setClinic] = useState(clinicId)
  const [userId, setUserId] = useState('')
  const [date, setDate] = useState(today)
  const [revenue, setRevenue] = useState('0')
  const [busy, setBusy] = useState(false)
  const eligible = (staff.data?.staff || []).filter((s) => s.isActive && s.primaryClinicId === clinic && Object.hasOwn(daysKey, s.role))
  const doctor = eligible.some((s) => s.id === userId && ['GENERAL_DOCTOR', 'CLINIC_ADMIN'].includes(s.role))
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/payroll/calculate-day', { clinicId: clinic, userId, date, dailyRevenue: revenue })
      toast.success('Daily earning ' + money(data.dailyEarning)); onClose()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Calculate daily payroll" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block">Clinic<select className="input" value={clinic} onChange={(e) => { setClinic(e.target.value); setUserId('') }}>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></label>
    <label className="block">Staff<select className="input" required value={userId} onChange={(e) => { setUserId(e.target.value); setRevenue('0') }}><option value="">{staff.loading ? 'Loading staff…' : 'Select staff'}</option>{eligible.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.role}</option>)}</select></label>
    {staff.error && <Retry message={staff.error} onRetry={staff.reload} />}
    {!staff.loading && !staff.error && !eligible.length && <p className="text-sm text-gray-600">No eligible staff in this clinic.</p>}
    <label className="block">Date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
    {doctor && <label className="block">Daily revenue for doctor<input className="input" type="number" min="0" step=".01" value={revenue} onChange={(e) => setRevenue(e.target.value)} /></label>}
    <button className="btn-primary" disabled={busy || !userId || Boolean(staff.error)}>Calculate and save</button>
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
