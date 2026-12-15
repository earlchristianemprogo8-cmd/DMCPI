import { useEffect, useState } from 'react'
import { Users, Wallet, ArrowRight, ClipboardCheck, AlertTriangle, Award, UserPlus } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api'
import { fmtShort, peso, pesoInt } from '../lib/data'
import { useStore } from '../lib/store'
import { Badge, Button, Card, CardHead, PageHead, Skeleton, cx, td, th } from '../components/ui'

type DashboardPayload = {
  curMonth: string
  curMonthLabel: string
  kpis: {
    totalHolders: number
    paidThisMonth: number
    newMembersThisMonth: number
    totalCollectedThisMonth: number
    pendingRemittancesCount: number
    pendingRemittancesAmount: number
    lapsedAccounts: number
    nearingContestabilityCount: number
  }
  overview: {
    active: number
    paidThisMonth: number
    dueOrOverdue: number
    lapsed: number
    contestable: number
  }
  monthlyRevenue: { ym: string; label: string; revenue: number }[]
  planBreakdown: { name: string; count: number }[]
  nearingContestability: {
    id: number
    holderNo: string
    name: string
    planName: string
    streak: number
    required: number
    remaining: number
  }[]
  recentRegistrations: {
    id: number
    holderNo: string
    name: string
    planName: string
    agentName: string
    regDate: string
    planStatus: string
  }[]
  recentPayments: {
    id: number
    code: string
    holderId: number
    holderNo: string
    holderName: string
    amount: number
    date: string
    agentName: string
    status: string
  }[]
}

