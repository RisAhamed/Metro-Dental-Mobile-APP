import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Modal } from '../../components/ui'

export default function InventoryItemQuickAdd({ clinicId, onClose, onCreated }) {
  const [name, setName] = useState(''), [category, setCategory] = useState(''), [unit, setUnit] = useState('Piece')
  const [busy, setBusy] = useState(false)
  const categories = useApi('/api/clinic/lists/inventory-categories')
  const save = async (event) => {
    event.preventDefault(); setBusy(true)
    try {
      const { data } = await api.post('/api/clinic/operations/inventory', { clinicId, name, category, unit })
      toast.success(data.existing ? 'Existing inventory item selected' : 'Inventory item added')
      onCreated(data)
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title="Add to inventory catalog" onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <label className="block text-sm">Item name<input className="input" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label className="block text-sm">Category<input className="input" required list="quick-inventory-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
      <datalist id="quick-inventory-categories">{(categories.data?.items || []).map((c) => <option key={c.id} value={c.name} />)}</datalist></label>
    <label className="block text-sm">Unit<input className="input" required maxLength={60} value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy || !name.trim() || !category.trim() || !unit.trim()}>Add item</button>
  </form></Modal>
}
