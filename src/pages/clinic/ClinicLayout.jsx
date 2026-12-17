import { useMemo, useState } from 'react'
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, Banknote, Bell, CalendarDays, ChevronLeft, ClipboardList, FileSpreadsheet,
  FlaskConical, LayoutDashboard, LogOut, Menu, Package, Search, Settings, UserCog, Users, X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { ClinicProvider, useClinic } from './ClinicContext'
import { useApi } from '../../lib/useApi'

const MENUS = {
  SUPER_ADMIN: [
    { label: 'Dashboard', to: '/clinic', icon: LayoutDashboard, end: true },
    { label: 'Calendar', to: '/clinic/appointments', icon: CalendarDays },
    { label: 'Patients', to: '/clinic/patients', icon: Users },
    { label: 'Lab Orders', to: '/clinic/operations/lab-orders', icon: FlaskConical },
    { label: 'Inventory', to: '/clinic/operations/inventory', icon: Package },
    { label: 'Attendance', to: '/clinic/attendance', icon: Activity },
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
    { label: 'Leave', to: '/clinic/leaves', icon: ClipboardList },
    { label: 'My payroll', to: '/clinic/operations/payroll', icon: Banknote },
    { label: 'Users', to: '/clinic/staff', icon: UserCog },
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
    { label: 'Leave', to: '/clinic/leaves', icon: ClipboardList },
  ],
}

function MenuItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon
  if (item.unavailable) {
    return <div title={collapsed ? `${item.label} — migration pending` : undefined} className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm text-gray-400 ${collapsed ? 'justify-center px-2' : ''}`}><Icon size={18} className="shrink-0" />{!collapsed && <><span>{item.label}</span><span className="ml-auto text-[10px] uppercase tracking-wide">Soon</span></>}</div>
  }
  return <NavLink to={item.to} end={item.end} onClick={onNavigate} title={collapsed ? item.label : undefined} className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${collapsed ? 'justify-center px-2' : ''} ${isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}><Icon size={18} className="shrink-0" />{!collapsed && item.label}</NavLink>
}

function NotificationLink() {
  const notifications = useApi('/api/clinic/operations/notifications', { limit: 100 })
  const unread = (notifications.data?.notifications || []).filter((n) => !n.is_read).length
  return <Link to="/clinic/operations/notifications" className="relative rounded-md p-2 text-gray-600 hover:bg-gray-50" aria-label={'Notifications, ' + unread + ' unread'}><Bell size={20} />{unread > 0 && <span className="absolute right-0 top-0 rounded-full bg-red-600 px-1 text-[10px] text-white">{unread}</span>}</Link>
}

function Sidebar({ collapsed, mobileOpen, onClose, onToggle }) {
  const { role } = useAuth()
  const items = MENUS[role] || MENUS.RECEPTIONIST
  return <>
    {mobileOpen && <button className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={onClose} aria-label="Close clinic menu" />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-gray-200 bg-white transition-transform md:relative md:z-auto md:translate-x-0 ${collapsed ? 'md:w-16' : 'md:w-64'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className={`flex h-16 items-center border-b border-gray-200 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        {!collapsed && <div><p className="text-lg font-bold text-blue-700">Dental Clinic</p><p className="text-[10px] uppercase tracking-wider text-gray-400">Metro Dental</p></div>}
        <button onClick={onToggle} className="rounded-md p-2 text-gray-500 hover:bg-gray-100" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <Menu size={18} /> : <ChevronLeft size={18} />}</button>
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
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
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
  return <div className="clinic-shell flex min-h-screen bg-gray-50 text-gray-900">
    <Sidebar collapsed={collapsed && !mobileOpen} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} onToggle={() => {
      if (mobileOpen) setMobileOpen(false)
      else setCollapsed((v) => !v)
    }} />
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-2 py-2 sm:gap-3 sm:px-6">
        <button className="rounded-md p-2 text-gray-600 hover:bg-gray-100 md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open clinic menu"><Menu size={20} /></button>
        <h1 className="hidden text-lg font-semibold text-gray-800 sm:block">{title}</h1>
        <form onSubmit={(event) => { event.preventDefault(); if (search.trim()) { navigate('/clinic/patients?search=' + encodeURIComponent(search.trim())); setSearch('') } }} className="relative ml-auto hidden min-w-40 max-w-lg flex-1 md:flex"><Search size={16} className="absolute left-3 top-2.5 text-gray-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} className="w-full rounded-md border border-gray-200 bg-gray-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-400" placeholder="Search patients (Name, ID, Phone, Practo ID)..." aria-label="Search patients" /></form>
        {clinics.length > 1 && <select value={allClinics ? 'all' : clinicId} onChange={(e) => setClinicId(e.target.value)} className="rounded-md border border-gray-200 bg-white px-2 py-2 text-xs" aria-label="Clinic"><option value="all">All clinics</option>{clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select>}
        {isSuperAdmin && <Link to="/admin" className="rounded-md border border-gray-200 px-2 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50">Shop</Link>}
        <NotificationLink key={location.pathname} />
        <Link to="/clinic/account" className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700" aria-label="Account">{(user?.name || '?').slice(0, 1).toUpperCase()}</Link>
        <button onClick={logout} className="rounded-md p-2 text-gray-500 hover:bg-gray-100" aria-label="Log out"><LogOut size={18} /></button>
      </header>
      <main className="flex-1 overflow-y-auto p-4 sm:p-6"><div className="mx-auto w-full max-w-[1440px]"><Outlet /></div></main>
    </div>
  </div>
}

export default function ClinicLayout() {
  return <ClinicProvider><ClinicShell /></ClinicProvider>
}
