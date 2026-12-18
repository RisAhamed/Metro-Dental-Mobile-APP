import { useState } from 'react'
import SectionPagination from './SectionPagination'
import { Link } from 'react-router-dom'
import { Bell, Check } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Spinner } from '../../components/ui'
import { PageHeader, Retry, dateIST, timeIST } from './kit'
import { notificationPath, notificationSymbol, notificationAge } from './notificationLinks'

export default function NotificationsWorkspace() {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const state = useApi('/api/clinic/operations/notifications', { page, unread: unreadOnly })
  const markRead = async (id) => {
    setBusy(true)
    try {
      await api.put('/api/clinic/operations/notifications/' + (id ? encodeURIComponent(id) + '/read' : 'read-all'))
      state.reload()
      window.dispatchEvent(new Event('clinic-notifications-changed'))
    } catch (e) { toast.error(errorMessage(e)) }
    finally { setBusy(false) }
  }
  return <div className="mx-auto max-w-3xl space-y-4">
    <PageHeader title="Notifications" action={<button className="btn-outline btn-sm" disabled={busy || !state.data?.unread} onClick={() => markRead()}>Mark all read</button>} />
    <div className="flex flex-wrap items-center gap-2">
      {[false, true].map((value) => <button key={String(value)} aria-pressed={unreadOnly === value} onClick={() => { setUnreadOnly(value); setPage(1) }} className={unreadOnly === value ? 'btn-primary btn-sm' : 'btn-outline btn-sm'}>{value ? 'Unread' : 'All'}</button>)}
      {state.data && <span className="text-sm text-gray-500">{state.data.unread} unread</span>}
    </div>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading notifications..." /> : !state.data?.notifications.length ?
      <div className="card flex flex-col items-center gap-2 p-10 text-gray-500"><Bell size={32} /><p>{unreadOnly ? 'No unread notifications' : 'No notifications'}</p></div> :
      state.data.notifications.map((n) => {
        const path = notificationPath(n.link)
        return <article key={n.notif_id} className={`card p-4 ${n.is_read ? '' : 'border-l-4 border-l-blue-600'}`}>
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="text-2xl">{notificationSymbol(n.type)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{n.title}</h2>
                <time className="text-xs text-gray-500" dateTime={n.created_at}
                  title={dateIST(n.created_at) + ' / ' + timeIST(n.created_at)}>{notificationAge(n.created_at)}</time>
              </div>
              <p className="mt-1 break-words text-sm text-gray-600">{n.message}</p>
              {path && <Link className="mt-2 inline-block text-sm text-blue-700 hover:underline" to={path}>View details</Link>}
            </div>
            {!n.is_read && <button aria-label={'Mark as read: ' + n.title} disabled={busy}
              className="btn-outline btn-sm" onClick={() => markRead(n.notif_id)}><Check size={16} /></button>}
          </div>
        </article>
      })}
    {!state.loading && !state.error && <SectionPagination page={page} hasMore={state.data?.hasMore} onPage={setPage} label="Notification pages" />}
  </div>
}
