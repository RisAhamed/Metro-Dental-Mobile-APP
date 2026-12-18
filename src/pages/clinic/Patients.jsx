import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Phone, Plus, Search, Tag } from 'lucide-react'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Empty, Retry } from './kit'
import SectionPagination from './SectionPagination'
import PatientGroupManager from './PatientGroupManager'

export default function Patients() {
  const { clinicScope, clinics } = useClinic()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') || '')
  const [groupPage, setGroupPage] = useState(1)
  const [manageGroups, setManageGroups] = useState(false)
  const group = params.get('group') || ''
  const groupClinic = params.get('groupClinic') || ''
  const directoryClinic = params.get('patientClinic') || ''
  const query = params.get('search') || ''
  const page = Math.max(0, Math.min(333333, parseInt(params.get('page') || '0', 10) || 0))
  useEffect(() => { setSearch(query) }, [query])
  useEffect(() => {
    if (search.trim() === query) return
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(params)
      if (search.trim()) next.set('search', search.trim())
      else next.delete('search')
      next.delete('page')
      setParams(next, { replace: true })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, query, params, setParams])
  useEffect(() => { setGroupPage(1) }, [clinicScope])
  const groups = useApi('/api/clinic/lists/patient-groups', { clinicId: clinicScope || undefined, page: groupPage })
  const allPatients = useApi('/api/clinic/patients', { clinicId: directoryClinic || undefined, limit: 1 })
  const patients = useApi('/api/clinic/patients', { search: query, group: group || undefined, groupClinic: group ? groupClinic || undefined : undefined, clinicId: directoryClinic || undefined, limit: 30, offset: page * 30 })
  const changePage = (next) => {
    const nextParams = new URLSearchParams(params)
    if (next) nextParams.set('page', String(next))
    else nextParams.delete('page')
    setParams(nextParams)
  }
  const selectGroup = (item) => setParams({ ...(search.trim() ? { search: search.trim() } : {}), ...(directoryClinic ? { patientClinic: directoryClinic } : {}), ...(item ? { group: item.name, ...(item.clinicId ? { groupClinic: item.clinicId } : {}) } : {}) })
  const selectDirectoryClinic = (value) => {
    const next = new URLSearchParams(params)
    if (value) next.set('patientClinic', value)
    else next.delete('patientClinic')
    next.delete('page')
    setParams(next)
  }
  const submit = (event) => {
    event.preventDefault()
    setParams({ ...(search.trim() ? { search: search.trim() } : {}), ...(group ? { group } : {}), ...(groupClinic ? { groupClinic } : {}), ...(directoryClinic ? { patientClinic: directoryClinic } : {}) })
  }
  return <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
    <aside className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm lg:sticky lg:top-20 lg:w-64 lg:shrink-0">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Groups</h2><button className="text-sm text-blue-600" onClick={() => setManageGroups(true)}>Manage</button></div>
      <div className="flex gap-1 overflow-x-auto lg:max-h-[calc(100vh-180px)] lg:flex-col lg:overflow-y-auto">
        <button className={`shrink-0 rounded-md px-3 py-2 text-left text-sm lg:w-full ${!group ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`} onClick={() => selectGroup(null)}>All Patients ({allPatients.data?.total ?? '…'})</button>
        {groups.error && <Retry message={groups.error} onRetry={groups.reload} />}
        {(groups.data?.items || []).map((item) => <button key={item.id} onClick={() => selectGroup(item)} className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm lg:w-full ${group === item.name && (!groupClinic || groupClinic === item.clinicId) ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`}><Tag size={14} />{item.name} <span className="text-xs text-gray-500">({item.patientCount ?? 0})</span></button>)}
      </div>
      {!groups.loading && !groups.error && <SectionPagination page={groupPage} hasMore={groups.data?.hasMore} onPage={setGroupPage} label="Patient group pages" />}
    </aside>
    <section className="min-w-0 flex-1">
      <label className="mb-3 flex flex-wrap items-center gap-2 text-sm text-gray-600">Patient clinic
        <select className="input !w-auto" value={directoryClinic} onChange={(e) => selectDirectoryClinic(e.target.value)}>
          <option value="">All clinics</option>
          {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}
        </select>
      </label>
      <form onSubmit={submit} className="mb-5 flex flex-wrap gap-2 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-40 flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400" /><input className="input rounded-md !pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, patient ID, or phone..." /></div>
        <button className="btn-primary rounded-md">Search</button><Link className="btn-primary rounded-md !bg-green-600" to="/clinic/patients/new"><Plus size={16} /> New</Link>
      </form>
      {patients.loading ? <Spinner label="Loading patients..." /> : patients.error ? <Retry message={patients.error} onRetry={patients.reload} /> : !patients.data?.patients.length ? <Empty text="No patients found." /> : <>
        <p className="mb-2 text-xs text-gray-500">{patients.data.total.toLocaleString('en-IN')} patients</p>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{patients.data.patients.map((p) => <li key={p.patient_id}>
          <Link to={`/clinic/patients/${p.patient_id}`} className="block rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300">
            <div className="flex items-start justify-between gap-2"><span className="font-semibold">{p.name}</span><span className="rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-700">{p.gender}</span></div>
            <p className="mt-1 text-sm text-gray-500">{p.patient_id}</p>{!!p.groups?.length && <div className="mt-2 flex flex-wrap gap-1">{p.groups.slice(0, 2).map((g) => <span key={g} className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">{g}</span>)}{p.groups.length > 2 && <span className="text-xs text-gray-500">+{p.groups.length - 2}</span>}</div>}<p className="mt-2 flex items-center gap-2 text-sm text-gray-600"><Phone size={15} />{p.primary_phone}</p>
          </Link>
        </li>)}</ul>
        {patients.data.total > 30 && <div className="mt-4 flex items-center justify-between gap-2">
          <button className="btn-outline btn-sm" disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</button>
          <span className="text-sm text-gray-500">Page {page + 1}</span>
          <button className="btn-outline btn-sm" disabled={(page + 1) * 30 >= patients.data.total} onClick={() => changePage(page + 1)}>Next</button>
        </div>}
      </>}
    </section>
    {manageGroups && <PatientGroupManager clinics={clinics} initialClinic={clinicScope || clinics[0]?.clinicId} onClose={() => setManageGroups(false)} onChanged={() => { groups.reload(); patients.reload(); if (group) selectGroup(null) }} />}
  </div>
}
