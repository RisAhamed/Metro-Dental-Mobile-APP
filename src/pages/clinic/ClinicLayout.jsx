import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import {
  Activity, Banknote, Bell, CalendarDays, ChevronLeft, ClipboardList, FileSpreadsheet,
  FlaskConical, LayoutDashboard, LogOut, Menu, Package, Search, Settings, UserCog, Users, X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { ClinicProvider, useClinic } from './ClinicContext'
import { useApi } from '../../lib/useApi'
import PatientQuickSearch from './PatientQuickSearch'

const MENUS = {
  SUPER_ADMIN: [
    { label: 'Dashboard', to: '/clinic', icon: LayoutDashboard, end: true },
    { label: 'Calendar', to: '/clinic/appointments', icon: CalendarDays },
    { label: 'Patients', to: '/clinic/patients', icon: Users },
    { label: 'Lab Orders', to: '/clinic/operations/lab-orders', icon: FlaskConical },
    { label: 'Inventory', to: '/clinic/operations/inventory', icon: Package },
    { label: 'HR', to: '/clinic/attendance', icon: Activity },
    { label: 'Leaves', to: '/clinic/leaves', icon: ClipboardList },
    { label: 'Payroll', to: '/clinic/operations/payroll', icon: Banknote },
    { label: 'Reports', to: '/clinic/operations/reports', icon: FileSpreadsheet },
    { label: 'Users', to: '/clinic/staff', icon: UserCog },
    { label: 'Settings', to: '/clinic/lists', icon: Settings },
  ],
  CLINIC_ADMIN: [
    { label: 'Calendar', to: '/clinic/appointments', icon: CalendarDays },
    { label: 'Patients', to: '/clinic/patients', icon: Users },
    { label: 'Lab Orders', to: '/clinic/operations/lab-orders', icon: FlaskConical },
    { label: 'Inventory', to: '/clinic/operations/inventory', icon: Package },
    { label: 'Attendance', to: '/clinic/attendance', icon: Activity },
    { label: 'My attendance', to: '/clinic/attendance?view=mine', icon: Activity },
    { label: 'Leaves', to: '/clinic/leaves', icon: ClipboardList },
    { label: 'Review leaves', to: '/clinic/leaves?view=review', icon: ClipboardList },
    { label: 'Review corrections', to: '/clinic/attendance?view=corrections', icon: Activity },
    { label: 'My payroll', to: '/clinic/operations/payroll', icon: Banknote },
    { label: 'Users', to: '/clinic/staff', icon: UserCog },
    { label: 'Procedures', to: '/clinic/lists?list=procedures', icon: ClipboardList },
  ],
  GENERAL_DOCTOR: [
    { label: 'Calendar', to: '/clinic/appointments', icon: CalendarDays },
    { label: 'Patients', to: '/clinic/patients', icon: Users },
    { label: 'Lab Orders', to: '/clinic/operations/lab-orders', icon: FlaskConical },
    { label: 'Inventory', to: '/clinic/operations/inventory', icon: Package },
    { label: 'My Attendance', to: '/clinic/attendance', icon: Activity },
    { label: 'Leave', to: '/clinic/leaves', icon: ClipboardList },
    { label: 'My payroll', to: '/clinic/operations/payroll', icon: Banknote },
  ],
  ASSISTANT_DOCTOR: [
    { label: 'Calendar', to: '/clinic/appointments', icon: CalendarDays },
    { label: 'Patients', to: '/clinic/patients', icon: Users },
    { label: 'Lab Orders', to: '/clinic/operations/lab-orders', icon: FlaskConical },
    { label: 'Inventory', to: '/clinic/operations/inventory', icon: Package },
    { label: 'My Attendance', to: '/clinic/attendance', icon: Activity },
    { label: 'Leave', to: '/clinic/leaves', icon: ClipboardList },
    { label: 'My payroll', to: '/clinic/operations/payroll', icon: Banknote },
  ],
  RECEPTIONIST: [
    { label: 'Calendar', to: '/clinic/appointments', icon: CalendarDays },
    { label: 'Patients', to: '/clinic/patients', icon: Users },
    { label: 'Inventory', to: '/clinic/operations/inventory', icon: Package },
    { label: 'Attendance', to: '/clinic/attendance', icon: Activity },
    { label: 'My attendance', to: '/clinic/attendance?view=mine', icon: Activity },
    { label: 'Leave', to: '/clinic/leaves', icon: ClipboardList },
  ],
}

function MenuItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon
  const location = useLocation()
  const [pathname, search = ''] = item.to.split('?')
  const pathMatches = location.pathname === pathname || (!item.end && location.pathname.startsWith(pathname + '/'))
  const currentParams = new URLSearchParams(location.search)
  const targetParams = new URLSearchParams(search)
  const active = pathMatches && (search ? [...targetParams].every(([key, value]) => currentParams.get(key) === value) : !currentParams.has('view'))
  if (item.unavailable) {
    return <div title={collapsed ? `${item.label} — migration pending` : undefined} className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm text-gray-400 ${collapsed ? 'justify-center px-2' : ''}`}><Icon size={18} className="shrink-0" />{!collapsed && <><span>{item.label}</span><span className="ml-auto text-[10px] uppercase tracking-wide">Soon</span></>}</div>
  }
  return <Link to={item.to} onClick={onNavigate} aria-current={active ? 'page' : undefined} aria-label={collapsed ? item.label : undefined} title={collapsed ? item.label : undefined} className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${collapsed ? 'justify-center px-2' : ''} ${active ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}><Icon size={18} className="shrink-0" />{!collapsed && item.label}</Link>
}

function NotificationLink() {
  const notifications = useApi('/api/clinic/operations/notifications', { limit: 1 })
  const { reload } = notifications
  useEffect(() => {
    window.addEventListener('clinic-notifications-changed', reload)
    return () => window.removeEventListener('clinic-notifications-changed', reload)
  }, [reload])
  const unread = notifications.data?.unread || 0
  return <Link to="/clinic/operations/notifications" className="relative rounded-md p-2 text-gray-600 hover:bg-gray-50" aria-label={'Notifications, ' + unread + ' unread'}><Bell size={20} />{unread > 0 && <span className="absolute right-0 top-0 rounded-full bg-red-600 px-1 text-[10px] text-white">{unread}</span>}</Link>
}

function Sidebar({ collapsed, mobileOpen, onClose, onToggle }) {
  const { role } = useAuth()
  const items = MENUS[role] || MENUS.RECEPTIONIST
  const panel = useRef(null)
  useEffect(() => {
    if (!mobileOpen) return
    const previous = document.activeElement
    const media = window.matchMedia('(min-width: 768px)')
    const resize = () => { if (media.matches) onClose() }
    const focusable = () => [...(panel.current?.querySelectorAll('a[href], button:not([disabled])') || [])]
      .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
    focusable()[0]?.focus()
    const keydown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key !== 'Tab') return
      const elements = focusable()
      if (!elements.length) { event.preventDefault(); return }
      if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements.at(-1).focus() }
      else if (!event.shiftKey && document.activeElement === elements.at(-1)) { event.preventDefault(); elements[0].focus() }
    }
    media.addEventListener('change', resize)
    document.addEventListener('keydown', keydown)
    return () => {
      media.removeEventListener('change', resize)
      document.removeEventListener('keydown', keydown)
      previous?.focus?.()
    }
  }, [mobileOpen, onClose])
  return <>
    {mobileOpen && <button tabIndex={-1} className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={onClose} aria-label="Close clinic menu" />}
    <aside ref={panel} role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen || undefined} aria-label={mobileOpen ? 'Clinic menu' : undefined}
      className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-gray-200 bg-white transition-transform md:visible md:relative md:z-auto md:translate-x-0 ${collapsed ? 'md:w-16' : 'md:w-64'} ${mobileOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
      <div className={`flex h-16 items-center border-b border-gray-200 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        {!collapsed && <div><p className="text-lg font-bold text-blue-700">Dental Clinic</p><p className="text-[10px] uppercase tracking-wider text-gray-400">Metro Dental</p></div>}
        <button onClick={onToggle} className="hidden rounded-md p-2 text-gray-500 hover:bg-gray-100 md:block" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <Menu size={18} /> : <ChevronLeft size={18} />}</button>
        <button onClick={onClose} className="rounded-md p-2 text-gray-500 hover:bg-gray-100 md:hidden" aria-label="Close menu"><X size={18} /></button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Clinic navigation">{items.map((item) => <MenuItem key={item.label} item={item} collapsed={collapsed} onNavigate={onClose} />)}</nav>
    </aside>
  </>
}

