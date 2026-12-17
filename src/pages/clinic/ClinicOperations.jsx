import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, Package, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Badge, Empty, PageHeader, Retry } from './kit'
import LabWorkspace from './LabWorkspace'
import InventoryWorkspace from './InventoryWorkspace'
import PayrollWorkspace from './PayrollWorkspace'
import PurchaseOrders from './PurchaseOrders'
import ReportsWorkspace from './ReportsWorkspace'

const MODULES = {
  overview: ['Operations overview', 'overview'],
  'treatment-plans': ['Treatment plans', 'treatment-plans'],
  invoices: ['Invoices and dues', 'invoices'],
  'lab-orders': ['Lab orders', 'lab-orders'],
  inventory: ['Inventory', 'inventory'],
  vendors: ['Vendors', 'vendors'],
  notifications: ['Notifications', 'notifications'],
  reports: ['Reports', 'reports'],
  settings: ['Clinic settings', 'settings'],
}

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const statusTone = (status) => ({ PAID: 'green', COMPLETED: 'green', DELIVERED: 'green', ACTIVE: 'blue', PENDING: 'amber', IN_PROGRESS: 'amber', CANCELLED: 'red' }[status] || 'gray')

function Table({ headers, rows, empty = 'No records found.' }) {
  if (!rows?.length) return <Empty text={empty} />
  return <div className="card overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-border bg-secondary text-xs uppercase tracking-wider text-ink-500"><tr>{headers.map((header) => <th key={header} className="px-4 py-3 font-medium">{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || row.plan_id || row.invoice_id || row.order_id || row.item_id || row.vendor_id || index} className="border-b border-border last:border-0">{row.cells.map((cell, cellIndex) => <td key={cellIndex} className="px-4 py-3 align-top">{cell}</td>)}</tr>)}</tbody></table></div>
}

function Overview({ clinicId }) {
  const state = useApi('/api/clinic/operations/overview', { clinicId })
  if (state.loading && !state.data) return <Spinner label="Loading operations..." />
  if (state.error && !state.data) return <Retry message={state.error} onRetry={state.reload} />
  const cards = [['Treatment plans', state.data.plans], ['Invoices', state.data.invoices], ['Lab orders', state.data.labOrders], ['Inventory items', state.data.inventoryItems], ['Vendors', state.data.vendors], ['Outstanding dues', money(state.data.outstanding)]]
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cards.map(([label, value]) => <div key={label} className="card p-4"><p className="text-xs uppercase tracking-wider text-ink-500">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></div>)}</div>
}

export default function ClinicOperations() {
  const { module = 'overview' } = useParams()
  if (module === 'reports') return <ReportsWorkspace />
  if (module === 'lab-orders') return <LabWorkspace />
  if (module === 'payroll') return <PayrollWorkspace />
  if (module === 'purchase-orders') return <PurchaseOrders />
  if (['inventory', 'vendors', 'purchases'].includes(module)) return <InventoryWorkspace key={module} module={module} />
  return <OperationsContent key={module} module={module} />
}