export default function Dashboard() {
  const { go } = useStore()
  const [data, setData] = useState<DashboardPayload | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .get<DashboardPayload>('/api/admin/dashboard')
      .then((res) => setData(res))
      .finally(() => setLoading(false))
  }, [])

  if (loading || !data) {
    return (
      <>
        <PageHead crumbs={[{ label: 'Admin' }, { label: 'Dashboard' }]} title="Dashboard" sub="Loading live metrics from PostgreSQL…" />
        <Card>
          <Skeleton rows={6} />
        </Card>
      </>
    )
  }

  const { kpis } = data
  const totalHolders = Math.max(1, kpis.totalHolders)
  const maxPlan = Math.max(1, ...data.planBreakdown.map((p) => p.count))

  const cards = [
    {
      l: 'Collected This Month',
      v: peso(kpis.totalCollectedThisMonth),
      sub: `${kpis.paidThisMonth} of ${kpis.totalHolders} holders paid (${data.curMonthLabel})`,
      i: <Wallet size={18} />,
      onClick: () => go({ name: 'ledger' }),
    },
    {
      l: 'Pending Remittances',
      v: kpis.pendingRemittancesCount.toLocaleString(),
      sub: `${peso(kpis.pendingRemittancesAmount)} awaiting approval`,
      i: <ClipboardCheck size={18} />,
      highlight: kpis.pendingRemittancesCount > 0,
      onClick: () => go({ name: 'remittances' }),
    },
    {
      l: 'Lapsed Accounts',
      v: kpis.lapsedAccounts.toLocaleString(),
      sub: '2+ consecutive missed months',
      i: <AlertTriangle size={18} />,
      onClick: () => go({ name: 'ledger' }),
    },
    {
      l: 'Nearing Contestability',
      v: kpis.nearingContestabilityCount.toLocaleString(),
      sub: 'Within 3 months of contestability',
      i: <Award size={18} />,
      onClick: () => go({ name: 'ledger' }),
    },
    {
      l: 'New Members This Month',
      v: kpis.newMembersThisMonth.toLocaleString(),
      sub: `Registered in ${data.curMonthLabel}`,
      i: <UserPlus size={18} />,
      onClick: () => go({ name: 'registration' }),
    },
  ]

  const overviewItems = [
    { l: 'Active', v: data.overview.active, c: 'bg-brand' },
    { l: 'Paid This Month', v: data.overview.paidThisMonth, c: 'bg-leaf' },
    { l: 'Due / Overdue / Pending', v: data.overview.dueOrOverdue, c: 'bg-amber' },
    { l: 'Lapsed', v: data.overview.lapsed, c: 'bg-ink/40' },
    { l: 'Contestable', v: data.overview.contestable, c: 'bg-brand-deep' },
  ]

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Admin' }, { label: 'Dashboard' }]}
        title="Dashboard"
        sub={`Live main office overview for ${data.curMonthLabel}.`}
        action={
          <>
            {kpis.pendingRemittancesCount > 0 && (
              <Button variant="subtle" onClick={() => go({ name: 'remittances' })}>
                <ClipboardCheck size={16} /> Review Pending ({kpis.pendingRemittancesCount})
              </Button>
            )}
            <Button onClick={() => go({ name: 'ledger' })}>
              Open Plan Holders Ledger <ArrowRight size={16} />
            </Button>
          </>
        }
      />

      {/* 5 Requested At-a-Glance Widgets */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((k) => (
          <button
            key={k.l}
            onClick={k.onClick}
            className={cx(
              'rounded-lg border bg-white p-5 text-left transition hover:border-brand hover:shadow-sm',
              k.highlight ? 'border-amber/60 bg-amber-soft/20' : 'border-line',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-[0.08em] text-ink/55 uppercase">{k.l}</p>
              <span className={k.highlight ? 'text-amber' : 'text-brand'}>{k.i}</span>
            </div>
            <p className="mt-4 font-display text-[30px] leading-none font-semibold tabular-nums">{k.v}</p>
            <p className="mt-2 text-[12px] text-ink/55">{k.sub}</p>
          </button>
        ))}
      </div>

      <Card className="mt-5 p-5">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-[11.5px] font-semibold tracking-[0.08em] text-ink/50 uppercase">
            Payment Status Overview ({kpis.totalHolders} total plan holders)
          </p>
          <span className="flex items-center gap-1.5 text-xs text-ink/55">
            <Users size={14} /> Active vs Lapsed
          </span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-mist">
          <span className="bg-brand" style={{ width: `${(data.overview.active / totalHolders) * 100}%` }} />
          <span className="bg-ink/35" style={{ width: `${(data.overview.lapsed / totalHolders) * 100}%` }} />
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {overviewItems.map((o) => (
            <div key={o.l} className="border-l-2 border-line pl-3">
              <p className="flex items-center gap-2 text-[12.5px] text-ink/60">
                <span className={cx('size-2 rounded-full', o.c)} />
                {o.l}
              </p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{o.v}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.7fr_1fr]">
        <Card>
          <CardHead title="Monthly Revenue" sub="Approved collections over the last 9 months" />
          <div className="h-[280px] p-4 pr-6">
            <ResponsiveContainer>
              <BarChart data={data.monthlyRevenue} margin={{ left: 8 }}>
                <CartesianGrid vertical={false} stroke="#e7ecea" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#0d242999' }} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: '#0d242999' }}
                  tickFormatter={(v) => pesoInt(v)}
                  width={68}
                />
                <Tooltip
                  cursor={{ fill: '#eef2f1' }}
                  formatter={(v) => [peso(Number(v)), 'Revenue']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #dde4e2', fontSize: 13 }}
                />
                <Bar dataKey="revenue" fill="#0f6b7a" radius={[3, 3, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHead title="Most Subscribed Plans" sub="Subscribers per plan" />
          <div className="space-y-5 p-5">
            {data.planBreakdown.map((p, i) => (
              <div key={p.name}>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="text-[13.5px] font-semibold tracking-wide">{p.name}</span>
                  <span className="font-mono text-[13px] text-ink/60">
                    {p.count} · {Math.round((p.count / totalHolders) * 100)}%
                  </span>
                </div>
                <div className="h-6 rounded bg-mist">
                  <div
                    className={cx('h-full rounded', i === 0 ? 'bg-brand' : 'bg-brand/45')}
                    style={{ width: `${(p.count / maxPlan) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {data.nearingContestability.length > 0 && (
        <Card className="mt-5">
          <CardHead
            title="Plan Holders Nearing Contestability"
            sub="Active accounts within 3 paid months of reaching contestability"
            action={
              <Button size="sm" variant="ghost" onClick={() => go({ name: 'ledger' })}>
                View full ledger
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Plan Holder No.', 'Plan Holder', 'Plan', 'Current Streak', 'Remaining Months', 'Action'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.nearingContestability.map((h) => (
                  <tr key={h.id} className="hover:bg-paper">
                    <td className={cx(td, 'font-mono text-[12.5px] text-ink/65')}>{h.holderNo}</td>
                    <td className={cx(td, 'font-medium')}>{h.name}</td>
                    <td className={td}>{h.planName}</td>
                    <td className={cx(td, 'font-mono')}>
                      {h.streak} / {h.required}
                    </td>
                    <td className={td}>
                      <Badge tone="teal">
                        {h.remaining} month{h.remaining !== 1 ? 's' : ''} left
                      </Badge>
                    </td>
                    <td className={td}>
                      <Button size="sm" variant="subtle" onClick={() => go({ name: 'holder', id: h.id })}>
                        Open Ledger
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHead
            title="Recent Registrations"
            action={
              <Button size="sm" variant="ghost" onClick={() => go({ name: 'registration' })}>
                New registration
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Plan Holder', 'Plan', 'Agent', 'Registration Date', 'Status'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.recentRegistrations.map((h) => (
                  <tr key={h.id} className="cursor-pointer hover:bg-paper" onClick={() => go({ name: 'holder', id: h.id })}>
                    <td className={cx(td, 'font-medium')}>{h.name}</td>
                    <td className={td}>{h.planName}</td>
                    <td className={td}>{h.agentName}</td>
                    <td className={td}>{fmtShort(h.regDate)}</td>
                    <td className={td}>
                      <Badge>{h.planStatus}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHead
            title="Recent Approved Payments"
            action={
              <Button size="sm" variant="ghost" onClick={() => go({ name: 'reports' })}>
                View reports
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Plan Holder', 'Amount', 'Payment Date', 'Agent', 'Status'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.recentPayments.map((p) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-paper" onClick={() => go({ name: 'holder', id: p.holderId })}>
                    <td className={cx(td, 'font-medium')}>{p.holderName}</td>
                    <td className={cx(td, 'font-mono')}>{peso(p.amount)}</td>
                    <td className={td}>{fmtShort(p.date)}</td>
                    <td className={td}>{p.agentName}</td>
                    <td className={td}>
                      <Badge>Paid</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  )
}
