import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  LayoutDashboard,
  BookOpenText,
  UserPlus,
  Layers,
  FileSpreadsheet,
  LogOut,
  CalendarDays,
  Search,
  Bell,
  Plus,
  Menu,
  X,
  ClipboardCheck,
  CheckCheck,
  Users,
} from 'lucide-react'
import logo from '../assets/logo.jpg'
import { api } from '../lib/api'
import { addMonth, fmtDate, fmtDateTime, fmtMonth, monthRange, peso, type Agent, type HolderDetail } from '../lib/data'
import { useStore, type Route } from '../lib/store'
import { Badge, Button, Confirm, Field, Modal, cx, errCls, inputCls } from '../components/ui'

type QuickHolderItem = {
  id: number
  holderCode: string
  holderNo: string
  name: string
  planName: string
  agentName: string
  planStatus: string
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const {
    user,
    route,
    go,
    logout,
    toast,
    serverToday,
    curMonth,
    adminNotifications,
    adminUnreadCount,
    pendingRemittancesCount,
    markAdminNotificationRead,
    quickRecordOpen,
    setQuickRecordOpen,
  } = useStore()

  const [mobileNav, setMobileNav] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  // Top-bar quick search state
  const [quickQ, setQuickQ] = useState('')
  const [quickItems, setQuickItems] = useState<QuickHolderItem[]>([])
  const [quickOpen, setQuickOpen] = useState(false)
  const quickRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = quickQ.trim()
    if (!t) {
      setQuickItems([])
      return
    }
    const timer = setTimeout(() => {
      api
        .get<{ items: QuickHolderItem[] }>(`/api/admin/holders?quick=1&q=${encodeURIComponent(t)}`)
        .then((res) => setQuickItems(res.items))
        .catch(() => {})
    }, 180)
    return () => clearTimeout(timer)
  }, [quickQ])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) setQuickOpen(false)
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const navItems: { label: string; route: Route; match: Route['name'][]; icon: ReactNode; primary?: boolean; badge?: number }[] = [
    {
      label: 'Plan Holders Ledger',
      route: { name: 'ledger' },
      match: ['ledger', 'holder', 'agent'],
      icon: <BookOpenText size={18} />,
      primary: true,
    },
    { label: 'Dashboard', route: { name: 'dashboard' }, match: ['dashboard'], icon: <LayoutDashboard size={18} /> },
    {
      label: 'Pending Remittances',
      route: { name: 'remittances' },
      match: ['remittances'],
      icon: <ClipboardCheck size={18} />,
      badge: pendingRemittancesCount > 0 ? pendingRemittancesCount : undefined,
    },
    { label: 'Registration', route: { name: 'registration' }, match: ['registration'], icon: <UserPlus size={18} /> },
    { label: 'Plans', route: { name: 'plans' }, match: ['plans'], icon: <Layers size={18} /> },
    { label: 'Agent Management', route: { name: 'agent-management' }, match: ['agent-management'], icon: <Users size={18} /> },
    { label: 'Reports & Audit', route: { name: 'reports' }, match: ['reports'], icon: <FileSpreadsheet size={18} /> },
  ]

  const navigate = (r: Route) => {
    setMobileNav(false)
    go(r)
  }

  const doLogout = async () => {
    await logout()
    toast('Signed out', 'Your administrator session has ended.', 'info')
  }

  const initials = (user?.name || 'Admin Officer')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[264px_1fr]">
      {/* Mobile drawer backdrop */}
      {mobileNav && (
        <div className="no-print fixed inset-0 z-40 bg-ink/40 backdrop-blur-[1px] lg:hidden" onClick={() => setMobileNav(false)} />
      )}

      {/* Persistent Left Sidebar (collapsible on mobile/tablet) */}
      <aside
        className={cx(
          'no-print fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-line bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:translate-x-0',
          mobileNav ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between border-b border-line p-5">
          <div>
            <img src={logo} alt="Diamond Memorial Care Plans, Inc." className="w-full rounded-sm" />
            <p className="mt-2.5 text-[10.5px] leading-snug font-semibold tracking-[0.1em] text-ink/45 uppercase">
              Main Office Portal
            </p>
          </div>
          <button
            onClick={() => setMobileNav(false)}
            className="ml-2 rounded-md p-1.5 text-ink/50 hover:bg-mist lg:hidden"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          <p className="px-3 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-ink/35 uppercase">
            Main Office Menu
          </p>
          {navItems.map((n) => {
            const on = n.match.includes(route.name)
            return (
              <button
                key={n.label}
                onClick={() => navigate(n.route)}
                className={cx(
                  'flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-[14px] font-medium transition-colors',
                  n.primary && !on && 'border border-brand/25 bg-brand-soft/45 text-brand-deep hover:bg-brand-soft',
                  on
                    ? 'border border-brand/30 bg-brand text-white shadow-sm'
                    : !n.primary && 'text-ink/70 hover:bg-mist hover:text-ink',
                )}
              >
                <span className={on ? 'text-white' : n.primary ? 'text-brand' : 'text-ink/45'}>{n.icon}</span>
                <span className="flex-1 truncate">{n.label}</span>
                {n.primary && (
                  <span
                    className={cx(
                      'rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase',
                      on ? 'bg-white/20 text-white' : 'bg-brand-soft text-brand-deep',
                    )}
                  >
                    Main
                  </span>
                )}
                {n.badge !== undefined && (
                  <span
                    className={cx(
                      'rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold',
                      on ? 'bg-white text-brand-deep' : 'bg-amber-soft text-amber',
                    )}
                  >
                    {n.badge}
                  </span>
                )}
              </button>
            )
          })}

          <div className="mt-auto border-t border-line pt-3">
            <button
              onClick={() => setConfirmLogout(true)}
              className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-[14px] font-medium text-ink/65 hover:bg-alert-soft hover:text-alert"
            >
              <LogOut size={18} className="opacity-65" /> Logout
            </button>
          </div>
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Persistent Top Bar */}
        <header className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white/95 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              onClick={() => setMobileNav(true)}
              className="rounded-md border border-line p-2 text-ink/70 hover:bg-mist lg:hidden"
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>

            {/* Top-bar Quick Search jumping directly to holder ledger */}
            <div ref={quickRef} className="relative w-full max-w-md">
              <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/35" />
              <input
                className={cx(inputCls, 'h-9 pl-9 text-[13.5px]')}
                placeholder="Search plan holder by name or number…"
                value={quickQ}
                onFocus={() => setQuickOpen(true)}
                onChange={(e) => {
                  setQuickQ(e.target.value)
                  setQuickOpen(true)
                }}
              />
              {quickOpen && quickQ.trim() !== '' && (
                <div className="absolute top-full right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-lg border border-line bg-white shadow-xl">
                  {quickItems.length === 0 ? (
                    <p className="px-4 py-3 text-[13px] text-ink/50">No matching plan holders found.</p>
                  ) : (
                    <div className="max-h-72 divide-y divide-line/60 overflow-y-auto">
                      {quickItems.map((it) => (
                        <button
                          key={it.id}
                          onClick={() => {
                            setQuickOpen(false)
                            setQuickQ('')
                            go({ name: 'holder', id: it.id })
                          }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-paper"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-medium text-ink">{it.name}</p>
                            <p className="font-mono text-[11.5px] text-ink/50">
                              {it.holderCode} · {it.holderNo} · {it.planName}
                            </p>
                          </div>
                          <Badge>{it.planStatus}</Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="hidden items-center gap-1.5 text-[12.5px] text-ink/55 xl:flex">
              <CalendarDays size={14} /> {fmtDate(serverToday)} · <b className="font-semibold text-ink">{fmtMonth(curMonth)}</b>
            </span>

            {/* Persistent "Record Payment" Shortcut */}
            <Button size="sm" onClick={() => setQuickRecordOpen(true)}>
              <Plus size={15} /> <span className="hidden sm:inline">Record Payment</span>
            </Button>

            {/* Admin Notification Bell (30s polling) */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative grid size-9 place-items-center rounded-md border border-line bg-white text-ink/70 hover:bg-mist hover:text-ink"
                aria-label="Notifications"
              >
                <Bell size={17} />
                {adminUnreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-alert px-1 font-mono text-[10.5px] font-bold text-white">
                    {adminUnreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute top-full right-0 z-40 mt-2 w-[min(370px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">Notifications</p>
                      <p className="text-[11.5px] text-ink/50">Refreshes every 30 seconds</p>
                    </div>
                    {adminUnreadCount > 0 && (
                      <button
                        onClick={() => markAdminNotificationRead()}
                        className="flex items-center gap-1 text-[12px] font-medium text-brand hover:underline"
                      >
                        <CheckCheck size={14} /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 divide-y divide-line/60 overflow-y-auto">
                    {adminNotifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-[13px] text-ink/50">No notifications yet.</p>
                    ) : (
                      adminNotifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={async () => {
                            await markAdminNotificationRead(n.id)
                            setNotifOpen(false)
                            go({ name: 'remittances' })
                          }}
                          className={cx(
                            'flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-paper',
                            !n.isRead && 'bg-brand-soft/35',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[13px] leading-snug font-medium text-ink">{n.message}</span>
                            {!n.isRead && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />}
                          </div>
                          <span className="font-mono text-[11px] text-ink/45">{fmtDateTime(n.createdAt)}</span>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-line bg-paper px-4 py-2.5 text-center">
                    <button
                      onClick={() => {
                        setNotifOpen(false)
                        go({ name: 'remittances' })
                      }}
                      className="text-[12.5px] font-semibold text-brand hover:underline"
                    >
                      Open Pending Remittances ({pendingRemittancesCount})
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="hidden text-right sm:block">
              <p className="text-[13px] font-semibold">{user?.name ?? 'Admin Officer'}</p>
              <p className="text-[11px] text-ink/50">{user?.email ?? 'admin@diamondmemorial.ph'}</p>
            </div>
            <span className="grid size-9 place-items-center rounded-full bg-brand text-[12.5px] font-semibold text-white">
              {initials}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-[1360px] px-5 py-8 lg:px-10">{children}</main>
      </div>

      <Confirm
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={doLogout}
        title="Log out?"
        text="You will need to sign in again to access the Main Office portal."
        confirmLabel="Logout"
        danger
      />

      {quickRecordOpen && <QuickRecordPaymentModal onClose={() => setQuickRecordOpen(false)} />}
    </div>
  )
}

const genRef = (month: string, date: string) =>
  `OR-${month.slice(0, 4)}-${month.slice(5)}${date.slice(8, 10)}-${String(Math.floor(Math.random() * 900) + 100)}`

function QuickRecordPaymentModal({ onClose }: { onClose: () => void }) {
  const { serverToday, curMonth, toast, go, bumpDataVersion, refreshAdminNotifications } = useStore()
  const [search, setSearch] = useState('')
  const [matches, setMatches] = useState<QuickHolderItem[]>([])
  const [detail, setDetail] = useState<HolderDetail | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [month, setMonth] = useState(curMonth)
  const [date, setDate] = useState(serverToday)
  const [amount, setAmount] = useState('')
  const [agentId, setAgentId] = useState('')
  const [ref, setRef] = useState(() => genRef(curMonth, serverToday))
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<Record<string, string>>({})

  useEffect(() => {
    api.get<{ agents: Agent[] }>('/api/admin/agents?status=active').then((r) => setAgents(r.agents)).catch(() => {})
  }, [])

  useEffect(() => {
    const t = search.trim()
    if (!t) {
      setMatches([])
      return
    }
    const timer = setTimeout(() => {
      api
        .get<{ items: QuickHolderItem[] }>(`/api/admin/holders?quick=1&q=${encodeURIComponent(t)}`)
        .then((r) => setMatches(r.items))
        .catch(() => {})
    }, 150)
    return () => clearTimeout(timer)
  }, [search])

  const selectHolder = async (id: number) => {
    try {
      const d = await api.get<HolderDetail>(`/api/admin/holder?id=${id}`)
      setDetail(d)
      setMatches([])
      setSearch(`${d.holder.first} ${d.holder.surname} (${d.holder.holderNo})`)
      const m = d.derived.nextPayment
      setMonth(m)
      setAmount(String(d.holder.plan.monthly))
      setAgentId(String(d.holder.agentId))
      setRef(genRef(m, serverToday))
      setErr({})
    } catch (ex) {
      toast('Error loading plan holder', ex instanceof Error ? ex.message : 'Unable to load holder.', 'error')
    }
  }

  const unpaidOptions = detail
    ? monthRange(detail.holder.regDate.slice(0, 7), addMonth(curMonth, 3)).filter((m) => {
        const row = detail.derived.rows.find((r) => r.month === m)
        return !row || (row.status !== 'Paid' && row.status !== 'Pending')
      })
    : []

  const validate = () => {
    const e: Record<string, string> = {}
    if (!detail) e.holder = 'Select a plan holder first.'
    if (!month) e.month = 'Select an unpaid month.'
    if (!date) e.date = 'Payment date is required.'
    if (!(+amount > 0)) e.amount = 'Enter a valid amount.'
    if (!ref.trim()) e.ref = 'Receipt / OR number is required.'
    setErr(e)
    return Object.keys(e).length === 0
  }

  const submit = async () => {
    if (!detail) return
    setSaving(true)
    try {
      await api.post('/api/admin/payments', {
        holderId: detail.holder.id,
        month,
        date,
        amount: +amount,
        agentId: +agentId,
        ref: ref.trim(),
      })
      toast('Payment Recorded', `${fmtMonth(month)} · ${peso(+amount)} for ${detail.holder.first} ${detail.holder.surname}`)
      const targetId = detail.holder.id
      bumpDataVersion()
      refreshAdminNotifications()
      onClose()
      go({ name: 'holder', id: targetId })
    } catch (ex) {
      toast('Failed to record payment', ex instanceof Error ? ex.message : 'Server error', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Quick Record Payment"
      sub="Search any plan holder and encode a main office payment directly."
      width="max-w-xl"
      footer={
        confirming ? (
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={saving}>
              Back
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving ? 'Recording…' : 'Confirm & Record Payment'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (validate()) setConfirming(true)
              }}
            >
              Review &amp; Confirm
            </Button>
          </>
        )
      }
    >
      {confirming && detail ? (
        <div className="rounded-lg border border-brand/25 bg-brand-soft p-5">
          <p className="font-display text-lg font-semibold">
            Confirm payment of {peso(+amount)} for {detail.holder.first} {detail.holder.surname}?
          </p>
          <p className="mt-1 text-[13.5px] text-ink/70">
            Month: <b>{fmtMonth(month)}</b> · Receipt No.: <span className="font-mono">{ref}</span>. This immediately sets the payment as Paid and recalculates streak and contestability.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="relative sm:col-span-2">
            <Field label="Find Plan Holder *" error={err.holder}>
              <input
                className={cx(inputCls, err.holder && errCls)}
                placeholder="Type plan holder name or DM-XXXX number…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  if (detail) setDetail(null)
                }}
              />
            </Field>
            {matches.length > 0 && !detail && (
              <div className="absolute right-0 left-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-line bg-white shadow-xl">
                {matches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectHolder(m.id)}
                    className="flex w-full items-center justify-between border-b border-line/60 px-3.5 py-2.5 text-left last:border-0 hover:bg-paper"
                  >
                    <div>
                      <p className="text-[13.5px] font-medium">{m.name}</p>
                      <p className="font-mono text-[11.5px] text-ink/50">
                        {m.holderNo} · {m.planName}
                      </p>
                    </div>
                    <Badge>{m.planStatus}</Badge>
                  </button>
                ))}
              </div>
            )}
          </div>

          <Field label="Month Covered *" error={err.month}>
            <select
              className={cx(inputCls, err.month && errCls)}
              value={month}
              disabled={!detail}
              onChange={(e) => {
                setMonth(e.target.value)
                setRef(genRef(e.target.value, date))
              }}
            >
              {unpaidOptions.map((m) => (
                <option key={m} value={m}>
                  {fmtMonth(m)}
                  {m < curMonth ? ' (missed)' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment Date *" error={err.date}>
            <input type="date" className={cx(inputCls, err.date && errCls)} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Amount (₱) *" error={err.amount}>
            <input
              type="number"
              className={cx(inputCls, 'font-mono', err.amount && errCls)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Collected By">
            <select className={inputCls} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Receipt / OR Number *" error={err.ref} className="sm:col-span-2">
            <input className={cx(inputCls, 'font-mono', err.ref && errCls)} value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  )
}
