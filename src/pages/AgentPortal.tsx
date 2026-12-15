import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bell,
  Briefcase,
  CheckCircle2,
  CheckCheck,
  Clock,
  LogOut,
  Menu,
  Search,
  Wallet,
  AlertTriangle,
  X,
  RotateCcw,
} from 'lucide-react'
import logo from '../assets/logo.jpg'
import { api } from '../lib/api'
import { fmtDate, fmtDateTime, fmtMonth, fmtMonthShort, fmtShort, peso, type LedgerRow } from '../lib/data'
import { useStore } from '../lib/store'
import { Badge, Button, Card, CardHead, Confirm, ContestBar, Empty, Field, Info2, Modal, PageHead, Skeleton, cx, errCls, inputCls, td, th } from '../components/ui'

type CollectionItem = {
  holderId: number
  holderNo: string
  name: string
  planName: string
  monthlyPremium: number
  dueMonth: string
  collectionStatus: 'Unpaid' | 'Pending Remittance' | 'Paid' | 'Overdue' | 'Rejected'
  planStatus: 'Active' | 'Lapsed'
  streak: number
  required: number
  pendingPayment: {
    id: number
    code: string
    month: string
    amount: number
    date: string
    note: string | null
    ref: string | null
  } | null
  rejectedPayment: {
    id: number
    month: string
    amount: number
    reason: string | null
  } | null
}

type CollectionsPayload = {
  curMonth: string
  curMonthLabel: string
  summary: {
    assignedCount: number
    totalToCollect: number
    totalPendingRemittance: number
    totalRemittedApproved: number
    overdueCount: number
  }
  items: CollectionItem[]
}

type AgentHolderPayload = {
  holder: {
    id: number
    holderNo: string
    name: string
    planName: string
    monthlyPremium: number
    regDate: string
  }
  derived: {
    streak: number
    required: number
    completed: boolean
    lapsed: boolean
    planStatus: 'Active' | 'Lapsed'
    paymentStatus: string
    contestStatus: string
    lastPaymentDate: string | null
    nextPayment: string
    rows: LedgerRow[]
  }
}

