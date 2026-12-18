import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api, { errorMessage } from '../../lib/api'
import { Spinner } from '../../components/ui'
import { Retry } from './kit'

const Ctx = createContext(null)
const KEY = 'md_clinic'

/** Loads the clinics this person works in and remembers which one is selected. */
export function ClinicProvider({ children }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [clinicId, setClinicIdState] = useState('')
  const [allClinics, setAllClinics] = useState(false)

  const load = useCallback(() => {
    setError('')
    api
      .get('/api/clinic/info')
      .then(({ data }) => {
        setInfo(data)
        let saved = ''
        try {
          saved = localStorage.getItem(KEY) || ''
        } catch { /* storage unavailable */ }
        const ids = data.myClinicIds
        if (saved === 'all') {
          setAllClinics(true)
          setClinicIdState(data.primaryClinicId || ids[0] || '')
        } else {
          setAllClinics(false)
          setClinicIdState(ids.includes(saved) ? saved : ids.includes(data.primaryClinicId) ? data.primaryClinicId : ids[0] || '')
        }
      })
      .catch((e) => setError(errorMessage(e)))
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const value = useMemo(() => {
    const clinics = (info?.clinics || []).filter((c) => info.myClinicIds.includes(c.clinicId))
    return {
      clinics,
      visibleClinics: info?.clinics || [],
      clinicId,
      clinicScope: allClinics ? '' : clinicId,
      allClinics,
      clinicName: (id = clinicId) => info?.clinics.find((c) => c.clinicId === id)?.name || id,
      setClinicId: (id) => {
        const universal = id === 'all'
        setAllClinics(universal)
        if (!universal) setClinicIdState(id)
        try {
          localStorage.setItem(KEY, id)
        } catch { /* storage unavailable */ }
      },
    }
  }, [info, clinicId, allClinics])

  if (error) return <div className="container-x py-16"><Retry message={error} onRetry={load} /></div>
  if (!info) return <Spinner label="Loading clinic..." />
  if (!info.myClinicIds.length) {
    return <div className="container-x py-16 text-center text-sm text-ink-500">No clinic is assigned to this account yet. Please ask your clinic admin.</div>
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useClinic = () => useContext(Ctx)
