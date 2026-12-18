import { useEffect, useState } from 'react'
import { useApi, useDebounced } from '../../lib/useApi'
import SectionPagination from './SectionPagination'

export default function InventoryItemSelect({ clinicId, value, onChange }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const term = useDebounced(search, 300)
  useEffect(() => { setPage(1); setSelected(null) }, [clinicId])
  const state = useApi('/api/clinic/operations/inventory', { clinicId, search: term, page, active: true })
  const items = (state.data?.items || []).filter((item) => item.is_active)
  const cached = items.find((item) => item.item_id === value) || (selected?.item_id === value ? selected : null)
  const detail = useApi('/api/clinic/operations/inventory/' + encodeURIComponent(value || '') + '/detail', { page: 1 }, { enabled: Boolean(value && !cached) })
  const current = cached || (detail.data?.item?.item_id === value ? detail.data.item : null)
  const options = current && !items.some((item) => item.item_id === value) ? [current, ...items] : items
  return <div className="space-y-2">
    <input className="input" aria-label="Search inventory items" placeholder="Search inventory items" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
    <select required aria-label="Inventory item" className="input" value={value} onChange={(e) => {
      const item = options.find((v) => v.item_id === e.target.value) || null
      setSelected(item); onChange(item)
    }}><option value="">Select item</option>{value && !current && <option value={value}>{value}</option>}
      {options.map((item) => <option key={item.item_id} value={item.item_id}>{item.name}</option>)}
    </select>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {!state.loading && !state.error && <SectionPagination page={page} hasMore={state.data?.hasMore} onPage={setPage} label="Inventory selector pages" />}
  </div>
}