export function AgentShell({ children }: { children: React.ReactNode }) {
  const { user, go, logout, toast, serverToday, curMonth, agentNotifications, agentUnreadCount, markAgentNotificationRead } = useStore()
  const [mobileNav, setMobileNav] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const doLogout = async () => {
    await logout()
    toast('Signed out', 'Your agent session has ended.', 'info')
  }

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[256px_1fr]">
      {mobileNav && <div className="fixed inset-0 z-40 bg-ink/40 lg:hidden" onClick={() => setMobileNav(false)} />}

      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-[256px] flex-col border-r border-line bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:translate-x-0',
          mobileNav ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between border-b border-line p-5">
          <div>
            <img src={logo} alt="Diamond Memorial Care Plans, Inc." className="w-full rounded-sm" />
            <p className="mt-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-ink/45 uppercase">Field Agent Portal</p>
          </div>
          <button onClick={() => setMobileNav(false)} className="rounded-md p-1.5 text-ink/50 hover:bg-mist lg:hidden">
            <X size={18} />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-3">
          <p className="px-3 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-ink/35 uppercase">Agent Menu</p>
          <button
            onClick={() => {
              setMobileNav(false)
              go({ name: 'agent-collections' })
            }}
            className="flex items-center gap-3 rounded-md border border-brand/30 bg-brand px-3 py-2.5 text-left text-[14px] font-medium text-white shadow-sm"
          >
            <Briefcase size={18} /> My Collections
          </button>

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
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-white/95 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileNav(true)} className="rounded-md border border-line p-2 text-ink/70 lg:hidden">
              <Menu size={18} />
            </button>
            <span className="text-[13px] text-ink/60">
              {fmtDate(serverToday)} · Collection month <b className="text-ink">{fmtMonth(curMonth)}</b>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div ref={notifRef} className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative grid size-9 place-items-center rounded-md border border-line bg-white text-ink/70 hover:bg-mist"
                aria-label="Agent notifications"
              >
                <Bell size={17} />
                {agentUnreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-brand px-1 font-mono text-[10.5px] font-bold text-white">
                    {agentUnreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute top-full right-0 z-40 mt-2 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <p className="text-sm font-semibold">Remittance Updates</p>
                    {agentUnreadCount > 0 && (
                      <button onClick={() => markAgentNotificationRead()} className="flex items-center gap-1 text-xs font-medium text-brand hover:underline">
                        <CheckCheck size={14} /> Mark read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 divide-y divide-line/60 overflow-y-auto">
                    {agentNotifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-[13px] text-ink/50">No remittance updates yet.</p>
                    ) : (
                      agentNotifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={async () => {
                            await markAgentNotificationRead(n.id)
                            setNotifOpen(false)
                          }}
                          className={cx('flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-paper', !n.isRead && 'bg-brand-soft/30')}
                        >
                          <span className="text-[13px] font-medium text-ink">{n.message}</span>
                          <span className="font-mono text-[11px] text-ink/45">{fmtDateTime(n.createdAt)}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden text-right sm:block">
              <p className="text-[13px] font-semibold">{user?.name}</p>
              <p className="font-mono text-[11px] text-ink/50">{user?.code} · Field Agent</p>
            </div>
            <span className="grid size-9 place-items-center rounded-full bg-brand-deep text-[12.5px] font-semibold text-white">
              {(user?.name || 'AG')
                .split(' ')
                .map((x) => x[0])
                .join('')
                .slice(0, 2)}
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-[1280px] px-5 py-8 lg:px-10">{children}</main>
      </div>

      <Confirm
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={doLogout}
        title="Log out?"
        text="End your agent session?"
        confirmLabel="Logout"
        danger
      />
    </div>
  )
}

export function AgentCollections() {
  const { go, toast, serverToday } = useStore()
  const [filter, setFilter] = useState<'all' | 'due' | 'overdue' | 'pending' | 'paid'>('all')
  const [q, setQ] = useState('')
  const [data, setData] = useState<CollectionsPayload | null>(null)
  const [loading, setLoading] = useState(true)

  const [collectTarget, setCollectTarget] = useState<CollectionItem | null>(null)
  const [cancelId, setCancelId] = useState<number | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    const params = new URLSearchParams({ filter, q })
    api
      .get<CollectionsPayload>(`/api/agent/collections?${params.toString()}`)
      .then((res) => setData(res))
      .catch((ex) => toast('Error', ex instanceof Error ? ex.message : 'Unable to load collections.', 'error'))
      .finally(() => setLoading(false))
  }, [filter, q, toast])

  useEffect(() => {
    const t = setTimeout(load, 120)
    return () => clearTimeout(t)
  }, [load])

  const cancelPending = async () => {
    if (!cancelId) return
    try {
      await api.post('/api/agent/cancel', { paymentId: cancelId })
      toast('Pending collection cancelled', 'The month is back to unpaid.', 'info')
      load()
    } catch (ex) {
      toast('Cancel failed', ex instanceof Error ? ex.message : 'Unable to cancel.', 'error')
    }
  }

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Agent Portal' }, { label: 'My Collections' }]}
        title="My Collections"
        sub={data ? `Plan holders assigned to you · ${data.curMonthLabel}` : 'Assigned plan holders due for collection'}
      />

      {data && (
        <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Total to Collect', peso(data.summary.totalToCollect), `${data.summary.assignedCount} assigned holders`, <Wallet size={18} />],
            ['Pending Remittance', peso(data.summary.totalPendingRemittance), 'Awaiting admin cash acceptance', <Clock size={18} />],
            ['Remitted & Approved', peso(data.summary.totalRemittedApproved), `Approved for ${data.curMonthLabel}`, <CheckCircle2 size={18} />],
            ['Overdue Accounts', data.summary.overdueCount.toLocaleString(), 'Missed past month(s)', <AlertTriangle size={18} />],
          ].map(([l, v, sub, icon]) => (
            <Card key={l as string} className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-[0.08em] text-ink/55 uppercase">{l}</p>
                <span className="text-brand">{icon}</span>
              </div>
              <p className="mt-3 font-display text-[28px] leading-none font-semibold tabular-nums">{v}</p>
              <p className="mt-2 text-[12px] text-ink/50">{sub}</p>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
          <div className="flex flex-wrap gap-1.5 rounded-lg bg-mist p-1">
            {(
              [
                ['all', 'All Assigned'],
                ['due', 'Due This Month'],
                ['overdue', 'Overdue'],
                ['pending', 'Pending'],
                ['paid', 'Paid'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cx(
                  'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
                  filter === k ? 'bg-white text-ink shadow-sm' : 'text-ink/60 hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/35" />
            <input
              className={inputCls + ' h-9 pl-9'}
              placeholder="Search assigned plan holder…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {loading || !data ? (
          <Skeleton rows={5} />
        ) : data.items.length === 0 ? (
          <Empty title="No assigned plan holders in this view" text="Try switching the collection filter or clearing search." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Plan Holder Name', 'Plan', 'Monthly Premium', 'Due Month', 'Status', 'Notes / Rejection', 'Actions'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => (
                  <tr key={it.holderId} className="hover:bg-paper">
                    <td className={td}>
                      <p className="font-medium">{it.name}</p>
                      <p className="font-mono text-[11.5px] text-ink/45">{it.holderNo}</p>
                    </td>
                    <td className={td}>{it.planName}</td>
                    <td className={cx(td, 'font-mono')}>{peso(it.monthlyPremium)}</td>
                    <td className={td}>{fmtMonth(it.dueMonth)}</td>
                    <td className={td}>
                      <Badge>{it.collectionStatus}</Badge>
                    </td>
                    <td className={cx(td, 'max-w-[220px] truncate text-[12.5px]')}>
                      {it.collectionStatus === 'Rejected' && it.rejectedPayment?.reason ? (
                        <span className="text-alert">Rejected: {it.rejectedPayment.reason}</span>
                      ) : it.pendingPayment ? (
                        <span className="text-amber">Waiting admin cash check ({it.pendingPayment.code})</span>
                      ) : (
                        <span className="text-ink/45">—</span>
                      )}
                    </td>
                    <td className={td}>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => go({ name: 'agent-holder', id: it.holderId })}>
                          Ledger
                        </Button>
                        {(it.collectionStatus === 'Unpaid' || it.collectionStatus === 'Overdue' || it.collectionStatus === 'Rejected') && (
                          <Button size="sm" onClick={() => setCollectTarget(it)}>
                            Mark as Paid
                          </Button>
                        )}
                        {it.pendingPayment && (
                          <Button size="sm" variant="ghost" className="text-alert hover:!bg-alert-soft" onClick={() => setCancelId(it.pendingPayment!.id)}>
                            <RotateCcw size={13} /> Cancel Pending
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {collectTarget && (
        <AgentCollectModal
          holderId={collectTarget.holderId}
          holderName={collectTarget.name}
          holderNo={collectTarget.holderNo}
          defaultMonth={collectTarget.dueMonth}
          defaultAmount={collectTarget.monthlyPremium}
          serverToday={serverToday}
          onClose={() => setCollectTarget(null)}
          onSaved={() => {
            setCollectTarget(null)
            load()
          }}
        />
      )}

      <Confirm
        open={!!cancelId}
        onClose={() => setCancelId(null)}
        onConfirm={cancelPending}
        title="Cancel pending collection?"
        text="Only pending submissions not yet acted on by Admin can be cancelled."
        confirmLabel="Yes, cancel submission"
        danger
      />
    </>
  )
}

export function AgentHolderLedger({ id }: { id: number }) {
  const { go, toast, serverToday } = useStore()
  const [data, setData] = useState<AgentHolderPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [collectMonth, setCollectMonth] = useState<string | null>(null)
  const [cancelId, setCancelId] = useState<number | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    api
      .get<AgentHolderPayload>(`/api/agent/holder?id=${id}`)
      .then((res) => setData(res))
      .catch((ex) => {
        toast('Access denied', ex instanceof Error ? ex.message : 'Unable to view plan holder.', 'error')
        go({ name: 'agent-collections' })
      })
      .finally(() => setLoading(false))
  }, [id, go, toast])

  useEffect(() => {
    load()
  }, [load])

  const cancelPending = async () => {
    if (!cancelId) return
    try {
      await api.post('/api/agent/cancel', { paymentId: cancelId })
      toast('Pending collection cancelled', 'Month returned to unpaid.', 'info')
      load()
    } catch (ex) {
      toast('Cancel failed', ex instanceof Error ? ex.message : 'Unable to cancel.', 'error')
    }
  }

  if (loading || !data) {
    return (
      <Card>
        <Skeleton rows={5} />
      </Card>
    )
  }

  const { holder: h, derived: d } = data
  const calendarRows = [...d.rows].reverse()
  const rejectedNotices = d.rows.filter((r) => r.status === 'Rejected' && r.rejectedPayment?.reason)

  return (
    <>
      <Button variant="outline" size="sm" className="mb-4" onClick={() => go({ name: 'agent-collections' })}>
        <ArrowLeft size={15} /> Back to My Collections
      </Button>

      <PageHead
        crumbs={[{ label: 'My Collections', onClick: () => go({ name: 'agent-collections' }) }, { label: h.holderNo }]}
        title={h.name}
        sub={`${h.holderNo} · ${h.planName} (${peso(h.monthlyPremium)}/mo)`}
        action={
          <Button onClick={() => setCollectMonth(d.nextPayment)}>
            <CheckCircle2 size={16} /> Mark as Paid
          </Button>
        }
      />

      {rejectedNotices.length > 0 && (
        <div className="mb-5 flex gap-3 rounded-lg border border-alert/25 bg-alert-soft p-4 text-alert">
          <AlertTriangle size={20} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Payment Rejected by Main Office</p>
            <p className="text-[13.5px]">
              {fmtMonth(rejectedNotices[0].month)}: {rejectedNotices[0].rejectedPayment?.reason}. Please verify cash and resubmit.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-5">
          <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3">
            <Info2 label="Plan" value={h.planName} />
            <Info2 label="Amount Due" value={peso(h.monthlyPremium)} mono />
            <Info2 label="Plan Status" value={<Badge>{d.planStatus}</Badge>} />
            <Info2 label="Payment Status" value={<Badge>{d.paymentStatus}</Badge>} />
            <Info2 label="Last Approved Date" value={d.lastPaymentDate ? fmtDate(d.lastPaymentDate) : '—'} />
            <Info2 label="Next Due Month" value={fmtMonth(d.nextPayment)} />
          </dl>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-display text-lg font-semibold">Contestability Streak</p>
            <Badge>{d.contestStatus}</Badge>
          </div>
          <ContestBar value={d.streak} required={d.required} lapsed={d.lapsed} />
          <p className="mt-3 text-[12.5px] text-ink/55">
            Pending collections turn yellow and do not advance the streak until accepted by the Main Office.
          </p>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHead title="Monthly Payment Grid" sub="Tap any unpaid month to submit cash collection as Pending Remittance" />
        <div className="grid grid-cols-2 gap-2.5 p-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {calendarRows.map((r) => {
            const canCollect = r.status === 'Due' || r.status === 'Missed' || r.status === 'Lapsed' || r.status === 'Rejected'
            return (
              <div
                key={r.month}
                className={cx(
                  'flex flex-col justify-between rounded-lg border p-3',
                  r.status === 'Paid'
                    ? 'border-leaf/30 bg-leaf-soft/45'
                    : r.status === 'Pending'
                      ? 'border-amber/40 bg-amber-soft/55'
                      : r.status === 'Rejected' || r.status === 'Missed'
                        ? 'border-alert/35 bg-alert-soft/45'
                        : 'border-line bg-paper',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[12px] font-semibold">{fmtMonthShort(r.month)}</span>
                  <Badge>{r.status === 'Pending' ? 'Pending' : r.status}</Badge>
                </div>
                <p className="mt-2 font-mono text-[12px] text-ink/70">{peso(r.payment?.amount ?? h.monthlyPremium)}</p>
                {canCollect && (
                  <button
                    onClick={() => setCollectMonth(r.month)}
                    className="mt-2 w-full rounded border border-brand/30 bg-white px-2 py-1 text-[11.5px] font-semibold text-brand-deep hover:bg-brand hover:text-white"
                  >
                    Mark as Paid
                  </button>
                )}
                {r.status === 'Pending' && r.payment && (
                  <button
                    onClick={() => setCancelId(r.payment!.id)}
                    className="mt-2 w-full rounded border border-alert/30 bg-white px-2 py-1 text-[11.5px] font-semibold text-alert hover:bg-alert hover:text-white"
                  >
                    Cancel Pending
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      <Card className="mt-5">
        <CardHead title="Collection Ledger" />
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                {['Month Covered', 'Date', 'Amount', 'Reference / Note', 'Status', 'Action'].map((c) => (
                  <th key={c} className={th}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.month} className="hover:bg-paper">
                  <td className={td}>{fmtMonth(r.month)}</td>
                  <td className={td}>{r.payment ? fmtShort(r.payment.date) : '—'}</td>
                  <td className={cx(td, 'font-mono')}>{r.payment ? peso(r.payment.amount) : peso(h.monthlyPremium)}</td>
                  <td className={cx(td, 'max-w-[240px] truncate text-[12.5px] text-ink/65')}>
                    {r.status === 'Rejected' && r.rejectedPayment?.reason
                      ? `Rejected: ${r.rejectedPayment.reason}`
                      : r.payment?.ref || r.payment?.note || '—'}
                  </td>
                  <td className={td}>
                    <Badge>{r.status === 'Pending' ? 'Pending Remittance' : r.status}</Badge>
                  </td>
                  <td className={td}>
                    {r.status === 'Pending' && r.payment ? (
                      <Button size="sm" variant="ghost" className="text-alert hover:!bg-alert-soft" onClick={() => setCancelId(r.payment!.id)}>
                        Cancel Pending
                      </Button>
                    ) : r.status !== 'Paid' ? (
                      <Button size="sm" onClick={() => setCollectMonth(r.month)}>
                        Mark as Paid
                      </Button>
                    ) : (
                      <span className="text-xs text-ink/40">Approved</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {collectMonth && (
        <AgentCollectModal
          holderId={h.id}
          holderName={h.name}
          holderNo={h.holderNo}
          defaultMonth={collectMonth}
          defaultAmount={h.monthlyPremium}
          serverToday={serverToday}
          onClose={() => setCollectMonth(null)}
          onSaved={() => {
            setCollectMonth(null)
            load()
          }}
        />
      )}

      <Confirm
        open={!!cancelId}
        onClose={() => setCancelId(null)}
        onConfirm={cancelPending}
        title="Cancel pending collection?"
        text="This cancels your pending remittance submission so you can re-enter it if needed."
        confirmLabel="Cancel Submission"
        danger
      />
    </>
  )
}

function AgentCollectModal({
  holderId,
  holderName,
  holderNo,
  defaultMonth,
  defaultAmount,
  serverToday,
  onClose,
  onSaved,
}: {
  holderId: number
  holderName: string
  holderNo: string
  defaultMonth: string
  defaultAmount: number
  serverToday: string
  onClose: () => void
  onSaved: () => void
}) {
  const { toast } = useStore()
  const [amount, setAmount] = useState(String(defaultAmount))
  const [paymentDate, setPaymentDate] = useState(serverToday)
  const [receiptNo, setReceiptNo] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!(+amount > 0)) {
      setErr('Enter a valid amount collected.')
      return
    }
    if (!paymentDate) {
      setErr('Collection date is required.')
      return
    }
    setErr('')
    setSaving(true)
    try {
      await api.post('/api/agent/collect', {
        holderId,
        month: defaultMonth,
        amount: +amount,
        paymentDate,
        receiptNo: receiptNo.trim(),
        note: note.trim(),
      })
      toast('Saved as Pending Remittance', `${holderName} · ${fmtMonth(defaultMonth)} — awaiting Main Office acceptance.`)
      onSaved()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to submit collection.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Record Cash Collection"
      sub={`${holderName} (${holderNo}) · ${fmtMonth(defaultMonth)}`}
      width="max-w-lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? 'Submitting…' : 'Submit Pending Remittance'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-md bg-amber-soft/60 p-3 text-[12.5px] text-amber">
          This payment will be saved as <b>Pending Remittance</b>. Streak and contestability only update once the Main Office accepts your cash turnover.
        </div>
        {err && <div className="rounded-md border border-alert/25 bg-alert-soft px-3 py-2 text-xs text-alert">{err}</div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount Collected (₱) *">
            <input
              type="number"
              step="0.01"
              className={cx(inputCls, 'font-mono', err && errCls)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Collection Date *">
            <input type="date" className={inputCls} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
          </Field>
          <Field label="Receipt / Reference No. (Optional)" className="sm:col-span-2">
            <input
              className={inputCls + ' font-mono'}
              placeholder="Optional provisional receipt number"
              value={receiptNo}
              onChange={(e) => setReceiptNo(e.target.value)}
            />
          </Field>
          <Field label="Optional Note" className="sm:col-span-2">
            <textarea
              rows={2}
              className={inputCls + ' h-auto py-2'}
              placeholder="e.g. Collected in person at Brgy. Parian"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  )
}
