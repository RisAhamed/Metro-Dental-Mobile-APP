import { useState } from 'react'
import toast from 'react-hot-toast'
import { useClinic } from './ClinicContext'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { Empty, PageHeader, Retry, todayIST } from './kit'

const REPORTS = {
  payroll: ['Payroll', ['user_name','user_role','clinic_id','days_worked','base_salary','sunday_or_overtime','referrals','bonus','sunday_task_incentives','total_salary','status']],
  attendance: ['Attendance', ['user_name','user_role','clinic_id','date_string','status','hours_worked']],
  'lab-cost': ['Lab costs', ['order_id','lab_name','patient_name','clinic_id','status','total_cost','paid','balance']],
  inventory: ['Inventory', ['name','category','unit','quantity_in_stock','reorder_level','unit_price','clinic_id']],
  revenue: ['Revenue', ['date','patient_name','amount','mode','recorded_by_name','running_total']],
  'patient-payments': ['Patient payments', ['date','patient_name','amount','mode','recorded_by_name','running_total']],
}
const label = (key) => key.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
function downloadCsv(type, columns, rows) {
  const cell = (v) => {
    let text = String(v ?? '')
    if (/^[\s]*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = "'" + text
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const csv = [columns.map(label), ...rows.map((r) => columns.map((k) => r[k]))].map((r) => r.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = type + '-report.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function downloadExcel(type, columns, rows) {
  try {
    const { default: ExcelJS } = await import('exceljs')
    const book = new ExcelJS.Workbook()
    const sheet = book.addWorksheet(type.slice(0, 31))
    sheet.columns = columns.map((key) => ({ header: label(key), key, width: 22 }))
    rows.forEach((row) => sheet.addRow(Object.fromEntries(columns.map((key) => [key, row[key] ?? '']))))
    sheet.getRow(1).font = { bold: true }
    const buffer = await book.xlsx.writeBuffer()
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const link = document.createElement('a')
    link.href = url
    link.download = type + '-report.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    toast.error('Excel export failed')
  }
}

export default function ReportsWorkspace() {
  const { clinicScope } = useClinic()
  const today = todayIST()
  const [form, setForm] = useState({ type: 'revenue', startDate: today.slice(0,8) + '01', endDate: today, month: Number(today.slice(5,7)), year: Number(today.slice(0,4)) })
  const [submitted, setSubmitted] = useState(null)
  const state = useApi('/api/clinic/operations/reports', { ...submitted, clinicId: clinicScope || undefined }, { enabled: Boolean(submitted) })
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }))
  const period = ['payroll','attendance','lab-cost'].includes(form.type)
  const dates = ['revenue','patient-payments'].includes(form.type)
  const columns = REPORTS[submitted?.type]?.[1] || []
  const rows = state.data?.rows || []
  return <>
    <PageHeader title="Reports" />
    <form className="card mb-4 flex flex-wrap items-end gap-3 p-4" onSubmit={(e) => { e.preventDefault(); setSubmitted({ ...form }) }}>
      <label className="text-sm">Report<select className="input" value={form.type} onChange={(e) => change('type', e.target.value)}>{Object.entries(REPORTS).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}</select></label>
      {period && <><label className="text-sm">Month<input className="input" type="number" required min="1" max="12" value={form.month} onChange={(e) => change('month', e.target.value)} /></label><label className="text-sm">Year<input className="input" type="number" required min="2000" max="2100" value={form.year} onChange={(e) => change('year', e.target.value)} /></label></>}
      {dates && <><label className="text-sm">From<input className="input" type="date" required value={form.startDate} onChange={(e) => change('startDate', e.target.value)} /></label><label className="text-sm">To<input className="input" type="date" required min={form.startDate} value={form.endDate} onChange={(e) => change('endDate', e.target.value)} /></label></>}
      <button className="btn-primary" type="submit">Generate report</button>
    </form>
    {submitted && (state.loading ? <Spinner label="Generating report..." /> : state.error ? <Retry message={state.error} onRetry={state.reload} /> : <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><strong>{REPORTS[submitted.type][0]} · {rows.length} rows</strong><div className="flex gap-2">
        <button className="btn-outline" onClick={() => downloadCsv(submitted.type, columns, rows)}>Export CSV</button>
        <button className="btn-primary" onClick={() => downloadExcel(submitted.type, columns, rows)}>Export Excel</button>
      </div></div>
      {!rows.length ? <Empty text="No records for this period." /> : <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{columns.map((k) => <th className="whitespace-nowrap border-b p-3" key={k}>{label(k)}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{columns.map((k) => <td className="border-b p-3" key={k}>{String(r[k] ?? '—')}</td>)}</tr>)}</tbody></table></div>}
    </>)}
  </>
}
