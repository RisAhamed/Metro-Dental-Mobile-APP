import { useState } from 'react'
import toast from 'react-hot-toast'
import { useClinic } from './ClinicContext'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { Empty, PageHeader, Retry, todayIST } from './kit'
import ClinicPrint from './ClinicPrint'
import { reportTotals } from '../../lib/reportPresentation'
import { saveExport } from '../../lib/saveExport'
import api, { errorMessage } from '../../lib/api'

const REPORTS = {
  payroll: ['Payroll', ['user_name','user_role','clinic_id','days_worked','base_salary','sunday_or_overtime','referrals','bonus','sunday_task_incentives','total_salary','status']],
  attendance: ['Attendance', ['user_name','user_role','clinic_id','date_string','status','hours_worked']],
  'lab-cost': ['Lab costs', ['order_id','lab_name','patient_name','clinic_id','status','total_cost','paid','balance']],
  inventory: ['Inventory', ['name','category','unit','quantity_in_stock','reorder_level','unit_price','clinic_id']],
  revenue: ['Revenue', ['date','patient_name','amount','mode','recorded_by_name','running_total']],
  'patient-payments': ['Patient payments', ['date','patient_name','amount','mode','recorded_by_name','running_total']],
}
const descriptions = {
  payroll: 'Monthly salaries, incentives and payroll status.',
  revenue: 'Payments received with a running total.',
  attendance: 'Staff attendance and hours for a month.',
  'lab-cost': 'Lab order costs, payments and balances for a month.',
  inventory: 'Current stock levels, reorder levels and prices.',
  'patient-payments': 'Patient payments with modes and running totals.',
}
const headers = { user_name: 'Name', user_role: 'Role', clinic_id: 'Clinic', sunday_or_overtime: 'Sunday / overtime pay',
  bonus: 'Bonus', sunday_task_incentives: 'Sunday task incentives', order_id: 'Order', lab_name: 'Lab',
  patient_name: 'Patient', quantity_in_stock: 'Stock', unit_price: 'Unit price', date_string: 'Date', recorded_by_name: 'Recorded by' }
const label = (key) => headers[key] || key.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const numericColumns = new Set(['days_worked','base_salary','sunday_or_overtime','referrals','bonus','sunday_task_incentives',
  'total_salary','hours_worked','total_cost','paid','balance','quantity_in_stock','reorder_level','unit_price','amount','running_total'])
async function downloadCsv(type, columns, rows) {
  const cell = (v) => {
    let text = String(v ?? '')
    if (/^[\s]*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = "'" + text
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const csv = [columns.map(label), ...rows.map((r) => columns.map((k) => r[k]))].map((r) => r.map(cell).join(',')).join('\r\n')
  try { await saveExport(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), type + '-report.csv') }
  catch { toast.error('CSV export failed') }
}

function reportPeriod(form) {
  if (['payroll', 'attendance', 'lab-cost'].includes(form.type)) return String(form.year) + '-' + String(form.month).padStart(2, '0')
  if (['revenue', 'patient-payments'].includes(form.type)) return form.startDate + ' to ' + form.endDate
  return 'Current stock'
}

async function downloadExcel(type, columns, rows, scope) {
  try {
    const { default: ExcelJS } = await import('exceljs')
    const book = new ExcelJS.Workbook()
    const sheet = book.addWorksheet(type.slice(0, 31))
    sheet.columns = columns.map((key) => ({ header: label(key), key, width: 22 }))
    rows.forEach((row) => sheet.addRow(Object.fromEntries(columns.map((key) => [key,
      numericColumns.has(key) && row[key] != null && Number.isFinite(Number(row[key])) ? Number(row[key]) : row[key] ?? '']))))
    sheet.getRow(1).font = { bold: true }
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } }
    const summary = book.addWorksheet('Summary')
    summary.addRow(['Report', REPORTS[type][0]])
    summary.addRow(['Clinic', scope?.clinicLabel || 'Both clinics'])
    summary.addRow(['Period', scope ? reportPeriod(scope) : ''])
    summary.addRow(['Measure', 'Total']).font = { bold: true }
    reportTotals(type, rows).forEach((entry) => summary.addRow(entry))
    summary.getColumn(1).width = 24
    summary.getColumn(2).width = 18
    const buffer = await book.xlsx.writeBuffer()
    await saveExport(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), type + '-report.xlsx')
  } catch {
    toast.error('Excel export failed')
  }
}

