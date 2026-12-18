import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Banknote, Calendar, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, FlaskConical, Package, ShoppingCart, UserPlus, Users } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { useClinic } from './ClinicContext'
import { addDays, todayIST, Retry } from './kit'
import { Spinner } from '../../components/ui'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
const time = (date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(date))
const icons = [Users, UserPlus, Activity, Banknote, FlaskConical, Package]
const cardColors = ['bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-emerald-500', 'bg-yellow-500', 'bg-orange-500']
const activityTypes = {
  PATIENT_CHECKIN: [CheckCircle2, 'text-blue-600'],
  APPOINTMENT_COMPLETED: [Calendar, 'text-indigo-600'],
  PAYMENT_RECORDED: [CreditCard, 'text-green-600'],
  LAB_ORDER_SENT: [FlaskConical, 'text-yellow-600'],
  LAB_STAGE_COMPLETED: [Activity, 'text-teal-600'],
  PURCHASE_ORDER_PLACED: [ShoppingCart, 'text-orange-600'],
}
export default function AdminDashboard() {
  const { clinicScope, clinicName } = useClinic()
  const [date, setDate] = useState(todayIST())
  const state = useApi('/api/clinic/admin-dashboard', { date, clinicId: clinicScope || undefined })
  const d = state.data
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Admin Dashboard</h1>
      <div className="flex items-center gap-2"><button aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={18} /></button>
        <input type="date" className="input rounded-md" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight size={18} /></button>
        <button className="btn-outline btn-sm" onClick={() => setDate(todayIST())}>Today</button></div></div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : !d ? <Spinner label="Loading dashboard..." /> : <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">{[
        ['Patients seen', d.seen, '/clinic/appointments?date=' + date], ['New registrations', d.registrations, '/clinic/patients'],
        ['Walk-ins', d.walk_ins, '/clinic/appointments?date=' + date], ['Revenue', money(d.inflows.total), '/clinic/operations/reports'],
        ['Lab orders', d.lab_orders, '/clinic/operations/lab-orders'], ['Purchase orders', d.purchase_orders, '/clinic/operations/purchase-orders'],
      ].map(([label, value, to], index) => { const Icon = icons[index]; return <Link key={label} to={to} className="card p-4"><div className="flex items-center justify-between gap-2"><p className="text-sm text-gray-500">{label}</p><span className={`rounded-full p-2 text-white ${cardColors[index]}`}><Icon size={18} /></span></div><p className="mt-2 text-2xl font-bold">{value}</p></Link> })}</div>
      <div className="grid gap-5 lg:grid-cols-[minmax(250px,1fr)_2fr]">
        <section className="card space-y-3 p-5"><h2 className="font-semibold">Expense Overview · {clinicScope ? clinicName() : 'All clinics'}</h2>
          <p className="text-sm font-medium">Inflows</p>
          {[['Cash', d.inflows.cash], ['GPay/Paytm', d.inflows.gpay], ['Card', d.inflows.card], ['Other', d.inflows.other], ['Total', d.inflows.total]].map(([label, value]) => <div key={label} className="flex justify-between text-sm"><span>{label}</span><span>{money(value)}</span></div>)}
          <p className="pt-2 text-sm font-medium">Outflows</p>
          {[['Lab payments', d.outflows.lab], ['Vendor payments', d.outflows.vendor], ['Total', d.outflows.total]].map(([label, value]) => <div key={label} className="flex justify-between text-sm"><span>{label}</span><span>{money(value)}</span></div>)}
          <div className={`flex justify-between border-t pt-3 font-semibold ${d.net < 0 ? 'text-red-700' : 'text-green-700'}`}><span>Net</span><span>{money(d.net)}</span></div>
        </section>
        <section className="card p-5"><h2 className="mb-4 font-semibold">Activity Feed · {date}</h2>
          {d.activity.length ? <div className="max-h-96 space-y-1 overflow-y-auto">{d.activity.map((log) => {
            const [Icon, tone] = activityTypes[log.type] || [Activity, 'text-gray-500']
            return <div className="flex items-start gap-3 rounded-md p-2 hover:bg-gray-50" key={log.log_id}>
              <Icon size={17} className={`mt-1 shrink-0 ${tone}`}/>
              <div className="min-w-0"><p className="text-sm">{log.metadata?.patientId ? <Link className="text-blue-700 hover:underline" to={'/clinic/patients/' + encodeURIComponent(log.metadata.patientId)}>{log.message}</Link> : log.message}</p>
              <p className="text-xs text-gray-500">{[log.user_name || 'Staff', clinicName(log.clinic_id), log.created_at && time(log.created_at)].filter(Boolean).join(' / ')}</p></div>
            </div>
          })}</div> : <p className="text-sm text-gray-500">No activity for this date.</p>}
        </section>
      </div>
    </>}
  </div>
}