function ClinicShell() {
  const { user, logout, isSuperAdmin } = useAuth()
  const { clinics, clinicId, allClinics, setClinicId } = useClinic()
  const location = useLocation()
  const [searchOpen, setSearchOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const closeMenu = useCallback(() => setMobileOpen(false), [])
  const title = useMemo(() => {
    if (location.pathname.includes('/patients')) return 'Patients'
    if (location.pathname.includes('/appointments')) return 'Calendar'
    if (location.pathname.includes('/attendance')) return 'Attendance'
    if (location.pathname.includes('/leaves')) return 'Leave'
    if (location.pathname.includes('/staff')) return 'Users'
    if (location.pathname.includes('/operations/lab-orders')) return 'Lab Orders'
    if (location.pathname.includes('/operations/inventory')) return 'Inventory'
    if (location.pathname.includes('/operations/reports')) return 'Reports'
    if (location.pathname.includes('/operations/settings')) return 'Settings'
    if (location.pathname.includes('/operations')) return 'Operations'
    return 'Dashboard'
  }, [location.pathname])
  return <div className="clinic-shell flex h-[100dvh] overflow-hidden bg-gray-50 text-gray-900">
    <Sidebar collapsed={collapsed && !mobileOpen} mobileOpen={mobileOpen} onClose={closeMenu} onToggle={() => {
      if (mobileOpen) setMobileOpen(false)
      else setCollapsed((v) => !v)
    }} />
    <div inert={mobileOpen || undefined} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-2 py-2 sm:gap-3 sm:px-6">
        <button className="rounded-md p-2 text-gray-600 hover:bg-gray-100 md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open clinic menu"><Menu size={20} /></button>
        <h1 className="hidden text-lg font-semibold text-gray-800 sm:block">{title}</h1>
        <button type="button" className="ml-auto rounded-md p-2 text-gray-600 hover:bg-gray-100 md:hidden" aria-label={searchOpen ? 'Close patient search' : 'Open patient search'} aria-expanded={searchOpen} onClick={() => setSearchOpen((open) => !open)}>{searchOpen ? <X size={20} /> : <Search size={20} />}</button>
        <div className={`relative md:ml-auto md:min-w-40 md:max-w-lg md:flex-1 md:block ${searchOpen ? 'order-last block w-full' : 'hidden'}`}>
          <PatientQuickSearch key={location.pathname} autoFocus={searchOpen} onNavigate={() => setSearchOpen(false)} />
        </div>
        {clinics.length > 1 && <select value={allClinics ? 'all' : clinicId} onChange={(e) => setClinicId(e.target.value)} className="rounded-md border border-gray-200 bg-white px-2 py-2 text-xs" aria-label="Clinic"><option value="all">All clinics</option>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select>}
        {isSuperAdmin && <Link to="/admin" className="rounded-md border border-gray-200 px-2 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50">Shop</Link>}
        <NotificationLink key={location.pathname} />
        <Link to="/clinic/account" className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700" aria-label="Account">{(user?.name || '?').slice(0, 1).toUpperCase()}</Link>
        <button onClick={logout} className="rounded-md p-2 text-gray-500 hover:bg-gray-100" aria-label="Log out"><LogOut size={18} /></button>
      </header>
      <main className={`min-h-0 flex-1 p-3 sm:p-6 ${location.pathname === '/clinic/appointments' ? 'calendar-main' : 'overflow-y-auto'}`}><div className="mx-auto h-full w-full max-w-[1440px]"><Outlet /></div></main>
    </div>
  </div>
}

export default function ClinicLayout() {
  return <ClinicProvider><ClinicShell /></ClinicProvider>
}