export default function ReportsWorkspace() {
  const { clinicScope, clinics } = useClinic()
  const today = todayIST()
  const [form, setForm] = useState({ type: 'payroll', clinicId: clinicScope || 'both', startDate: today.slice(0,8) + '01', endDate: today, month: Number(today.slice(5,7)), year: Number(today.slice(0,4)) })
  const [submitted, setSubmitted] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const downloadReport = async () => {
    setDownloading(true)
    try {
      const { data } = await api.get('/api/clinic/operations/reports', {
        params: { ...form, clinicId: form.clinicId === 'both' ? undefined : form.clinicId },
      })
      await downloadExcel(form.type, REPORTS[form.type][1], data.rows || [], { ...form, clinicLabel: form.clinicId === 'both' ? 'Both clinics' : clinics.find((c) => c.clinicId === form.clinicId)?.name })
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setDownloading(false) }
  }
  const state = useApi('/api/clinic/operations/reports', submitted ? { ...submitted, clinicId: submitted.clinicId === 'both' ? undefined : submitted.clinicId } : {}, { enabled: Boolean(submitted) })
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  const period = ['payroll','attendance','lab-cost'].includes(form.type)
  const dates = ['revenue','patient-payments'].includes(form.type)
  const columns = REPORTS[submitted?.type]?.[1] || []
  const rows = state.data?.rows || []
  return <>
    <PageHeader title="Reports" />
    <form className="card mb-4 max-w-2xl space-y-4 p-4" onSubmit={(e) => {
      e.preventDefault()
      if (e.nativeEvent.submitter?.value === 'download') { downloadReport(); return }
      if (JSON.stringify(submitted) === JSON.stringify(form)) state.reload()
      else setSubmitted({ ...form })
    }}>
      <label className="text-sm">Report<select className="input" value={form.type} onChange={(e) => change('type', e.target.value)}>{Object.entries(REPORTS).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="block text-sm">Clinic<select className="input" value={form.clinicId} onChange={(e) => change('clinicId', e.target.value)}>
        <option value="both">Both clinics</option>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
      </select></label>
      {period && <div className="grid grid-cols-2 gap-3"><label className="text-sm">Month<select className="input" value={form.month} onChange={(e) => change('month', e.target.value)}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2025, i, 1).toLocaleString('en-IN', { month: 'long' })}</option>)}
      </select></label><label className="text-sm">Year<input className="input" type="number" required min="2000" max="2100" value={form.year} onChange={(e) => change('year', e.target.value)} /></label></div>}
      {dates && <div className="grid grid-cols-2 gap-3"><label className="text-sm">From<input className="input" type="date" required value={form.startDate} onChange={(e) => change('startDate', e.target.value)} /></label><label className="text-sm">To<input className="input" type="date" required min={form.startDate} value={form.endDate} onChange={(e) => change('endDate', e.target.value)} /></label></div>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" type="submit" value="download" disabled={downloading}>{downloading ? 'Preparing…' : 'Generate & download Excel'}</button>
        <button className="btn-outline" type="submit" value="preview" disabled={downloading}>Preview report</button>
      </div>
    </form>
    <details open className="mb-4 max-w-2xl text-sm text-gray-600"><summary className="cursor-pointer font-medium">Available reports</summary>
      <ul className="list-disc space-y-1 pl-5">{Object.entries(REPORTS).map(([key, [name]]) => <li key={key}><strong>{name}</strong> — {descriptions[key]}</li>)}</ul>
    </details>
    {submitted && (state.loading ? <Spinner label="Generating report..." /> : state.error ? <Retry message={state.error} onRetry={state.reload} /> : <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><strong>{REPORTS[submitted.type][0]} · {submitted.clinicId === 'both' ? 'Both clinics' : clinics.find((c) => c.clinicId === submitted.clinicId)?.name} · {rows.length} rows</strong><div className="flex gap-2">
        <button className="btn-outline" onClick={() => downloadCsv(submitted.type, columns, rows)}>Export CSV</button>
        <button className="btn-primary" onClick={() => downloadExcel(submitted.type, columns, rows, { ...submitted, clinicLabel: submitted.clinicId === 'both' ? 'Both clinics' : clinics.find((c) => c.clinicId === submitted.clinicId)?.name })}>Export Excel</button>
        <ClinicPrint><h1>Metro Dental Clinic</h1><h2>{REPORTS[submitted.type][0]}</h2>
          <p>Clinic: {submitted.clinicId === 'both' ? 'Both clinics' : clinics.find((c) => c.clinicId === submitted.clinicId)?.name}</p>
          <p>Period: {reportPeriod(submitted)}</p>
          <p>{reportTotals(submitted.type, rows).map(([name, value]) => name + ': ' + value.toLocaleString('en-IN')).join(' | ')}</p>
          <table><thead><tr>{columns.map((k) => <th key={k}>{label(k)}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{columns.map((k) => <td key={k}>{String(r[k] ?? '')}</td>)}</tr>)}</tbody></table>
        </ClinicPrint>
      </div></div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Report totals">
        {reportTotals(submitted.type, rows).map(([name, value]) => <div key={name} className="card p-3">
          <p className="text-xs text-gray-500">{name}</p><strong>{value.toLocaleString('en-IN')}</strong>
        </div>)}
      </div>
      {!rows.length ? <Empty text="No records for this period." /> : <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{columns.map((k) => <th className="whitespace-nowrap border-b p-3" key={k}>{label(k)}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{columns.map((k) => <td className="border-b p-3" key={k}>{String(r[k] ?? '—')}</td>)}</tr>)}</tbody></table></div>}
    </>)}
  </>
}
