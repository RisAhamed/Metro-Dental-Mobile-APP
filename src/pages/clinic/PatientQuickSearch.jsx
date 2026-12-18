import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Hash, Phone, Search, User } from 'lucide-react'
import api from '../../lib/api'

export default function PatientQuickSearch({ onNavigate, autoFocus }) {
  const navigate = useNavigate()
  const wrapper = useRef(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('idle')
  const [active, setActive] = useState(-1)

  useEffect(() => {
    const close = (event) => { if (!wrapper.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  useEffect(() => {
    const search = query.trim()
    const controller = new AbortController()
    setResults([])
    setActive(-1)
    if (search.length < 2) {
      setStatus('idle')
      setOpen(false)
      return () => controller.abort()
    }
    setStatus('loading')
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get('/api/clinic/patient-search', {
          params: { search },
          signal: controller.signal,
        })
        if (!controller.signal.aborted) { setResults(data.patients || []); setStatus('ready') }
      } catch {
        if (!controller.signal.aborted) setStatus('error')
      }
    }, 300)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query])

  const go = (path) => { setOpen(false); setQuery(''); navigate(path); onNavigate() }
  const select = (patient) => go('/clinic/patients/' + encodeURIComponent(patient.patient_id))
  const submit = (event) => {
    event.preventDefault()
    if (open && active >= 0 && results[active]) select(results[active])
    else if (query.trim()) go('/clinic/patients?search=' + encodeURIComponent(query.trim()))
  }
  const keydown = (event) => {
    if (event.key === 'Escape') { setOpen(false); setActive(-1); event.stopPropagation(); return }
    if (!results.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    setOpen(true)
    setActive((index) => event.key === 'ArrowDown' ? (index + 1) % results.length : (index <= 0 ? results.length - 1 : index - 1))
  }
  const expanded = open && query.trim().length >= 2
  return <form ref={wrapper} onSubmit={submit} className="relative w-full">
    <Search size={16} className="pointer-events-none absolute left-3 top-2.5 text-gray-400" />
    <input autoFocus={autoFocus} value={query} maxLength={60} onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
      onFocus={() => setOpen(true)} onKeyDown={keydown} role="combobox" aria-label="Search patients"
      aria-expanded={expanded} aria-controls="clinic-patient-search-results" aria-autocomplete="list"
      aria-activedescendant={expanded && active >= 0 ? 'clinic-patient-result-' + active : undefined}
      className="w-full rounded-md border border-gray-200 bg-gray-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-400"
      placeholder="Search patients (Name, ID, Phone, Practo ID)..." />
    {expanded && <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
      <div id="clinic-patient-search-results" role="listbox" aria-label="Patient search results" className="max-h-80 overflow-y-auto">
        {status === 'loading' && <p role="status" className="p-4 text-sm text-gray-500">Searching…</p>}
        {status === 'error' && <p role="alert" className="p-4 text-sm text-red-700">Search failed. Try again or press Enter to open the patient list.</p>}
        {status === 'ready' && !results.length && <p className="p-4 text-sm text-gray-500">No patients found.</p>}
        {results.map((patient, index) => <button key={patient.patient_id} type="button" role="option" tabIndex={-1}
          id={'clinic-patient-result-' + index} aria-selected={active === index} onClick={() => select(patient)}
          className={`block w-full border-b border-gray-100 px-4 py-2 text-left text-sm ${active === index ? 'bg-blue-50' : 'hover:bg-blue-50'}`}>
          <span className="flex items-center justify-between gap-2 font-medium"><span className="flex items-center gap-2"><User size={14} />{patient.name}</span><span className="text-xs text-gray-500">{patient.patient_id}</span></span>
          <span className="mt-1 flex flex-wrap gap-3 text-xs text-gray-500">
            {patient.primary_phone && <span className="flex items-center gap-1"><Phone size={12} />{patient.primary_phone}</span>}
            {patient.practo_patient_id && <span className="flex items-center gap-1"><Hash size={12} />{patient.practo_patient_id}</span>}
          </span>
        </button>)}
      </div>
      <button type="button" onClick={() => go('/clinic/patients?search=' + encodeURIComponent(query.trim()))} className="w-full px-4 py-2 text-left text-sm text-blue-700 hover:bg-blue-50">Search patient list</button>
    </div>}
  </form>
}
