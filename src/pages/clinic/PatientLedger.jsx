import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { Empty, Retry, dateIST } from './kit'
import DocumentActions from './DocumentActions'
import { saveExport } from '../../lib/saveExport'
import toast from 'react-hot-toast'

const money = (value) => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const columns = ['Date', 'Reference', 'Details', 'Type', 'Invoiced', 'Paid', 'Balance']
const cells = (r) => [dateIST(r.date), r.invoice_number || r.payment_id,
  r.kind === 'Invoice' ? 'Invoice' : [r.mode, r.notes].filter(Boolean).join(' · ').replaceAll('_', ' '),
  r.kind, r.kind === 'Invoice' ? Number(r.grand_total) : '', r.kind === 'Payment' ? Number(r.amount) : '', r.running_balance]

async function exportCsv(rows) {
  const escape = (value) => {
    let s = String(value ?? '')
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(s)) s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  const blob = new Blob(['\ufeff', [columns, ...rows.map(cells)].map((r) => r.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  try { await saveExport(blob, 'patient-ledger.csv') }
  catch { toast.error('CSV export failed') }
}

async function exportExcel(rows) {
  try {
    const { default: ExcelJS } = await import('exceljs')
    const book = new ExcelJS.Workbook()
    const sheet = book.addWorksheet('Ledger')
    sheet.addRow(columns)
    sheet.getRow(1).font = { bold: true }
    for (const row of rows) sheet.addRow(cells(row))
    sheet.columns.forEach((column) => { column.width = 20 })
    const buffer = await book.xlsx.writeBuffer()
    await saveExport(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'patient-ledger.xlsx')
  } catch { toast.error('Excel export failed') }
}

export default function PatientLedger({ patientId, paymentsOnly = false }) {
  const [filter, setFilter] = useState('All')
  const { data, loading, error, reload } = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/sections/ledger')
  const entries = data?.records || []
  const invoiced = entries.filter((r) => r.kind === 'Invoice').reduce((s, r) => s + Number(r.grand_total || 0), 0)
  const paid = entries.filter((r) => r.kind === 'Payment').reduce((s, r) => s + Number(r.amount || 0), 0)
  const rows = entries.filter((r) => paymentsOnly ? r.kind === 'Payment' : filter === 'All' || r.kind === filter)
  const table = <table className="w-full text-left text-sm">
    <thead><tr>{columns.map((c) => <th key={c} className="p-2">{c}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.invoice_id || r.payment_id} className="border-t border-gray-200">
      {cells(r).map((v, i) => <td key={i} className="p-2">{i >= 4 && v !== '' ? money(v) : v}</td>)}
    </tr>)}</tbody>
  </table>
  return <>
    <h2 className="mb-4 text-lg font-semibold">{paymentsOnly ? 'Payments' : 'Ledger'}</h2>
    {error ? <Retry message={error} onRetry={reload} /> : loading ? <Spinner label="Loading ledger..." /> : <>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">{[['Total invoiced', invoiced], ['Total paid', paid], ['Balance due', invoiced - paid]].map(([label, value]) =>
        <div key={label} className="card p-3"><p className="text-sm text-gray-500">{label}</p><strong>{money(value)}</strong></div>)}</div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {!paymentsOnly && ['All', 'Invoice', 'Payment'].map((f) => <button key={f} className={filter === f ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setFilter(f)}>{f}</button>)}
        <button className="btn-outline btn-sm" disabled={!rows.length} onClick={() => exportCsv(rows)}>Export CSV</button>
        <button className="btn-outline btn-sm" disabled={!rows.length} onClick={() => exportExcel(rows)}>Export Excel</button>
        <DocumentActions filename={paymentsOnly ? 'patient-payments' : 'patient-ledger'} label="Download PDF"><h1>Metro Dental Clinic</h1><h2>{paymentsOnly ? 'Payments' : 'Patient ledger'}</h2><p>Patient {patientId}</p>{table}</DocumentActions>
      </div>
      {!rows.length ? <Empty text="No transactions found." /> : <div className="overflow-x-auto">{table}</div>}
      {!paymentsOnly && <Link className="mt-3 inline-block text-blue-700" to={`/clinic/patients/${patientId}?tab=invoices`}>Open invoices</Link>}
    </>}
  </>
}
