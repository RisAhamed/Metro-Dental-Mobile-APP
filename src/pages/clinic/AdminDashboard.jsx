import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { useClinic } from './ClinicContext'
import { addDays, todayIST, Retry } from './kit'
import { Spinner } from '../../components/ui'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
export default function AdminDashboard() {
  const { clinicScope } = useClinic()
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
        ['Patients seen', d.seen, '/clinic/appointments'], ['New registrations', d.registrations, '/clinic/patients'],
        ['Walk-ins', d.walk_ins, '/clinic/appointments'], ['Revenue', money(d.inflows.total), '/clinic/operations/reports'],
        ['Lab orders', d.lab_orders, '/clinic/operations/lab-orders'], ['Purchase orders', d.purchase_orders, '/clinic/operations/inventory'],
      ].map(([label, value, to]) => <Link key={label} to={to} className="card p-4"><p className="text-sm text-gray-500">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p></Link>)}</div>
      <div className="grid gap-5 lg:grid-cols-[minmax(250px,1fr)_2fr]">
        <section className="card space-y-3 p-5"><h2 className="font-semibold">Expense Overview</h2>
          <p className="text-sm font-medium">Inflows</p>
          {[['Cash', d.inflows.cash], ['GPay/Paytm', d.inflows.gpay], ['Card', d.inflows.card], ['Other', d.inflows.other], ['Total', d.inflows.total]].map(([label, value]) => <div key={label} className="flex justify-between text-sm"><span>{label}</span><span>{money(value)}</span></div>)}
          <p className="pt-2 text-sm font-medium">Outflows</p>
          {[['Lab payments', d.outflows.lab], ['Vendor payments', d.outflows.vendor], ['Total', d.outflows.total]].map(([label, value]) => <div key={label} className="flex justify-between text-sm"><span>{label}</span><span>{money(value)}</span></div>)}
          <div className="flex justify-between border-t pt-3 font-semibold text-green-700"><span>Net</span><span>{money(d.net)}</span></div>
        </section>
        <section className="card p-5"><h2 className="mb-4 font-semibold">Activity Feed · {date}</h2>
          {d.activity.length ? d.activity.map((log) => <div className="border-b py-3 text-sm" key={log.log_id}><p>{log.message}</p><p className="text-xs text-gray-500">{log.user_name}</p></div>) : <p className="text-sm text-gray-500">No activity for this date.</p>}
        </section>
      </div>
    </>}
  </div>
}
