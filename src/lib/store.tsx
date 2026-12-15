import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, setCsrfToken } from './api'
import type { AuthUser, NotificationItem } from './data'

export type Route =
  | { name: 'home' }
  | { name: 'public-holder'; id: number }
  | { name: 'login' }
  | { name: 'ledger'; tab?: 'holders' | 'agents' }
  | { name: 'dashboard' }
  | { name: 'remittances'; agentId?: number }
  | { name: 'holder'; id: number }
  | { name: 'agent'; id: number }
  | { name: 'registration'; tab?: 'holder' | 'agent' }
  | { name: 'plans' }
  | { name: 'agent-management' }
  | { name: 'reports'; tab?: 'generate' | 'logs' }
  | { name: 'agent-collections' }
  | { name: 'agent-holder'; id: number }

type Toast = { id: number; title: string; text?: string; tone: 'success' | 'error' | 'info' }

type Store = {
  user: AuthUser | null
  authReady: boolean
  serverToday: string
  curMonth: string
  route: Route
  go: (r: Route) => void
  back: (fallback: Route) => void
  login: (identifier: string, password: string, role?: 'admin' | 'agent') => Promise<AuthUser>
  logout: () => Promise<void>
  toast: (title: string, text?: string, tone?: Toast['tone']) => void
  toasts: Toast[]
  adminNotifications: NotificationItem[]
  adminUnreadCount: number
  pendingRemittancesCount: number
  refreshAdminNotifications: () => Promise<void>
  markAdminNotificationRead: (id?: number) => Promise<void>
  agentNotifications: NotificationItem[]
  agentUnreadCount: number
  refreshAgentNotifications: () => Promise<void>
  markAgentNotificationRead: (id?: number) => Promise<void>
  quickRecordOpen: boolean
  setQuickRecordOpen: (open: boolean) => void
  dataVersion: number
  bumpDataVersion: () => void
}

const g = globalThis as { __dmcpiStoreCtx?: React.Context<Store | null> }
const Ctx = (g.__dmcpiStoreCtx ??= createContext<Store | null>(null))

export const useStore = () => {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}

const ADMIN_ROUTES = new Set<Route['name']>(['ledger', 'dashboard', 'remittances', 'holder', 'agent', 'registration', 'plans', 'agent-management', 'reports'])
const AGENT_ROUTES = new Set<Route['name']>(['agent-collections', 'agent-holder'])