function OperationsContent({ module }) {
  const { clinicId, clinicScope } = useClinic()
  const [reportType, setReportType] = useState('revenue')
  const current = MODULES[module] || MODULES.overview
  const params = { clinicId: clinicScope || undefined, ...(module === 'reports' ? { type: reportType } : {}) }
  const state = useApi(`/api/clinic/operations/${current[1]}`, params, { enabled: module !== 'overview' && Boolean(clinicId) })
  const refresh = () => state.reload()

  const markRead = async (id) => {
    try { await api.put(`/api/clinic/operations/notifications/${id}/read`); refresh() } catch (error) { toast.error(errorMessage(error)) }
  }
  const consume = async (item) => {
    const quantity = window.prompt(`Consume quantity for ${item.name}`, '1')
    if (!quantity) return
    try { await api.post(`/api/clinic/operations/inventory/${item.item_id}/consume`, { quantity, clinicId }); toast.success('Stock updated'); refresh() } catch (error) { toast.error(errorMessage(error)) }
  }

  const body = module === 'overview' ? <Overview clinicId={clinicScope || undefined} /> : state.loading && !state.data ? <Spinner label="Loading module..." /> : state.error && !state.data ? <Retry message={state.error} onRetry={refresh} /> : (
    <>
      {module === 'treatment-plans' && <Table headers={['Patient', 'Title', 'Status', 'Total', 'Updated']} rows={state.data.plans.map((row) => ({ ...row, cells: [<Link className="text-primary" to={`/clinic/patients/${row.patient_id}`}>{row.patient_id}</Link>, row.title || 'Untitled plan', <Badge tone={statusTone(row.status)}>{row.status || 'DRAFT'}</Badge>, money(row.grand_total), new Date(row.updated_at || row.created_at).toLocaleDateString('en-IN')] }))} />}
      {module === 'invoices' && <Table headers={['Invoice', 'Patient', 'Date', 'Total', 'Paid', 'Status']} rows={state.data.invoices.map((row) => ({ ...row, cells: [row.invoice_number, <Link className="text-primary" to={`/clinic/patients/${row.patient_id}`}>{row.patient_name}</Link>, new Date(row.invoice_date).toLocaleDateString('en-IN'), money(row.grand_total), money(row.amount_paid), <Badge tone={statusTone(row.payment_status)}>{row.payment_status}</Badge>] }))} />}
      {module === 'lab-orders' && <Table headers={['Patient', 'Lab', 'Work', 'Date', 'Amount', 'Status']} rows={state.data.orders.map((row) => ({ ...row, cells: [<Link className="text-primary" to={`/clinic/patients/${row.patient_id}`}>{row.patient_name}</Link>, row.lab_name, row.work_description, new Date(row.order_date).toLocaleDateString('en-IN'), money(row.total_amount), <Badge tone={statusTone(row.status)}>{row.status}</Badge>] }))} />}
      {module === 'inventory' && <Table headers={['Item', 'Category', 'Stock', 'Reorder', 'Unit price', 'Action']} rows={state.data.items.map((row) => ({ ...row, cells: [row.name, row.category, <span className={row.reorder_level != null && row.quantity_in_stock <= row.reorder_level ? 'font-semibold text-red-700' : ''}>{row.quantity_in_stock} {row.unit}</span>, row.reorder_level ?? '—', money(row.unit_price), row.is_active ? <button className="btn-outline btn-sm" onClick={() => consume(row)}><Package size={14} /> Consume</button> : <Badge>Inactive</Badge>] }))} />}
      {module === 'vendors' && <Table headers={['Vendor', 'Contact', 'Phone', 'Email', 'Clinic', 'Status']} rows={state.data.vendors.map((row) => ({ ...row, cells: [row.name, row.contact_person || '—', row.phone || '—', row.email || '—', row.clinic_id, <Badge tone={row.is_active ? 'green' : 'gray'}>{row.is_active ? 'Active' : 'Inactive'}</Badge>] }))} />}
      {module === 'notifications' && <Table headers={['Notification', 'Message', 'Date', 'Status', 'Action']} rows={state.data.notifications.map((row) => ({ ...row, cells: [row.title, row.message, new Date(row.created_at).toLocaleString('en-IN'), <Badge tone={row.is_read ? 'gray' : 'blue'}>{row.is_read ? 'Read' : 'Unread'}</Badge>, !row.is_read && <button className="btn-outline btn-sm" onClick={() => markRead(row.notif_id)}><Check size={14} /> Mark read</button>] }))} />}
      {module === 'reports' && <><div className="mb-4 flex gap-2">{['revenue', 'patients', 'visits'].map((type) => <button key={type} className={`btn-sm rounded px-3 py-2 capitalize ${reportType === type ? 'bg-primary text-white' : 'bg-secondary text-ink-700'}`} onClick={() => setReportType(type)}>{type}</button>)}</div><Table headers={reportType === 'revenue' ? ['Clinic', 'Month', 'Invoices', 'Billed', 'Collected', 'Outstanding'] : ['Clinic', 'Total', 'Last 30 days']} rows={state.data.rows.map((row) => ({ cells: reportType === 'revenue' ? [row.clinic_id, new Date(row.month).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), row.invoices, money(row.billed), money(row.collected), money(row.outstanding)] : [row.clinic_id, reportType === 'patients' ? row.patients : row.visits, reportType === 'patients' ? row.new_patients : row.recent_visits] }))} /></>}
      {module === 'settings' && <SettingsPanel data={state.data.settings} clinicId={clinicId} onSaved={refresh} />}
    </>
  )

  const related = module === 'inventory' || module === 'vendors' ? ['inventory', 'vendors'] : []
  return <><PageHeader title={current[0]} action={<button className="btn-outline btn-sm" onClick={refresh}><RefreshCw size={14} /> Refresh</button>} />{related.length > 0 && <div className="mb-4 flex gap-2">{related.map((key) => <Link key={key} to={`/clinic/operations/${key}`} className={`rounded px-3 py-2 text-xs font-semibold ${module === key ? 'bg-primary text-white' : 'bg-secondary text-ink-700'}`}>{MODULES[key][0]}</Link>)}</div>}{body}</>
}

function SettingsPanel({ data, clinicId, onSaved }) {
  const current = data?.find((setting) => setting.clinic_id === clinicId) || data?.[0] || {}
  const keys = ['general_doctor_base_daily_pay', 'general_doctor_daily_work_hours', 'general_doctor_daily_revenue_target',
    'general_doctor_monthly_revenue_target', 'general_doctor_monthly_target_cap', 'assistant_monthly_base_pay',
    'assistant_daily_work_hours', 'receptionist_monthly_base_pay', 'receptionist_daily_work_hours', 'receptionist_overtime_rate',
    'receptionist_weekly_bonus', 'working_days_per_month', 'referral_incentive_amount', 'weekly_attendance_bonus_amount']
  const [form, setForm] = useState(Object.fromEntries(keys.map((key) => [key, current[key] ?? ''])))
  const save = async (event) => { event.preventDefault(); try { await api.put(`/api/clinic/operations/settings/${clinicId}`, form); toast.success('Settings saved'); onSaved() } catch (error) { toast.error(errorMessage(error)) } }
  return <form className="card max-w-2xl space-y-4 p-5" onSubmit={save}><p className="text-sm text-ink-500">Payroll and incentive settings for {clinicId}. Only clinic administrators can save changes.</p>{Object.entries(form).map(([key, value]) => <label key={key} className="block"><span className="label">{key.replaceAll('_', ' ')}</span><input className="input" type="number" min="0" step="0.01" value={value} onChange={(event) => setForm((old) => ({ ...old, [key]: event.target.value }))} /></label>)}<button className="btn-primary" type="submit">Save settings</button></form>
}
