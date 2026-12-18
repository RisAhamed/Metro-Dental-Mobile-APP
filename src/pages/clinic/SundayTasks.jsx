import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Retry, Badge } from './kit'

export default function SundayTasks({ clinicId }) {
  const { data, loading, error, reload } = useApi('/api/clinic/sunday-tasks', { clinicId }, { enabled: Boolean(clinicId) })
  const [busy, setBusy] = useState('')
  if (loading && !data) return null
  if (error) return <Retry message={error} onRetry={reload} />
  if (!data?.isSunday) return null
  const done = new Set(data.completed.map((item) => item.task_type_id))
  const total = data.completed.reduce((sum, item) => sum + Number(item.amount || 0), 0)
  const complete = async (taskId) => {
    setBusy(taskId)
    try {
      await api.post('/api/clinic/sunday-tasks/complete', { clinicId, taskId })
      toast.success('Task completed and incentive credited')
      reload()
    } catch (e) { toast.error(errorMessage(e)); reload() }
    finally { setBusy('') }
  }
  return <section className="card mb-4 space-y-3 p-4">
    <h2 className="font-semibold">Sunday tasks</h2>
    <p className="text-sm text-gray-600">Complete each task once per day to earn its incentive.</p>
    {!data.tasks.length && <p className="text-sm text-gray-500">No active Sunday tasks.</p>}
    {data.tasks.map((task) => <div key={task.id} className="flex items-center justify-between gap-3 rounded border p-3">
      <div><p className="font-medium">{task.name}</p>{task.description && <p className="text-sm text-gray-600">{task.description}</p>}
        <p className="text-sm">₹{Number(task.amount).toLocaleString('en-IN')}</p></div>
      {done.has(task.id) ? <Badge tone="green">Done</Badge> :
        <button className="btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => complete(task.id)}>{busy === task.id ? 'Saving…' : 'Complete'}</button>}
    </div>)}
    <p className="text-sm font-semibold">Today’s incentives · ₹{total.toLocaleString('en-IN')}</p>
  </section>
}
