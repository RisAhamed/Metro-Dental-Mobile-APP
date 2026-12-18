import { Link } from 'react-router-dom'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { Badge, Empty, Retry, dateIST } from './kit'

export const VISIT_TYPE = { NEW_PROBLEM: 'New problem', FOLLOW_UP: 'Follow-up', EMERGENCY: 'Emergency', ROUTINE: 'Routine' }

export default function VisitsTab({ patientId, onOpen }) {
  const { canClinical } = useAuth()
  const { data, loading, error, reload } = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}/visits`)
  if (loading && !data) return <Spinner label="Loading visits..." />
  if (error && !data) return <Retry message={error} onRetry={reload} />
  return (
    <>
      {canClinical && (onOpen ? <button onClick={() => onOpen('new')} className="btn-primary mb-3 w-full">Record a visit</button> :
        <Link to={`/clinic/patients/${patientId}/visits/new`} className="btn-primary mb-3 w-full">Record a visit</Link>)}
      {data.visits.length === 0 ? <Empty text="No visit records yet." /> : (
        <ul className="space-y-2">
          {data.visits.map((v) => (
            <li key={v.visit_id}>
              <button type="button" onClick={() => onOpen?.(v.visit_id)} className="card block w-full p-4 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{dateIST(v.visit_date)} · {VISIT_TYPE[v.visit_type] || v.visit_type}</p>
                    <p className="truncate text-xs text-ink-500">{v.diagnosis || v.chief_complaint || 'No diagnosis written'}</p>
                  </div>
                  <Badge tone={v.status === 'COMPLETED' ? 'green' : 'amber'}>{v.status === 'COMPLETED' ? 'Completed' : 'Draft'}</Badge>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
