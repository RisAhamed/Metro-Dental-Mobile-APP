import { useEffect, useState } from 'react'
import api, { errorMessage } from './api'

/**
 * GET helper for screens:  const { data, loading, error, reload } = useApi('/api/x', { a: 1 }, { enabled })
 * Re-fetches when the path or params change. `reload()` fetches again.
 */
export function useApi(path, params = {}, { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, loading: enabled, error: '' })
  const [tick, setTick] = useState(0)
  const key = JSON.stringify([path, params])

  useEffect(() => {
    if (!enabled) return undefined
    let off = false
    setState({ data: null, loading: true, error: '' })
    api
      .get(path, { params })
      .then((res) => !off && setState({ data: res.data, loading: false, error: '' }))
      .catch((e) => !off && setState({ data: null, loading: false, error: errorMessage(e) }))
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, tick])

  return { ...state, reload: () => setTick((t) => t + 1) }
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
