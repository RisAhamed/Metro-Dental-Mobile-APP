import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Phone, Plus, Search, Tag } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Empty, Retry } from './kit'

export default function Patients() {
  const { clinicScope } = useClinic()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') || '')
  const group = params.get('group') || ''
  const query = params.get('search') || ''
  useEffect(() => { setSearch(query) }, [query])
  const groups = useApi('/api/clinic/lists/patient-groups', { clinicId: clinicScope || undefined })
  const patients = useApi('/api/clinic/patients', { search: query, group: group || undefined, clinicId: clinicScope || undefined })
  const selectGroup = (id) => setParams({ ...(query ? { search: query } : {}), ...(id ? { group: id } : {}) })
  const submit = (event) => {
    event.preventDefault()
    setParams({ ...(search.trim() ? { search: search.trim() } : {}), ...(group ? { group } : {}) })
  }
  return <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
    <aside className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm lg:sticky lg:top-20 lg:w-64 lg:shrink-0">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Groups</h2><Link className="text-sm text-blue-600" to="/clinic/lists">Manage</Link></div>
      <div className="max-h-80 space-y-1 overflow-y-auto lg:max-h-[calc(100vh-180px)]">
        <button className={`w-full rounded-md px-3 py-2 text-left text-sm ${!group ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`} onClick={() => selectGroup('')}>All Patients</button>
        {groups.error && <Retry message={groups.error} onRetry={groups.reload} />}
        {(groups.data?.items || []).map((item) => <button key={item.id} onClick={() => selectGroup(item.id)} className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${group === item.id ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`}><Tag size={14} />{item.name}</button>)}
      </div>
    </aside>
    <section className="min-w-0 flex-1">
      <form onSubmit={submit} className="mb-5 flex flex-wrap gap-2 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-40 flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400" /><input className="input rounded-md !pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, patient ID, or phone..." /></div>
        <button className="btn-primary rounded-md">Search</button><Link className="btn-primary rounded-md !bg-green-600" to="/clinic/patients/new"><Plus size={16} /> New</Link>
      </form>
      {patients.loading ? <Spinner label="Loading patients..." /> : patients.error ? <Retry message={patients.error} onRetry={patients.reload} /> : !patients.data?.patients.length ? <Empty text="No patients found." /> : <>
        <p className="mb-2 text-xs text-gray-500">{patients.data.total.toLocaleString('en-IN')} patients</p>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{patients.data.patients.map((p) => <li key={p.patient_id}>
          <Link to={`/clinic/patients/${p.patient_id}`} className="block rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300">
            <div className="flex items-start justify-between gap-2"><span className="font-semibold">{p.name}</span><span className="rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-700">{p.gender}</span></div>
            <p className="mt-1 text-sm text-gray-500">{p.patient_id}</p><p className="mt-2 flex items-center gap-2 text-sm text-gray-600"><Phone size={15} />{p.primary_phone}</p>
          </Link>
        </li>)}</ul>
        {patients.data.total > patients.data.patients.length && <p className="mt-3 text-sm text-gray-500">Showing {patients.data.patients.length} results. Search to narrow the list.</p>}
      </>}
    </section>
  </div>
}
