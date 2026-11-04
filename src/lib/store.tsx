import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Account, UserData } from './types'
import type { Result } from './engine'
import * as storage from './storage'

type Toast = { id: number; text: string; tone: 'ok' | 'error' }

interface Ctx {
  account: Account | null
  data: UserData | null
  setSession: (a: Account | null) => void
  run: (fn: (d: UserData) => Result, opts?: { silent?: boolean }) => Result
  replaceData: (d: UserData) => void
  toast: (text: string, tone?: 'ok' | 'error') => void
  toasts: Toast[]
  dismissToast: (id: number) => void
}

const KaloCtx = createContext<Ctx | null>(null)

export function KaloProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(() => storage.currentAccount())
  const [data, setData] = useState<UserData | null>(() => {
    const a = storage.currentAccount()
    return a ? storage.loadData(a.id) : null
  })
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)
  const dataRef = useRef(data)
  dataRef.current = data

  const toast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    const id = nextId.current++
    setToasts((t) => [...t.slice(-2), { id, text, tone }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const setSession = useCallback((a: Account | null) => {
    setAccount(a)
    setData(a ? storage.loadData(a.id) : null)
  }, [])

  const replaceData = useCallback(
    (d: UserData) => {
      if (!account) return
      storage.saveData(account.id, d)
      dataRef.current = d
      setData(d)
    },
    [account],
  )

  const run = useCallback(
    (fn: (d: UserData) => Result, opts?: { silent?: boolean }): Result => {
      const cur = dataRef.current
      if (!account || !cur) return { ok: false, error: 'Please log in again.' }
      const res = fn(cur)
      if (res.ok) {
        storage.saveData(account.id, res.data)
        dataRef.current = res.data
        setData(res.data)
        if (res.message && !opts?.silent) toast(res.message)
      }
      return res
    },
    [account, toast],
  )

  // Keep tabs in sync if the demo is open in two windows.
  useEffect(() => {
    const onStorage = () => {
      const a = storage.currentAccount()
      setAccount(a)
      setData(a ? storage.loadData(a.id) : null)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const value = useMemo(() => ({ account, data, setSession, run, replaceData, toast, toasts, dismissToast }), [account, data, setSession, run, replaceData, toast, toasts, dismissToast])
  return <KaloCtx.Provider value={value}>{children}</KaloCtx.Provider>
}

export function useKalo() {
  const c = useContext(KaloCtx)
  if (!c) throw new Error('useKalo must be used inside KaloProvider')
  return c
}

/** For pages behind the auth guard: data and account are guaranteed. */
export function useUser() {
  const c = useKalo()
  if (!c.account || !c.data) throw new Error('useUser requires a signed-in account')
  return { ...c, account: c.account, data: c.data }
}
