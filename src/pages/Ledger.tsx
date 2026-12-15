import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Search,
  Users,
  UserRound,
  Plus,
  AlertTriangle,
  Eye,
  Pencil,
  Receipt,
  Phone,
  Mail,
  MapPin,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Upload,
  FileText,
  Trash2,
  CheckCircle2,
  Calendar,
} from 'lucide-react'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import {
  addMonth,
  ageAt,
  contestLabel,
  fmtDate,
  fmtDateTime,
  fmtMonth,
  fmtMonthShort,
  fmtShort,
  holderAddress,
  holderFull,
  holderName,
  monthRange,
  peso,
  type Agent,
  type HolderDetail,
  type HolderListItem,
  type Payment,
  type Plan,
} from '../lib/data'
import {
  Badge,
  Button,
  Card,
  CardHead,
  Confirm,
  ContestBar,
  Empty,
  Field,
  Info2,
  Modal,
  PageHead,
  Skeleton,
  Tabs,
  cx,
  errCls,
  inputCls,
  td,
  th,
} from '../components/ui'

const sel = inputCls + ' pr-8'

export default function Ledger({ tab = 'holders' }: { tab?: 'holders' | 'agents' }) {
  const { go } = useStore()
  return (
    <>
      <PageHead
        crumbs={[{ label: 'Main Office' }, { label: 'Plan Holders Ledger' }]}
        title="Plan Holders Ledger"
        sub="Central record of plan holders, assigned agents, monthly payment grids, and vault documents."
      />
      <Tabs
        value={tab}
        onChange={(t) => go({ name: 'ledger', tab: t })}
        items={[
          { value: 'holders', label: 'Search Plan Holder', icon: <UserRound size={16} /> },
          { value: 'agents', label: 'Search Agent', icon: <Users size={16} /> },
        ]}
      />
      <div className="mt-5">{tab === 'holders' ? <HolderSearch /> : <AgentSearch />}</div>
    </>
  )
}

