import { useCallback, useState } from 'react'

const STORAGE_KEY = 'pizzashop:auto-print-on-approve'

export function useAutoPrintPreference() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })

  const update = useCallback((value: boolean) => {
    setEnabled(value)
    try {
      localStorage.setItem(STORAGE_KEY, String(value))
    } catch {
      // ignore
    }
  }, [])

  return { enabled, setEnabled: update }
}
