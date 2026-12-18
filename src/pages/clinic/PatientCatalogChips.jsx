import { useEffect, useState } from 'react'
import { useApi, useDebounced } from '../../lib/useApi'
import SectionPagination from './SectionPagination'
import { Retry } from './kit'
import toast from 'react-hot-toast'
import { Plus, X } from 'lucide-react'
import api, { errorMessage } from '../../lib/api'

export default function PatientCatalogChips({ label, listKey, clinicId, selected, onChange }) {
  const [created, setCreated] = useState([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const term = useDebounced(search.trim(), 300)
  useEffect(() => { setCreated([]); setSearch(''); setPage(1) }, [clinicId, listKey])
  const catalog = useApi('/api/clinic/lists/' + listKey, { clinicId, page, search: term })
  const items = catalog.data?.items || []
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const options = [...items, ...created.filter((item) => !items.some((option) => option.name === item.name))]

  const toggle = (name) => {
    onChange(selected.includes(name) ? selected.filter((item) => item !== name) : [...selected, name])
  }

  const add = async () => {
    const name = draft.trim()
    if (!name || busy) return
    const existing = options.find((item) => item.name.toLowerCase() === name.toLowerCase())
    if (existing) {
      if (!selected.includes(existing.name)) onChange([...selected, existing.name])
      setDraft('')
      return
    }

    setBusy(true)
    try {
      const { data } = await api.post(`/api/clinic/lists/${listKey}`, { name, clinicId })
      setCreated((current) => [...current, data])
      onChange([...selected, data.name])
      setDraft('')
      toast.success(`${label} added`)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <span className="label">{label}</span>
      <input className="input mb-2" aria-label={'Search ' + label.toLowerCase()} placeholder={'Search ' + label.toLowerCase()} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
      {catalog.error && <Retry message={catalog.error} onRetry={catalog.reload} />}
      <div className="mb-2 flex flex-wrap gap-2">
        {selected.map((name) => (
          <button key={name} type="button" aria-pressed onClick={() => toggle(name)} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-sm text-primary">
            {name}<X size={14} />
          </button>
        ))}
        {options.filter((item) => !selected.includes(item.name)).map((item) => (
          <button key={item.id} type="button" aria-pressed={false} onClick={() => toggle(item.name)} className="rounded-full bg-secondary px-3 py-1.5 text-sm text-ink-700">
            {item.name}
          </button>
        ))}
      </div>
      {!catalog.loading && !catalog.error && <SectionPagination page={page} hasMore={catalog.data?.hasMore} onPage={setPage} label={label + ' pages'} />}
      <div className="flex gap-2">
        <input className="input" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            add()
          }
        }} maxLength={120} placeholder={`Add ${label.toLowerCase()}`} />
        <button type="button" className="btn-outline btn-sm" disabled={!draft.trim() || busy} onClick={add}>
          <Plus size={14} /> Add
        </button>
      </div>
    </div>
  )
}
