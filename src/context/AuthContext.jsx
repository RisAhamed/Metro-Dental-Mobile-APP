import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth as useClerkAuth, useClerk } from '@clerk/react'
import api, { setTokenGetter } from '../lib/api'
import { getDemoUserId, setDemoUserId } from '../lib/demo'

const AuthContext = createContext(null)

// Roles that use the clinic screens of the app (the server decides the role - see server/auth.js)
export const CLINIC_STAFF_ROLES = ['SUPER_ADMIN', 'CLINIC_ADMIN', 'GENERAL_DOCTOR', 'ASSISTANT_DOCTOR', 'RECEPTIONIST']
export const CLINICAL_ROLES = ['SUPER_ADMIN', 'CLINIC_ADMIN', 'GENERAL_DOCTOR', 'ASSISTANT_DOCTOR'] // may write notes, visits, prescriptions
export const HR_ROLES = ['CLINIC_ADMIN', 'GENERAL_DOCTOR', 'ASSISTANT_DOCTOR', 'RECEPTIONIST']
const NO_SCREENS_YET = ['LAB_TECHNICIAN', 'VENDOR']

/** Where each kind of account lands after login. */
export function homeFor(role) {
  if (role === 'SHOP_ADMIN') return '/admin'
  if (role === 'LAB_TECHNICIAN') return '/lab-portal'
  if (CLINIC_STAFF_ROLES.includes(role) || NO_SCREENS_YET.includes(role) || role === 'DISABLED') return '/clinic'
  return '/'
}

/** Everything the screens need to know about the logged-in person. */
function makeValue(user, loading, isSignedIn, logout) {
  const role = user?.role || null
  return {
    user,
    loading,
    isSignedIn,
    role,
    isShopAdmin: role === 'SHOP_ADMIN' || role === 'SUPER_ADMIN',
    isClinicStaff: CLINIC_STAFF_ROLES.includes(role),
    isClinicAdmin: role === 'CLINIC_ADMIN' || role === 'SUPER_ADMIN',
    isSuperAdmin: role === 'SUPER_ADMIN',
    canClinical: CLINICAL_ROLES.includes(role),
    // "not a normal customer": these accounts do not see the shop or the cart
    isAdmin: Boolean(user) && role !== 'CUSTOMER',
    homePath: homeFor(role),
    panelPath: role === 'SHOP_ADMIN' ? '/admin' : '/clinic',
    panelLabel: role === 'SHOP_ADMIN' ? 'Shop admin' : 'Clinic',
    logout,
  }
}

/**
 * Login itself is handled by Clerk. user = { id, name, email, phone, role, clinicIds, primaryClinicId }
 * loaded from OUR server, which is the only place that decides the role:
 *   CUSTOMER | SHOP_ADMIN | SUPER_ADMIN | CLINIC_ADMIN | GENERAL_DOCTOR | ASSISTANT_DOCTOR | RECEPTIONIST | DISABLED ...
 */
export function AuthProvider({ children }) {
  const { isLoaded, isSignedIn, getToken } = useClerkAuth()
  const clerk = useClerk()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isLoaded) return
    setTokenGetter(() => getToken())
    if (!isSignedIn) {
      setUser(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    api
      .get('/api/auth/me')
      .then((res) => !cancelled && setUser(res.data))
      .catch(() => !cancelled && setUser(null))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [isLoaded, isSignedIn, getToken])

  const logout = useCallback(() => {
    setUser(null)
    clerk.signOut()
  }, [clerk])

  const value = useMemo(() => makeValue(user, loading, Boolean(isSignedIn), logout), [user, loading, isSignedIn, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/** Demo mode (VITE_DEMO_MODE=true): no Clerk. The person is chosen on the login screen. */
export function DemoAuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(getDemoUserId()))

  const load = useCallback(() => {
    if (!getDemoUserId()) {
      setUser(null)
      setLoading(false)
      return Promise.resolve()
    }
    setLoading(true)
    return api
      .get('/api/auth/me')
      .then((res) => setUser(res.data))
      .catch(() => {
        setDemoUserId('')
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const demoLogin = useCallback((id) => {
    setDemoUserId(id)
    return load()
  }, [load])
  const logout = useCallback(() => {
    setDemoUserId('')
    setUser(null)
  }, [])

  const value = useMemo(() => ({ ...makeValue(user, loading, Boolean(user), logout), demoLogin }), [user, loading, logout, demoLogin])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
