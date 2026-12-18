import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, X } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi, useDebounced } from '../../lib/useApi'
import { applyClinicalOption } from '../../lib/clinicalNoteOptions'

const sections = [
  ['chiefComplaints', 'Chief complaints', 'complaint'], ['observations', 'Observations', 'observation'],
  ['diagnoses', 'Diagnoses', 'diagnosis'], ['investigations', 'Investigations', 'investigation'],
]

function GrowingTextarea({ value, onChange, onFocus, label, autoFocus }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const resize = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    resize()
    let width = element.parentElement.clientWidth
    const observer = new ResizeObserver(() => {
      const next = element.parentElement?.clientWidth
      if (next !== width) { width = next; resize() }
    })
    observer.observe(element.parentElement)
    return () => observer.disconnect()
  }, [value])
  return <textarea ref={ref} autoFocus={autoFocus} className="input min-h-10 flex-1 resize-none overflow-hidden" aria-label={label} rows={1} maxLength={200} value={value} onFocus={onFocus} onChange={onChange} />
}

function LookupPanel({ section, clinicId, onSelect, onClose }) {
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const q = useDebounced(search.trim(), 250)
  const state = useApi('/api/clinic/note-lookups', { category: section[2], search: q })
  const add = async () => {
    if (!draft.trim()) return
    setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/note-lookups', { category: section[2], name: draft.trim(), clinicId })
      onSelect(data.lookup.name || draft.trim())
      setDraft(''); state.reload()
    } catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <aside className="flex min-h-0 flex-col rounded-lg border border-gray-200 bg-white" aria-label={section[1] + ' options'}>
    <div className="flex items-center justify-between border-b p-3"><div><strong>{section[1]}</strong><p className="text-xs text-gray-500">Select or add new</p></div>
      <button type="button" aria-label="Close options" onClick={onClose}><X size={18} /></button></div>
    <div className="p-3"><input className="input" aria-label="Search options" placeholder="Search options..." value={search} onChange={(e) => setSearch(e.target.value)} /></div>
    <div className="min-h-24 flex-1 overflow-y-auto px-3" style={{ maxHeight: '45dvh' }}>
      {state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : state.loading ? <p className="text-sm">Loading...</p> :
        !state.data?.lookups.length ? <p className="text-sm text-gray-500">No options found.</p> : state.data.lookups.map((item) =>
          <button type="button" className="block w-full border-b px-2 py-2 text-left text-sm hover:bg-blue-50" key={item.id} onClick={() => onSelect(item.name)}>{item.name}</button>)}
    </div>
    <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); add() }}>
      <input className="input min-w-0" aria-label="New lookup option" placeholder="Add new item..." maxLength={120} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button className="btn-primary btn-sm" disabled={busy || !draft.trim()}>Add</button>
    </form>
  </aside>
}

export default function ClinicalNoteFields({ values, onChange, clinicId, notes, onNotesChange }) {
  const [active, setActive] = useState(null)
  const [mobilePanel, setMobilePanel] = useState(false)
  const [focusTarget, setFocusTarget] = useState('')
  const [focusedRow, setFocusedRow] = useState(null)
  const dialog = useRef(null)
  useEffect(() => {
    if (!mobilePanel || !dialog.current) return
    const previous = document.activeElement
    const panel = dialog.current
    panel.querySelector('button')?.focus()
    const handleKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobilePanel(false); return }
      if (event.key !== 'Tab') return
      const elements = [...panel.querySelectorAll('button:not([disabled]), input:not([disabled])')]
      if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements.at(-1)?.focus() }
      else if (!event.shiftKey && document.activeElement === elements.at(-1)) { event.preventDefault(); elements[0]?.focus() }
    }
    panel.addEventListener('keydown', handleKey)
    return () => { panel.removeEventListener('keydown', handleKey); if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [mobilePanel])
  const update = (key, items) => onChange(key, items)
  const choose = (name) => {
    if (!active || !name) return
    update(active, applyClinicalOption(values[active], name, focusedRow?.key === active ? focusedRow.index : null))
    setFocusedRow(null)
    setMobilePanel(false)
  }
  const section = sections.find(([key]) => key === active)
  const panel = section && <LookupPanel key={active} section={section} clinicId={clinicId} onSelect={choose} onClose={() => { setActive(null); setMobilePanel(false) }} />
  return <div className="clinical-fields-container"><div className={'clinical-fields-layout ' + (active ? 'has-options' : '')}>
    <div className="space-y-4">{sections.map(([key, label, category]) => {
      const items = values[key]?.length ? values[key] : ['']
      return <section key={key} className="space-y-2"><div className="flex items-center justify-between gap-2"><h3 className="font-medium">{label}</h3>
        <button type="button" className="clinical-browse-options text-sm text-blue-700" onClick={() => { setActive(key); setMobilePanel(true) }}>Browse options</button></div>
        {items.map((value, i) => <div className="flex items-start gap-2" key={i}>
          <GrowingTextarea label={label + ' ' + (i + 1)} value={value} autoFocus={focusTarget === `${key}-${i}`}
            onFocus={() => { setActive(key); setFocusedRow({ key, index: i }); setFocusTarget('') }} onChange={(e) => update(key, items.map((v, j) => i === j ? e.target.value : v))} />
          {items.length > 1 && <button type="button" aria-label={'Remove ' + label + ' ' + (i + 1)} onClick={() => update(key, items.filter((_, j) => j !== i))}><X size={16} /></button>}
        </div>)}
        <button type="button" className="inline-flex items-center gap-1 text-sm text-blue-700" onClick={() => { setActive(key); setFocusTarget(`${key}-${items.length}`); update(key, [...items, '']) }}><Plus size={15} /> Add {category}</button>
      </section>
    })}
      {onNotesChange && <label className="block"><span className="label">Notes</span>
        <textarea className="input" rows={3} maxLength={30000} value={notes || ''} onFocus={() => { setActive(null); setMobilePanel(false) }} onChange={(event) => onNotesChange(event.target.value)} />
      </label>}
    </div>
    {active && !mobilePanel && <div className="clinical-options-sidebar">{panel}</div>}
    {mobilePanel && createPortal(<div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={() => setMobilePanel(false)}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="Clinical note options" className="w-full" onClick={(e) => e.stopPropagation()}>{panel}</div></div>, document.body)}
  </div></div>
}
