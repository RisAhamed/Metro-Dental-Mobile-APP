import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { DENTAL_TEETH } from '../../../shared/dental-teeth'

const teeth = DENTAL_TEETH

export default function DentalChart({ entries, onChange }) {
  const [dentition, setDentition] = useState('adult')
  const [selected, setSelected] = useState(0)
  const update = (i, key, value) => onChange(entries.map((entry, j) => j === i ? { ...entry, [key]: value } : entry))
  const add = (region = 'UPPER_JAW') => {
    onChange([...entries, { region, toothNumber: '', procedureDone: '', notes: '' }])
    setSelected(entries.length)
  }
  const toggle = (tooth, region) => {
    const current = entries[selected]
    if (!current || current.region !== region) {
      onChange([...entries, { region, toothNumber: String(tooth), procedureDone: '', notes: '' }])
      setSelected(entries.length)
      return
    }
    const values = (current.toothNumber || '').split(',').map((t) => t.trim()).filter(Boolean)
    const value = String(tooth)
    update(selected, 'toothNumber', (values.includes(value) ? values.filter((t) => t !== value) : [...values, value]).join(', '))
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Dental chart</h3>
        <div className="flex gap-2">
          <button type="button" className={dentition === 'adult' ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setDentition('adult')}>Adult</button>
          <button type="button" className={dentition === 'child' ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} onClick={() => setDentition('child')}>Child</button>
          <button type="button" className="btn-outline btn-sm" onClick={() => add()}><Plus size={14} /> Entry</button>
        </div>
      </div>
      <p className="text-xs text-ink-500">Select teeth to add them to the active entry for that jaw.</p>
      {teeth[dentition].map((row, jaw) => {
        const region = jaw === 0 ? 'UPPER_JAW' : 'LOWER_JAW'
        const active = entries[selected]?.region === region ? entries[selected] : null
        const values = (active?.toothNumber || '').split(',').map((t) => t.trim())
        return <div key={region}>
          <p className="mb-1 text-xs font-semibold">{jaw === 0 ? 'Upper jaw' : 'Lower jaw'}</p>
          <div className="grid grid-cols-8 gap-1 sm:grid-cols-[repeat(16,minmax(0,1fr))]">
            {row.map((tooth) => <button key={tooth} type="button" aria-pressed={values.includes(String(tooth))}
              className={values.includes(String(tooth)) ? 'btn-primary btn-sm px-1' : 'btn-outline btn-sm px-1'}
              onClick={() => toggle(tooth, region)}>{tooth}</button>)}
          </div>
        </div>
      })}
      {entries.map((entry, i) => <div key={i} className={'space-y-2 rounded-lg border p-3 ' + (selected === i ? 'border-primary' : 'border-border')}>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="btn-outline btn-sm" onClick={() => setSelected(i)}>Entry {i + 1}{selected === i ? ' · Active' : ''}</button>
          <button type="button" aria-label="Remove entry" className="btn-ghost btn-sm" onClick={() => { onChange(entries.filter((_, j) => j !== i)); setSelected(0) }}><Trash2 size={16} /></button>
        </div>
        <select className="input" value={entry.region} onChange={(e) => update(i, 'region', e.target.value)}>
          <option value="UPPER_JAW">Upper jaw</option><option value="LOWER_JAW">Lower jaw</option>
        </select>
        <input className="input" aria-label="Tooth numbers" placeholder="Tooth numbers" maxLength={120} value={entry.toothNumber || ''} onChange={(e) => update(i, 'toothNumber', e.target.value)} />
        <input className="input" placeholder="Procedure done" maxLength={200} value={entry.procedureDone || ''} onChange={(e) => update(i, 'procedureDone', e.target.value)} />
        <textarea className="input" placeholder="Notes" maxLength={300} value={entry.notes || ''} onChange={(e) => update(i, 'notes', e.target.value)} />
      </div>)}
    </section>
  )
}