export function StoreProvider({ children }: { children: ReactNode }) {
  const localToday = new Date().toISOString().slice(0, 10)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [serverToday, setServerToday] = useState(localToday)
  const [curMonth, setCurMonth] = useState(localToday.slice(0, 7))
  const [route, setRoute] = useState<Route>({ name: 'home' })
  const [toasts, setToasts] = useState<Toast[]>([])
  const [adminNotifications, setAdminNotifications] = useState<NotificationItem[]>([])
  const [adminUnreadCount, setAdminUnreadCount] = useState(0)
  const [pendingRemittancesCount, setPendingRemittancesCount] = useState(0)
  const [agentNotifications, setAgentNotifications] = useState<NotificationItem[]>([])
  const [agentUnreadCount, setAgentUnreadCount] = useState(0)
  const [quickRecordOpen, setQuickRecordOpen] = useState(false)
  const [dataVersion, setDataVersion] = useState(0)
  const bumpDataVersion = useCallback(() => setDataVersion((v) => v + 1), [])

  const toast = useCallback((title: string, text?: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, title, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  const history = useRef<Route[]>([])
  const routeRef = useRef(route)
  const nav = (r: Route) => {
    if (routeRef.current.name === 'public-holder' && r.name !== 'public-holder') {
      api.post('/api/public/clear', {}).catch(() => {})
    }
    routeRef.current = r
    setRoute(r)
    window.scrollTo({ top: 0 })
  }

  const go = useCallback(
    (r: Route) => {
      if (ADMIN_ROUTES.has(r.name) && user?.role !== 'admin') {
        if (user?.role === 'agent') {
          toast('Access denied', 'Agents cannot access Main Office administrative pages.', 'error')
          nav({ name: 'agent-collections' })
          return
        }
        nav({ name: 'login' })
        return
      }
      if (AGENT_ROUTES.has(r.name) && user?.role !== 'agent') {
        if (user?.role === 'admin') {
          nav({ name: 'ledger' })
          return
        }
        nav({ name: 'login' })
        return
      }
      if (JSON.stringify(routeRef.current) !== JSON.stringify(r)) {
        history.current.push(routeRef.current)
      }
      nav(r)
    },
    [user, toast],
  )

  const back = useCallback((fallback: Route) => {
    let prev: Route | undefined
    while ((prev = history.current.pop()) && ['login', 'home', 'public-holder'].includes(prev.name)) {
      // skip public/login routes when navigating back inside authenticated portal
    }
    nav(prev ?? fallback)
  }, [])

  const refreshAdminNotifications = useCallback(async () => {
    try {
      const res = await api.get<{
        unreadCount: number
        pendingRemittancesCount: number
        notifications: NotificationItem[]
      }>('/api/admin/notifications')
      setAdminUnreadCount(res.unreadCount)
      setPendingRemittancesCount(res.pendingRemittancesCount)
      setAdminNotifications(res.notifications)
    } catch {
      // silent during background poll
    }
  }, [])

  const markAdminNotificationRead = useCallback(
    async (id?: number) => {
      await api.post('/api/admin/notifications', id ? { id } : { markAll: true })
      await refreshAdminNotifications()
    },
    [refreshAdminNotifications],
  )

  const refreshAgentNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ unreadCount: number; notifications: NotificationItem[] }>('/api/agent/notifications')
      setAgentUnreadCount(res.unreadCount)
      setAgentNotifications(res.notifications)
    } catch {
      // silent during background poll
    }
  }, [])

  const markAgentNotificationRead = useCallback(
    async (id?: number) => {
      await api.post('/api/agent/notifications', id ? { id } : { markAll: true })
      await refreshAgentNotifications()
    },
    [refreshAgentNotifications],
  )

  useEffect(() => {
    let active = true
    api
      .get<{ authenticated: boolean; user: AuthUser | null; csrfToken: string; serverToday: string; curMonth: string }>('/api/auth/me')
      .then((res) => {
        if (!active) return
        setCsrfToken(res.csrfToken)
        if (res.serverToday) setServerToday(res.serverToday)
        if (res.curMonth) setCurMonth(res.curMonth)
        setUser(res.user)
        setAuthReady(true)
      })
      .catch(() => {
        if (!active) return
        setAuthReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  // 30-second AJAX polling for admin & agent notifications
  useEffect(() => {
    if (user?.role === 'admin') {
      refreshAdminNotifications()
      const timer = setInterval(refreshAdminNotifications, 30000)
      return () => clearInterval(timer)
    }
    if (user?.role === 'agent') {
      refreshAgentNotifications()
      const timer = setInterval(refreshAgentNotifications, 30000)
      return () => clearInterval(timer)
    }
  }, [user, refreshAdminNotifications, refreshAgentNotifications])

  const login = useCallback(
    async (identifier: string, password: string, role?: 'admin' | 'agent') => {
      const res = await api.post<{ user: AuthUser; csrfToken: string; serverToday: string; curMonth: string }>('/api/auth/login', {
        identifier,
        password,
        role,
      })
      setCsrfToken(res.csrfToken)
      setServerToday(res.serverToday)
      setCurMonth(res.curMonth)
      setUser(res.user)
      history.current = []
      nav(res.user.role === 'admin' ? { name: 'ledger' } : { name: 'agent-collections' })
      return res.user
    },
    [],
  )

  const logout = useCallback(async () => {
    try {
      const res = await api.post<{ csrfToken?: string }>('/api/auth/logout', {})
      if (res.csrfToken) setCsrfToken(res.csrfToken)
    } finally {
      setUser(null)
      setAdminNotifications([])
      setAdminUnreadCount(0)
      setPendingRemittancesCount(0)
      setAgentNotifications([])
      setAgentUnreadCount(0)
      history.current = []
      nav({ name: 'login' })
    }
  }, [])

  const value: Store = {
    user,
    authReady,
    serverToday,
    curMonth,
    route,
    go,
    back,
    login,
    logout,
    toast,
    toasts,
    adminNotifications,
    adminUnreadCount,
    pendingRemittancesCount,
    refreshAdminNotifications,
    markAdminNotificationRead,
    agentNotifications,
    agentUnreadCount,
    refreshAgentNotifications,
    markAgentNotificationRead,
    quickRecordOpen,
    setQuickRecordOpen,
    dataVersion,
    bumpDataVersion,
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