function HolderSearch() {
  const { go } = useStore()
  const [q, setQ] = useState('')
  const [plan, setPlan] = useState('')
  const [pay, setPay] = useState('')
  const [agentId, setAgentId] = useState('')
  const [from, setFrom] = useState('')
  const [life, setLife] = useState('')
  const [month, setMonth] = useState('')
  const [sortBy, setSortBy] = useState('lastPayment')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)

  const [items, setItems] = useState<HolderListItem[]>([])
  const [total, setTotal] = useState(0)
  const [totalAll, setTotalAll] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [agents, setAgents] = useState<Agent[]>([])
  const [plans, setPlans] = useState<Plan[]>([])

  useEffect(() => {
    api.get<{ agents: Agent[] }>('/api/admin/agents').then((r) => setAgents(r.agents)).catch(() => {})
    api.get<{ plans: Plan[] }>('/api/admin/plans').then((r) => setPlans(r.plans)).catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams({
      q,
      plan,
      paymentStatus: pay,
      agentId,
      regFrom: from,
      planStatus: life,
      month,
      sortBy,
      sortDir,
      page: String(page),
      pageSize: String(pageSize),
    })
    const timer = setTimeout(() => {
      api
        .get<{ items: HolderListItem[]; total: number; totalAll: number; totalPages: number }>(`/api/admin/holders?${params.toString()}`)
        .then((res) => {
          setItems(res.items)
          setTotal(res.total)
          setTotalAll(res.totalAll)
          setTotalPages(res.totalPages)
        })
        .finally(() => setLoading(false))
    }, 150)
    return () => clearTimeout(timer)
  }, [q, plan, pay, agentId, from, life, month, sortBy, sortDir, page, pageSize])

  const reset = () => {
    setQ('')
    setPlan('')
    setPay('')
    setAgentId('')
    setFrom('')
    setLife('')
    setMonth('')
    setPage(1)
  }

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(col)
      setSortDir('asc')
    }
    setPage(1)
  }

  const sortHead = (col: string, label: string) => (
    <th key={col} className={cx(th, 'sticky top-0 z-10 cursor-pointer select-none hover:text-ink')} onClick={() => toggleSort(col)}>
      <span className="inline-flex items-center gap-1">
        {label}
        <ArrowUpDown size={12} className={sortBy === col ? 'text-brand' : 'opacity-35'} />
      </span>
    </th>
  )

  return (
    <Card>
      <div className="grid gap-3 border-b border-line p-5 md:grid-cols-2 xl:grid-cols-4">
        <div className="relative xl:col-span-2">
          <Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/35" />
          <input
            className={inputCls + ' pl-9'}
            placeholder="Search by Plan Holder ID (PH-0001), Name, or DM-XXXX…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
          />
        </div>
        <select
          className={sel}
          value={plan}
          onChange={(e) => {
            setPlan(e.target.value)
            setPage(1)
          }}
        >
          <option value="">All plan types</option>
          {plans.map((p) => (
            <option key={p.id} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          className={sel}
          value={agentId}
          onChange={(e) => {
            setAgentId(e.target.value)
            setPage(1)
          }}
        >
          <option value="">All agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select
          className={sel}
          value={life}
          onChange={(e) => {
            setLife(e.target.value)
            setPage(1)
          }}
        >
          <option value="">Account Status (Active / Lapsed)</option>
          <option value="Active">Active</option>
          <option value="Lapsed">Lapsed</option>
        </select>
        <select
          className={sel}
          value={pay}
          onChange={(e) => {
            setPay(e.target.value)
            setPage(1)
          }}
        >
          <option value="">Payment Status (All)</option>
          {['Up to Date', 'Due', 'Pending', 'Overdue', 'Lapsed'].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <input
          type="month"
          title="Filter active billing month"
          className={inputCls}
          value={month}
          onChange={(e) => {
            setMonth(e.target.value)
            setPage(1)
          }}
        />
        <input
          type="date"
          title="Registered on or after"
          className={inputCls}
          value={from}
          onChange={(e) => {
            setFrom(e.target.value)
            setPage(1)
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 text-[13px] text-ink/55">
        <span>
          Showing {items.length} of {total} filtered ({totalAll} total plan holders)
        </span>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-xs">
            Rows
            <select
              className="rounded border border-line bg-white px-2 py-1 text-xs"
              value={pageSize}
              onChange={(e) => {
                setPageSize(+e.target.value)
                setPage(1)
              }}
            >
              {[10, 12, 25, 50].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button onClick={reset} className="font-medium text-brand hover:underline">
            Clear filters
          </button>
        </div>
      </div>

      {loading ? (
        <Skeleton rows={6} />
      ) : items.length === 0 ? (
        <Empty
          title="No plan holders match"
          text="Adjust the search or filters."
          action={
            <Button variant="outline" onClick={reset}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="max-h-[600px] overflow-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {sortHead('holderNo', 'Plan Holder ID')}
                  {sortHead('name', 'Plan Holder')}
                  <th className={cx(th, 'sticky top-0 z-10 px-3')}>Birth Date</th>
                  {sortHead('plan', 'Plan')}
                  {sortHead('agent', 'Agent')}
                  {sortHead('monthly', 'Monthly')}
                  {sortHead('lastPayment', 'Last Payment')}
                  {sortHead('streak', 'Streak')}
                  {sortHead('status', 'Status')}
                  <th className={cx(th, 'sticky top-0 z-10 px-3')}>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((h) => (
                  <tr
                    key={h.id}
                    className="cursor-pointer hover:bg-paper"
                    onClick={() => go({ name: 'holder', id: h.id })}
                  >
                    <td className={cx(td, 'px-3 font-mono text-[12.5px] text-ink/75')}>
                      <span className="font-semibold text-brand-deep">{h.holderCode}</span>
                      <span className="block text-[11px] text-ink/45">{h.holderNo}</span>
                    </td>
                    <td className={cx(td, 'px-3 font-medium')}>{h.name}</td>
                    <td className={cx(td, 'px-3 text-[12.5px]')}>{fmtShort(h.birthDate)}</td>
                    <td className={cx(td, 'px-3')}>{h.planName}</td>
                    <td className={cx(td, 'px-3')}>{h.agentName}</td>
                    <td className={cx(td, 'px-3 font-mono')}>{peso(h.monthlyPremium)}</td>
                    <td className={cx(td, 'px-3')}>{h.lastPaymentDate ? fmtShort(h.lastPaymentDate) : '—'}</td>
                    <td className={cx(td, 'px-3')}>
                      <span className={cx('font-mono text-[12.5px]', h.completed && 'font-semibold text-leaf')}>
                        {Math.min(h.streak, h.required)}/{h.required}
                      </span>
                    </td>
                    <td className={cx(td, 'px-3')}>
                      <div className="flex flex-col items-start gap-1">
                        <Badge>{h.planStatus}</Badge>
                        <span className="text-[11px] text-ink/55">{h.monthStatus ?? h.paymentStatus}</span>
                      </div>
                    </td>
                    <td className={cx(td, 'px-3')} onClick={(e) => e.stopPropagation()}>
                      <Button size="sm" variant="subtle" onClick={() => go({ name: 'holder', id: h.id })}>
                        Open
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-ink/60">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft size={15} /> Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        </>
      )}
    </Card>
  )
}

function AgentSearch() {
  const { go } = useStore()
  const [q, setQ] = useState('')
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .get<{ agents: Agent[] }>('/api/admin/agents')
      .then((r) => setAgents(r.agents))
      .finally(() => setLoading(false))
  }, [])

  const t = q.toLowerCase().replace(/\s/g, '')
  const rows = agents.filter(
    (a) => !t || `${a.name}${a.code}${a.contact}${a.username ?? ''}`.toLowerCase().replace(/\s/g, '').includes(t),
  )

  return (
    <Card>
      <div className="border-b border-line p-5">
        <div className="relative max-w-xl">
          <Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/35" />
          <input
            className={inputCls + ' pl-9'}
            placeholder="Search by Agent Name, Agent Code, Username, or Contact"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {loading ? (
        <Skeleton rows={3} />
      ) : rows.length === 0 ? (
        <Empty title="No agent found" />
      ) : (
        <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((a) => (
            <button
              key={a.id}
              onClick={() => go({ name: 'agent', id: a.id })}
              className="group rounded-lg border border-line p-4 text-left transition hover:border-brand hover:shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-deep">
                    {a.name
                      .split(' ')
                      .map((x) => x[0])
                      .join('')
                      .slice(0, 2)}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold group-hover:text-brand">{a.name}</p>
                    <p className="font-mono text-[12px] text-ink/50">
                      {a.code} · @{a.username}
                    </p>
                  </div>
                </div>
                {(a.pendingCount ?? 0) > 0 && <Badge tone="amber">{a.pendingCount} pending</Badge>}
              </div>
              <p className="mt-3 text-[13px] text-ink/60">
                {a.holderCount ?? 0} assigned plan holder{(a.holderCount ?? 0) !== 1 && 's'} · {a.contact}
              </p>
            </button>
          ))}
        </div>
      )}
    </Card>
  )
}

/* ---------------- Individual Plan Holder Ledger ---------------- */

function BackButton() {
  const { back } = useStore()
  return (
    <Button variant="outline" size="sm" className="mb-4" onClick={() => back({ name: 'ledger' })}>
      <ArrowLeft size={15} /> Back
    </Button>
  )
}

export function HolderLedger({ id }: { id: number }) {
  const { go, toast, curMonth, serverToday, refreshAdminNotifications } = useStore()
  const [data, setData] = useState<HolderDetail | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)

  const [markMonth, setMarkMonth] = useState<string | null>(null)
  const [viewP, setViewP] = useState<Payment | null>(null)
  const [editP, setEditP] = useState<Payment | null>(null)
  const [delDocId, setDelDocId] = useState<number | null>(null)
  const [benModal, setBenModal] = useState<{ id?: number; name: string; birthDate: string; relationship: string; civil: string } | null>(null)
  const [delBenId, setDelBenId] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [docTitle, setDocTitle] = useState('')
  const [docFile, setDocFile] = useState<File | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    api
      .get<HolderDetail>(`/api/admin/holder?id=${id}`)
      .then((res) => setData(res))
      .catch((ex) => toast('Error', ex instanceof Error ? ex.message : 'Unable to load ledger.', 'error'))
      .finally(() => setLoading(false))
  }, [id, toast])

  useEffect(() => {
    load()
    api.get<{ agents: Agent[] }>('/api/admin/agents?status=active').then((r) => setAgents(r.agents)).catch(() => {})
  }, [load])

  const uploadDoc = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!docFile) {
      toast('Select a file', 'Choose a PDF or image file to upload.', 'error')
      return
    }
    const fd = new FormData()
    fd.append('holderId', String(id))
    fd.append('title', docTitle.trim() || docFile.name)
    fd.append('file', docFile)
    setUploading(true)
    try {
      await api.upload('/api/admin/documents', fd)
      toast('Document uploaded', docTitle.trim() || docFile.name)
      setDocTitle('')
      setDocFile(null)
      load()
    } catch (ex) {
      toast('Upload failed', ex instanceof Error ? ex.message : 'Unable to upload file.', 'error')
    } finally {
      setUploading(false)
    }
  }

  const deleteDoc = async () => {
    if (!delDocId) return
    try {
      await api.del('/api/admin/documents', { id: delDocId })
      toast('Document deleted', 'Removed from vault storage.', 'info')
      load()
    } catch (ex) {
      toast('Delete failed', ex instanceof Error ? ex.message : 'Unable to delete document.', 'error')
    }
  }

  const deleteBeneficiary = async () => {
    if (!delBenId) return
    try {
      await api.del('/api/admin/beneficiaries', { id: delBenId })
      toast('Beneficiary removed', 'Beneficiary list updated.', 'info')
      load()
    } catch (ex) {
      toast('Remove failed', ex instanceof Error ? ex.message : 'Unable to remove beneficiary.', 'error')
    }
  }

  if (loading || !data) {
    return (
      <>
        <BackButton />
        <Card>
          <Skeleton rows={7} />
        </Card>
      </>
    )
  }

  const { holder: h, derived: d, documents, contestabilityLogs } = data
  const p = h.plan

  // Keep most recent / current month first in the calendar grid
  const hasCurrentOrNext = d.rows.some((r) => r.month === d.nextPayment)
  const calendarCells = hasCurrentOrNext
    ? d.rows
    : [{ month: d.nextPayment, status: 'Due' as const, payment: null }, ...d.rows]

  return (
    <>
      <BackButton />
      <PageHead
        crumbs={[{ label: 'Plan Holders Ledger', onClick: () => go({ name: 'ledger' }) }, { label: h.holderCode }]}
        title="Plan Holder Ledger"
        sub={`${holderFull(h)} · ${h.holderCode} · ${h.holderNo} · Born ${fmtDate(h.birthDate)}`}
        action={
          <>
            {d.currentPending && (
              <Button variant="subtle" onClick={() => go({ name: 'remittances' })}>
                Pending Remittance Review
              </Button>
            )}
            <Button onClick={() => setMarkMonth(d.nextPayment)}>
              <Plus size={16} /> Record Payment
            </Button>
          </>
        }
      />

      {d.lapsed && (
        <div className="mb-5 flex gap-3 rounded-lg border border-alert/25 bg-alert-soft p-4 text-alert">
          <AlertTriangle size={20} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Plan Holder is Lapsed</p>
            <p className="text-[13.5px]">
              Two consecutive monthly payments were missed. Payment streak and contestability progress have reset to 0.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHead title="Personal Information" action={<Badge>{d.planStatus}</Badge>} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 p-5 md:grid-cols-3">
            <Info2 label="Plan Holder ID" value={h.holderCode} mono />
            <Info2 label="Plan Holder No." value={h.holderNo} mono />
            <Info2 label="Full Name" value={holderFull(h)} />
            <Info2 label="Sex" value={h.sex} />
            <Info2 label="Civil Status" value={h.civil} />
            <Info2 label="Income" value={h.income} />
            <Info2 label="Birth Date" value={fmtDate(h.birthDate)} />
            <Info2 label="Age" value={`${d.age} years old`} />
            <Info2 label="Birthplace" value={h.birthplace} />
            <Info2 label="Occupation" value={h.occupation} />
            <div className="col-span-2 md:col-span-3">
              <Info2 label="Residence Address" value={holderAddress(h)} />
            </div>
            <Info2 label="Registration Date" value={fmtDate(h.regDate)} />
            <Info2
              label="Assigned Agent"
              value={
                <button className="text-brand hover:underline" onClick={() => go({ name: 'agent', id: h.agentId })}>
                  {h.agentName} ({h.agentCode})
                </button>
              }
            />
            <Info2 label="Plan Type" value={p.name} />
          </dl>
        </Card>

        <Card>
          <CardHead title="Payment & Contestability Status" sub="Synced automatically with PostgreSQL ledger" />
          <div className="p-5">
            <dl className="grid grid-cols-2 gap-5">
              <Info2 label="Current Status" value={<Badge>{d.paymentStatus}</Badge>} />
              <Info2 label="Payment Streak" value={`${d.streak} Months`} />
              <Info2 label="Last Approved Payment" value={d.lastPayment ? fmtDate(d.lastPayment.date) : '—'} />
              <Info2 label="Next Due Month" value={fmtMonth(d.nextPayment)} />
              <div className="col-span-2">
                <Info2
                  label="Contestability Rule"
                  value={`${contestLabel(d.required)} · age ${h.regAge} at registration`}
                />
              </div>
            </dl>
            <div className="mt-6 rounded-lg bg-paper p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-ink/70">Contestability Progress</span>
                <Badge>{d.contestStatus}</Badge>
              </div>
              <ContestBar value={d.streak} required={d.required} lapsed={d.lapsed} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHead
            title="Beneficiary Information"
            action={
              <Button
                size="sm"
                variant="subtle"
                onClick={() => setBenModal({ name: '', birthDate: '', relationship: '', civil: '' })}
              >
                <Plus size={14} /> Add Beneficiary
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Beneficiary Name', 'Birth Date', 'Age', 'Relationship', 'Civil Status', 'Actions'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {h.beneficiaries.map((b, idx) => (
                  <tr key={b.id ?? idx}>
                    <td className={cx(td, 'font-medium')}>{b.name}</td>
                    <td className={td}>{fmtShort(b.birthDate)}</td>
                    <td className={td}>{b.age ?? ageAt(b.birthDate, serverToday)}</td>
                    <td className={td}>{b.relationship}</td>
                    <td className={td}>{b.civil}</td>
                    <td className={td}>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setBenModal({
                              id: Number(b.id),
                              name: b.name,
                              birthDate: b.birthDate,
                              relationship: b.relationship,
                              civil: b.civil,
                            })
                          }
                        >
                          <Pencil size={13} /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="hover:!text-alert"
                          disabled={h.beneficiaries.length <= 1}
                          onClick={() => setDelBenId(Number(b.id))}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHead title="Plan Snapshot" sub={`Locked at registration (${fmtShort(h.regDate)})`} />
          <dl className="grid grid-cols-2 gap-5 p-5">
            <Info2 label="Plan Type" value={p.name} />
            <Info2 label="Term of Payment" value={`${p.term} Years`} />
            <Info2 label="Monthly Premium" value={peso(p.monthly)} mono />
            <Info2 label="Quarterly Premium" value={peso(p.quarterly)} mono />
            <Info2 label="Semi-Annual Premium" value={peso(p.semi)} mono />
            <Info2 label="Annual Premium" value={peso(p.annual)} mono />
            <Info2 label="Memorial Worth" value={peso(p.memorial)} mono />
            <Info2 label="Grocery Worth" value={peso(p.grocery)} mono />
            <Info2 label="Spot Cash" value={p.spotCash ? peso(p.spotCash) : '—'} mono />
          </dl>
        </Card>
      </div>

      {/* Calendar-style Month-by-Month Payment Grid */}
      <Card className="mt-5">
        <CardHead
          title={
            <span className="flex items-center gap-2">
              <Calendar size={17} className="text-brand" /> Month-by-Month Payment Grid
            </span>
          }
          sub="Click any unpaid or missed month tile for inline Mark as Paid"
          action={
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge>Paid</Badge>
              <Badge>Pending</Badge>
              <Badge>Missed</Badge>
              <Badge>Lapsed</Badge>
            </div>
          }
        />
        <div className="grid grid-cols-2 gap-2.5 p-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {calendarCells.map((cell) => {
            const canPay = cell.status === 'Due' || cell.status === 'Missed' || cell.status === 'Lapsed' || cell.status === 'Rejected'
            const bgCls =
              cell.status === 'Paid'
                ? 'border-leaf/30 bg-leaf-soft/50'
                : cell.status === 'Pending'
                  ? 'border-amber/35 bg-amber-soft/50'
                  : cell.status === 'Missed' || cell.status === 'Rejected'
                    ? 'border-alert/35 bg-alert-soft/45 hover:border-alert'
                    : cell.status === 'Lapsed'
                      ? 'border-line bg-mist/70 hover:border-ink/40'
                      : 'border-brand/30 bg-brand-soft/30 hover:border-brand'
            return (
              <div
                key={cell.month}
                className={cx('flex flex-col justify-between rounded-lg border p-3 transition', bgCls)}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[12px] font-semibold text-ink">{fmtMonthShort(cell.month)}</span>
                  <Badge>{cell.status}</Badge>
                </div>
                <div className="mt-2.5 text-[12px] text-ink/70">
                  {cell.payment && cell.status !== 'Rejected' ? (
                    <>
                      <p className="font-mono font-medium">{peso(cell.payment.amount)}</p>
                      <p className="truncate text-[11px] text-ink/50">{fmtShort(cell.payment.date)}</p>
                    </>
                  ) : (
                    <p className="text-[11.5px] text-ink/55">{peso(p.monthly)} due</p>
                  )}
                </div>
                {canPay && (
                  <button
                    onClick={() => setMarkMonth(cell.month)}
                    className="mt-2 w-full rounded border border-brand/30 bg-white px-2 py-1 text-[11.5px] font-semibold text-brand-deep hover:bg-brand hover:text-white"
                  >
                    Mark as Paid
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      {/* Detailed Payment History Table with Inline Mark as Paid */}
      <Card className="mt-5">
        <CardHead
          title="Payment History Ledger"
          sub="Inline Mark as Paid encodes office payments immediately; pending agent remittances require approval in Pending Remittances."
          action={
            <Button size="sm" onClick={() => setMarkMonth(d.nextPayment)}>
              <Plus size={15} /> Record Payment
            </Button>
          }
        />
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full">
            <thead>
              <tr>
                {['Payment Code', 'Payment Date', 'Month Covered', 'Amount', 'Agent', 'Receipt / OR No.', 'Status', 'Action'].map((c) => (
                  <th key={c} className={cx(th, 'sticky top-0 z-10')}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => {
                const canInlinePay = r.status === 'Missed' || r.status === 'Lapsed' || r.status === 'Due' || r.status === 'Rejected'
                return (
                  <tr key={r.month} className={cx(r.status !== 'Paid' ? 'bg-amber-soft/15' : 'hover:bg-paper')}>
                    <td className={cx(td, 'font-mono text-[12.5px] text-ink/60')}>{r.payment?.code ?? '—'}</td>
                    <td className={td}>{r.payment ? fmtShort(r.payment.date) : '—'}</td>
                    <td className={td}>
                      {fmtMonth(r.month)}
                      {r.month === curMonth && (
                        <span className="ml-2 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep uppercase">
                          Current
                        </span>
                      )}
                    </td>
                    <td className={cx(td, 'font-mono')}>{r.payment ? peso(r.payment.amount) : peso(p.monthly)}</td>
                    <td className={td}>{r.payment?.agentName ?? h.agentName}</td>
                    <td className={cx(td, 'font-mono text-[12.5px] text-ink/65')}>{r.payment?.ref ?? '—'}</td>
                    <td className={td}>
                      <Badge>{r.status}</Badge>
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-1.5">
                        {r.payment && r.status === 'Paid' && (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => setViewP(r.payment!)}>
                              <Eye size={14} /> View
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditP(r.payment!)}>
                              <Pencil size={14} /> Edit
                            </Button>
                          </>
                        )}
                        {r.status === 'Pending' && (
                          <Button size="sm" variant="subtle" onClick={() => go({ name: 'remittances' })}>
                            Review Remittance
                          </Button>
                        )}
                        {canInlinePay && (
                          <Button size="sm" variant="primary" onClick={() => setMarkMonth(r.month)}>
                            <CheckCircle2 size={14} /> Mark as Paid
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Vault Documents & Contestability History */}
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHead title="Uploaded Vault Documents" sub="Admin-only confidential plan holder documents (PDF / Images)" />
          <div className="p-5">
            <form onSubmit={uploadDoc} className="mb-5 grid gap-3 rounded-lg border border-dashed border-line bg-paper p-4 sm:grid-cols-[1fr_1fr_auto]">
              <input
                className={inputCls}
                placeholder="Document title (e.g. Valid ID, Signed Application)"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
              />
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                className="block w-full text-xs text-ink/70 file:mr-3 file:rounded-md file:border file:border-line file:bg-white file:px-3 file:py-2 file:text-xs file:font-medium"
                onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              />
              <Button type="submit" size="sm" disabled={uploading}>
                <Upload size={14} /> {uploading ? 'Uploading…' : 'Upload'}
              </Button>
            </form>

            {documents.length === 0 ? (
              <Empty title="No documents uploaded" text="Upload scanned IDs, contracts, or supporting records above." />
            ) : (
              <div className="divide-y divide-line/70 rounded-lg border border-line">
                {documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText size={18} className="shrink-0 text-brand" />
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium">{doc.title}</p>
                        <p className="truncate font-mono text-[11.5px] text-ink/50">
                          {doc.fileName} · {Math.max(1, Math.round(doc.fileSize / 1024))} KB · {fmtDateTime(doc.uploadedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <a
                        href={`/api/admin/documents?id=${doc.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-brand hover:bg-brand-soft"
                      >
                        <Eye size={13} /> Open
                      </a>
                      <Button size="sm" variant="ghost" className="hover:!text-alert" onClick={() => setDelDocId(doc.id)}>
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHead title="Contestability Audit Log" sub="Automatic streak & contestability state changes" />
          {contestabilityLogs.length === 0 ? (
            <Empty title="No contestability logs yet" />
          ) : (
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    {['Event', 'Streak', 'Remarks', 'Recorded'].map((c) => (
                      <th key={c} className={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {contestabilityLogs.map((l) => (
                    <tr key={l.log_id}>
                      <td className={td}>
                        <Badge tone={l.event_type === 'COMPLETED' ? 'teal' : l.event_type === 'RESET_LAPSED' ? 'gray' : 'green'}>
                          {l.event_type}
                        </Badge>
                      </td>
                      <td className={cx(td, 'font-mono')}>
                        {l.streak_count}/{l.required_months}
                      </td>
                      <td className={cx(td, 'max-w-[220px] truncate')}>{l.remarks}</td>
                      <td className={cx(td, 'font-mono text-[11.5px] text-ink/55')}>{fmtDateTime(l.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {markMonth && (
        <RecordPaymentModal
          holder={h}
          agents={agents}
          initialMonth={markMonth}
          existingRows={d.rows}
          curMonth={curMonth}
          serverToday={serverToday}
          onClose={() => setMarkMonth(null)}
          onSaved={() => {
            setMarkMonth(null)
            load()
            refreshAdminNotifications()
          }}
        />
      )}

      <Modal
        open={!!viewP}
        onClose={() => setViewP(null)}
        title="Payment Details"
        sub={viewP?.code}
        footer={
          <Button variant="outline" onClick={() => setViewP(null)}>
            Close
          </Button>
        }
      >
        {viewP && (
          <dl className="grid grid-cols-2 gap-5">
            <Info2 label="Plan Holder" value={holderName(h)} />
            <Info2 label="Month Covered" value={fmtMonth(viewP.month)} />
            <Info2 label="Payment Date" value={fmtDate(viewP.date)} />
            <Info2 label="Amount" value={peso(viewP.amount)} mono />
            <Info2 label="Collected By" value={viewP.agentName ?? h.agentName} />
            <Info2 label="Receipt / OR Number" value={viewP.ref ?? '—'} mono />
            <Info2 label="Status" value={<Badge>{viewP.status}</Badge>} />
            <Info2 label="Recorded By" value={viewP.adminName ?? 'Admin'} />
            {viewP.note && <Info2 label="Notes" value={viewP.note} />}
          </dl>
        )}
      </Modal>

      {editP && (
        <EditPaymentModal
          p={editP}
          agents={agents}
          onClose={() => setEditP(null)}
          onSaved={() => {
            setEditP(null)
            load()
          }}
        />
      )}

      <Confirm
        open={!!delDocId}
        onClose={() => setDelDocId(null)}
        onConfirm={deleteDoc}
        title="Delete document?"
        text="This permanently removes the file from the vault storage."
        confirmLabel="Delete"
        danger
      />

      <Confirm
        open={!!delBenId}
        onClose={() => setDelBenId(null)}
        onConfirm={deleteBeneficiary}
        title="Remove beneficiary?"
        text="This removes the selected beneficiary from this plan holder's record."
        confirmLabel="Remove"
        danger
      />

      {benModal && (
        <BeneficiaryModal
          holderId={h.id}
          initial={benModal}
          serverToday={serverToday}
          onClose={() => setBenModal(null)}
          onSaved={() => {
            setBenModal(null)
            load()
          }}
        />
      )}
    </>
  )
}

function BeneficiaryModal({
  holderId,
  initial,
  serverToday,
  onClose,
  onSaved,
}: {
  holderId: number
  initial: { id?: number; name: string; birthDate: string; relationship: string; civil: string }
  serverToday: string
  onClose: () => void
  onSaved: () => void
}) {
  const { toast } = useStore()
  const [f, setF] = useState(initial)
  const [err, setErr] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const save = async () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Required'
    if (!f.birthDate || f.birthDate > serverToday) e.birthDate = 'Enter a valid birth date.'
    if (!f.relationship) e.relationship = 'Required'
    if (!f.civil) e.civil = 'Required'
    setErr(e)
    if (Object.keys(e).length) return

    setSaving(true)
    try {
      if (f.id) {
        await api.put('/api/admin/beneficiaries', f)
        toast('Beneficiary Updated', f.name)
      } else {
        await api.post('/api/admin/beneficiaries', { ...f, holderId })
        toast('Beneficiary Added', f.name)
      }
      onSaved()
    } catch (ex) {
      toast('Save failed', ex instanceof Error ? ex.message : 'Unable to save beneficiary.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={f.id ? 'Edit Beneficiary' : 'Add Beneficiary'}
      width="max-w-lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : f.id ? 'Save Changes' : 'Add Beneficiary'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Beneficiary Name *" error={err.name} className="sm:col-span-2">
          <input className={cx(inputCls, err.name && errCls)} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Birth Date *" error={err.birthDate}>
          <input type="date" max={serverToday} className={cx(inputCls, err.birthDate && errCls)} value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value })} />
        </Field>
        <Field label="Age">
          <input disabled className={inputCls} value={f.birthDate ? `${ageAt(f.birthDate, serverToday)} yrs` : ''} />
        </Field>
        <Field label="Relationship *" error={err.relationship}>
          <select className={cx(sel, err.relationship && errCls)} value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })}>
            <option value="">Select…</option>
            {['Spouse', 'Child', 'Parent', 'Sibling', 'Other'].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
        <Field label="Civil Status *" error={err.civil}>
          <select className={cx(sel, err.civil && errCls)} value={f.civil} onChange={(e) => setF({ ...f, civil: e.target.value })}>
            <option value="">Select…</option>
            {['Single', 'Married', 'Widowed', 'Separated'].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

const genRef = (month: string, date: string) =>
  `OR-${month.slice(0, 4)}-${month.slice(5)}${date.slice(8, 10)}-${String(Math.floor(Math.random() * 900) + 100)}`

function RecordPaymentModal({
  holder,
  agents,
  initialMonth,
  existingRows,
  curMonth,
  serverToday,
  onClose,
  onSaved,
}: {
  holder: HolderDetail['holder']
  agents: Agent[]
  initialMonth: string
  existingRows: HolderDetail['derived']['rows']
  curMonth: string
  serverToday: string
  onClose: () => void
  onSaved: () => void
}) {
  const { toast } = useStore()
  const paidOrPending = new Set(existingRows.filter((r) => r.status === 'Paid' || r.status === 'Pending').map((r) => r.month))
  const options = monthRange(holder.regDate.slice(0, 7), addMonth(curMonth, 3)).filter((m) => !paidOrPending.has(m))

  const [month, setMonth] = useState(paidOrPending.has(initialMonth) ? options[0] ?? curMonth : initialMonth)
  const [date, setDate] = useState(serverToday)
  const [amount, setAmount] = useState(String(holder.plan.monthly))
  const [agentId, setAgentId] = useState(String(holder.agentId))
  const [ref, setRef] = useState(() => genRef(initialMonth, serverToday))
  const [note, setNote] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<Record<string, string>>({})

  const validate = () => {
    const e: Record<string, string> = {}
    if (!month || paidOrPending.has(month)) e.month = 'Select an unpaid month.'
    if (!date) e.date = 'Payment date is required.'
    if (!(+amount > 0)) e.amount = 'Enter a valid amount.'
    if (!ref.trim()) e.ref = 'Receipt / OR number is required.'
    setErr(e)
    return Object.keys(e).length === 0
  }

  const submit = async () => {
    setSaving(true)
    try {
      await api.post('/api/admin/payments', {
        holderId: holder.id,
        month,
        date,
        amount: +amount,
        agentId: +agentId,
        ref: ref.trim(),
        note: note.trim(),
      })
      toast('Payment Successfully Recorded', `${fmtMonth(month)} · ${peso(+amount)} for ${holderName(holder)}`)
      onSaved()
    } catch (ex) {
      toast('Unable to save payment', ex instanceof Error ? ex.message : 'Server error', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Mark Month as Paid"
      sub={`${holderName(holder)} · ${holder.holderNo}`}
      width="max-w-xl"
      footer={
        confirming ? (
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={saving}>
              Back
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving ? 'Recording…' : 'Confirm & Mark Paid'}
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
              Continue to Confirmation
            </Button>
          </>
        )
      }
    >
      {confirming ? (
        <div className="rounded-lg border border-brand/25 bg-brand-soft p-5">
          <p className="font-display text-lg font-semibold">
            Confirm recording {peso(+amount)} for {fmtMonth(month)}?
          </p>
          <p className="mt-1.5 text-[13.5px] text-ink/70">
            Receipt / OR No.: <span className="font-mono font-semibold">{ref}</span> · Payment Date: {fmtDate(date)}. Streak and contestability progress will update immediately.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Month Covered *" error={err.month}>
            <select
              className={cx(sel, err.month && errCls)}
              value={month}
              onChange={(e) => {
                setMonth(e.target.value)
                setRef(genRef(e.target.value, date))
              }}
            >
              {options.map((m) => (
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
            <select className={sel} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Receipt / OR Number *" error={err.ref} hint="Pre-filled; replace with printed OR number" className="sm:col-span-2">
            <input className={cx(inputCls, 'font-mono', err.ref && errCls)} value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          <Field label="Optional Note" className="sm:col-span-2">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Paid at Calamba main office" />
          </Field>
        </div>
      )}
    </Modal>
  )
}

function EditPaymentModal({
  p,
  agents,
  onClose,
  onSaved,
}: {
  p: Payment
  agents: Agent[]
  onClose: () => void
  onSaved: () => void
}) {
  const { toast } = useStore()
  const [date, setDate] = useState(p.date)
  const [amount, setAmount] = useState(String(p.amount))
  const [agentId, setAgentId] = useState(String(p.agentId ?? ''))
  const [ref, setRef] = useState(p.ref ?? '')
  const [note, setNote] = useState(p.note ?? '')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      await api.put('/api/admin/payments', {
        id: p.id,
        date,
        amount: +amount,
        agentId: +agentId,
        ref: ref.trim(),
        note: note.trim(),
      })
      toast('Payment updated', `${p.code} saved.`)
      onSaved()
    } catch (ex) {
      toast('Update failed', ex instanceof Error ? ex.message : 'Unable to save payment.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit Payment"
      sub={p.code}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Month Covered">
          <input className={inputCls} disabled value={fmtMonth(p.month)} />
        </Field>
        <Field label="Payment Date">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Amount (₱)">
          <input type="number" className={inputCls + ' font-mono'} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Collected By">
          <select className={sel} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Receipt / OR Number" className="sm:col-span-2">
          <input className={inputCls + ' font-mono'} value={ref} onChange={(e) => setRef(e.target.value)} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/* ---------------- Agent Detail ---------------- */

export function AgentDetail({ id }: { id: number }) {
  const { go } = useStore()
  const [agent, setAgent] = useState<Agent | null>(null)
  const [holders, setHolders] = useState<
    {
      id: number
      holderNo: string
      name: string
      planName: string
      monthlyPremium: number
      currentPaid: boolean
      currentPending: boolean
      lastPaymentDate: string | null
      streak: number
      planStatus: string
      paymentStatus: string
    }[]
  >([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .get<{ agent: Agent; holders: typeof holders }>(`/api/admin/agents?id=${id}`)
      .then((res) => {
        setAgent(res.agent)
        setHolders(res.holders)
      })
      .finally(() => setLoading(false))
  }, [id])

  if (loading || !agent) {
    return (
      <>
        <BackButton />
        <Card>
          <Skeleton rows={4} />
        </Card>
      </>
    )
  }

  const collected = holders.filter((h) => h.currentPaid).length
  const pending = holders.filter((h) => h.currentPending).length

  return (
    <>
      <BackButton />
      <PageHead
        crumbs={[{ label: 'Plan Holders Ledger', onClick: () => go({ name: 'ledger', tab: 'agents' }) }, { label: 'Agents' }, { label: agent.code }]}
        title={agent.name}
        sub="Agent Profile and Assigned Plan Holders"
        action={
          <Button onClick={() => go({ name: 'remittances', agentId: agent.id })}>
            <Receipt size={16} /> Review Pending Remittances
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        <Card>
          <CardHead title="Agent Information" />
          <dl className="grid grid-cols-2 gap-5 p-5">
            <Info2 label="Agent Code" value={agent.code} mono />
            <Info2 label="Username" value={agent.username} mono />
            <Info2 label="Age" value={`${agent.age} years old`} />
            <Info2
              label="Contact Number"
              value={
                <span className="flex items-center gap-1.5">
                  <Phone size={13} className="text-ink/40" />
                  {agent.contact}
                </span>
              }
            />
            <div className="col-span-2">
              <Info2
                label="Email"
                value={
                  <span className="flex items-center gap-1.5">
                    <Mail size={13} className="text-ink/40" />
                    {agent.email}
                  </span>
                }
              />
            </div>
            <div className="col-span-2">
              <Info2
                label="Residential Address"
                value={
                  <span className="flex gap-1.5">
                    <MapPin size={13} className="mt-1 shrink-0 text-ink/40" />
                    {agent.address}
                  </span>
                }
              />
            </div>
          </dl>
        </Card>

        <div className="grid gap-4 self-start sm:grid-cols-3">
          {[
            ['Assigned Holders', holders.length],
            ['Paid This Month', `${collected} / ${holders.length}`],
            ['Pending Remittance', pending],
          ].map(([l, v]) => (
            <Card key={l as string} className="p-5">
              <p className="text-[11.5px] font-semibold tracking-[0.08em] text-ink/50 uppercase">{l}</p>
              <p className="mt-3 font-display text-3xl font-semibold">{v}</p>
            </Card>
          ))}
        </div>
      </div>

      <Card className="mt-5">
        <CardHead title="Plan Holders Under This Agent" sub="Field agents mark payments as Pending until remitted and accepted here." />
        {holders.length === 0 ? (
          <Empty title="No plan holders assigned yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Plan Holder No.', 'Plan Holder Name', 'Plan Type', 'Monthly', 'This Month', 'Last Payment', 'Streak', 'Account Status', 'Action'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {holders.map((h) => (
                  <tr key={h.id} className="hover:bg-paper">
                    <td className={cx(td, 'font-mono text-[12.5px] text-ink/65')}>{h.holderNo}</td>
                    <td className={cx(td, 'font-medium')}>{h.name}</td>
                    <td className={td}>{h.planName}</td>
                    <td className={cx(td, 'font-mono')}>{peso(h.monthlyPremium)}</td>
                    <td className={td}>
                      <Badge>{h.currentPaid ? 'Paid' : h.currentPending ? 'Pending' : h.paymentStatus}</Badge>
                    </td>
                    <td className={td}>{h.lastPaymentDate ? fmtShort(h.lastPaymentDate) : '—'}</td>
                    <td className={td}>{h.streak} Months</td>
                    <td className={td}>
                      <Badge>{h.planStatus}</Badge>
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
        )}
      </Card>
    </>
  )
}
