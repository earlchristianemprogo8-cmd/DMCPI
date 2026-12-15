import { useEffect, useState } from 'react'
import { Search, ArrowLeft, ShieldCheck, AlertTriangle, Lock, CheckCircle2, Clock } from 'lucide-react'
import logo from '../assets/logo.jpg'
import { ApiError, api } from '../lib/api'
import { useStore } from '../lib/store'
import { fmtDate, fmtMonth, peso } from '../lib/data'
import { Badge, Button, Card, ContestBar, Empty, Field, Modal, Skeleton, cx, errCls, inputCls, td, th } from '../components/ui'

type SearchResult = {
  id: number
  maskedName: string
  maskedNo: string
}

type PublicPaymentHistoryItem = {
  month: string
  status: 'Paid' | 'Pending' | 'Rejected' | 'Missed' | 'Lapsed' | 'Due'
  paymentDate: string | null
  amount: number | null
}

type PublicVerifiedDetails = {
  id: number
  maskedName: string
  maskedNo: string
  planName: string
  monthlyPremium: number
  planStatus: 'Active' | 'Lapsed'
  lastPaymentDate: string | null
  streak: number
  requiredMonths: number
  contestabilityStatus: 'Contestable' | 'Not yet contestable'
  nextDueMonth: string
  paymentHistory: PublicPaymentHistoryItem[]
  expiresAt: number
  asOfDate: string
}

function PublicHeader() {
  const { go } = useStore()
  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
        <button onClick={() => go({ name: 'home' })} className="flex items-center gap-3">
          <img src={logo} alt="Diamond Memorial Care Plans, Inc." className="h-9 w-auto rounded-sm sm:h-10" />
          <span className="hidden border-l border-line pl-3 text-left text-[11px] leading-tight font-semibold tracking-[0.08em] text-ink/55 uppercase md:block">
            Plan Holder &amp; Insurance<br />Management System
          </span>
        </button>
        <nav className="flex items-center gap-2 text-sm">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              go({ name: 'home' })
              setTimeout(() => document.getElementById('lookup')?.focus(), 50)
            }}
          >
            <Search size={15} /> <span className="hidden sm:inline">Confidential Lookup</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => go({ name: 'login' })}>
            <Lock size={14} /> Staff / Agent Login
          </Button>
        </nav>
      </div>
    </header>
  )
}

function PublicFooter() {
  const { go } = useStore()
  return (
    <footer className="no-print border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-[12.5px] text-ink/50">
        <span>© 2026 Diamond Memorial Care Plans, Inc. · Pre-need memorial care plans</span>
        <button onClick={() => go({ name: 'login' })} className="flex items-center gap-1.5 hover:text-brand">
          <Lock size={13} /> Administrator &amp; Agent Portal
        </button>
      </div>
    </footer>
  )
}

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  )
}

export function PublicHome() {
  const { go } = useStore()
  const [q, setQ] = useState('')
  const [submitted, setSubmitted] = useState<string | null>(null)
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')

  // Birthdate verification modal state
  const [selected, setSelected] = useState<SearchResult | null>(null)
  const [birthdate, setBirthdate] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyErr, setVerifyErr] = useState('')

  const submitSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = q.trim()
    if (clean.length < 3) {
      setErr('Please enter at least 3 characters of your name.')
      return
    }
    setErr('')
    setLoading(true)
    try {
      const res = await api.get<{ results: SearchResult[] }>(`/api/public/search?q=${encodeURIComponent(clean)}`)
      setResults(res.results)
      setSubmitted(clean)
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to search at this time.')
    } finally {
      setLoading(false)
    }
  }

  const openVerify = (item: SearchResult) => {
    setSelected(item)
    setBirthdate('')
    setVerifyErr('')
  }

  const submitVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    if (!birthdate) {
      setVerifyErr('Please enter the plan holder’s birthdate.')
      return
    }
    setVerifyErr('')
    setVerifying(true)
    try {
      await api.post('/api/public/verify', { id: selected.id, birthdate })
      const targetId = selected.id
      setSelected(null)
      go({ name: 'public-holder', id: targetId })
    } catch (ex) {
      if (ex instanceof ApiError) {
        setVerifyErr(ex.message)
      } else {
        setVerifyErr('Details do not match our records.')
      }
    } finally {
      setVerifying(false)
    }
  }

  return (
    <>
      <section className="relative overflow-hidden border-b border-line bg-white">
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 bg-[radial-gradient(ellipse_at_top_right,#e3f0f1,transparent_65%)] lg:block" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[1.4fr_1fr] lg:py-24">
          <div>
            <p className="mb-4 text-[12px] font-semibold tracking-[0.14em] text-brand uppercase">Plan Holder Services</p>
            <h1 className="font-display text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.05] font-semibold tracking-tight">
              Check Your Plan Status
            </h1>
            <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-ink/65">
              Search your name to locate your masked plan record, then verify your birthdate to view your current payment status.
            </p>
            <form onSubmit={submitSearch} className="mt-8 max-w-xl">
              <label htmlFor="lookup" className="mb-2 block text-[12.5px] font-medium text-ink/70">
                Search by Plan Holder Name (minimum 3 characters)
              </label>
              <div
                className={cx(
                  'flex rounded-lg border bg-white p-1.5 shadow-sm transition focus-within:ring-4 focus-within:ring-brand/12',
                  err ? 'border-alert' : 'border-line focus-within:border-brand',
                )}
              >
                <Search className="ml-3 self-center text-ink/35" size={20} />
                <input
                  id="lookup"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Enter at least 3 letters of your name"
                  className="min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-ink/35"
                />
                <Button type="submit" size="lg" disabled={loading}>
                  {loading ? 'Searching…' : 'Search'}
                </Button>
              </div>
              {err ? (
                <p className="mt-2 text-xs text-alert">{err}</p>
              ) : (
                <p className="mt-2 text-xs text-ink/45">
                  Search displays masked names only (up to 10 matches). Verify your birthdate to view status and payment history.
                </p>
              )}
            </form>
          </div>
          <div className="self-center">
            <Card className="p-6">
              <p className="font-display text-lg font-semibold">Protected Plan Holder Lookup</p>
              <ul className="mt-4 space-y-3 text-[14px] text-ink/70">
                {[
                  'Search matches show masked names and masked plan numbers only',
                  'Birthdate verification is checked securely on the server',
                  'Verified view shows plan status and month-by-month payment history',
                ].map((s) => (
                  <li key={s} className="flex gap-2.5">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-leaf" />
                    {s}
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex gap-2.5 rounded-md bg-mist p-3 text-[12.5px] text-ink/60">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
                Personal details such as address, birthdate, income, beneficiaries, agent info, documents, and receipt numbers are never exposed publicly.
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-10">
        {loading ? (
          <Card>
            <Skeleton rows={3} />
          </Card>
        ) : (
          submitted !== null && (
            <Card>
              <div className="border-b border-line px-5 py-4">
                <h2 className="font-display text-lg font-semibold">Masked Search Results</h2>
                <p className="text-[13px] text-ink/55">
                  {results.length} masked match{results.length !== 1 ? 'es' : ''} shown for “{submitted}” (capped at 10)
                </p>
              </div>
              {results.length === 0 ? (
                <Empty
                  title="No matching records found"
                  text="Check the spelling of your name, or contact your agent or our main office for assistance."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={th}>Masked Plan Holder</th>
                        <th className={th}>Masked Plan Holder No.</th>
                        <th className={th}>Verification</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r) => (
                        <tr key={r.id} className="hover:bg-paper">
                          <td className={cx(td, 'font-medium tracking-wide')}>{r.maskedName}</td>
                          <td className={cx(td, 'font-mono text-[13px] text-ink/70')}>{r.maskedNo}</td>
                          <td className={td}>
                            <Button size="sm" variant="subtle" onClick={() => openVerify(r)}>
                              <Lock size={14} /> Verify Birthdate
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )
        )}
      </section>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Verify Identity"
        sub={selected ? `${selected.maskedName} · ${selected.maskedNo}` : undefined}
        width="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)}>
              Cancel
            </Button>
            <Button onClick={submitVerify} disabled={verifying}>
              {verifying ? 'Verifying…' : 'Verify & View Status'}
            </Button>
          </>
        }
      >
        <form onSubmit={submitVerify} className="space-y-4">
          <div className="flex gap-2.5 rounded-md bg-mist p-3 text-[12.5px] text-ink/70">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
            Enter the plan holder’s birthdate to confirm access. Lookup locks for 15 minutes after 5 incorrect attempts.
          </div>
          {verifyErr && (
            <div className="rounded-md border border-alert/25 bg-alert-soft px-3 py-2.5 text-[13px] text-alert">
              {verifyErr}
            </div>
          )}
          <Field label="Plan Holder Birthdate *" error={!birthdate && verifyErr ? 'Required' : undefined}>
            <input
              type="date"
              className={cx(inputCls, verifyErr && errCls)}
              value={birthdate}
              onChange={(e) => setBirthdate(e.target.value)}
              autoFocus
            />
          </Field>
        </form>
      </Modal>
    </>
  )
}

export function PublicHolder({ id }: { id: number }) {
  const { go } = useStore()
  const [data, setData] = useState<PublicVerifiedDetails | null>(null)
  const [err, setErr] = useState('')
  const [secondsLeft, setSecondsLeft] = useState<number>(300)

  useEffect(() => {
    let active = true
    api
      .get<PublicVerifiedDetails>(`/api/public/details?id=${id}`)
      .then((res) => {
        if (!active) return
        setData(res)
        setSecondsLeft(Math.max(0, res.expiresAt - Math.floor(Date.now() / 1000)))
      })
      .catch((ex) => {
        if (!active) return
        setErr(ex instanceof Error ? ex.message : 'Verification required or expired.')
      })

    const clearOnUnload = () => {
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/public/clear')
      } else {
        fetch('/api/public/clear', { method: 'POST', credentials: 'include', keepalive: true }).catch(() => {})
      }
    }

    window.addEventListener('beforeunload', clearOnUnload)
    window.addEventListener('pagehide', clearOnUnload)
    return () => {
      active = false
      window.removeEventListener('beforeunload', clearOnUnload)
      window.removeEventListener('pagehide', clearOnUnload)
    }
  }, [id])

  useEffect(() => {
    if (!data) return
    const timer = setInterval(() => {
      const rem = Math.max(0, data.expiresAt - Math.floor(Date.now() / 1000))
      setSecondsLeft(rem)
      if (rem === 0) {
        setErr('Your 5-minute verified session has expired. Please verify again.')
        setData(null)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [data])

  const mins = Math.floor(secondsLeft / 60)
  const secs = String(secondsLeft % 60).padStart(2, '0')

  const leaveToSearch = async () => {
    await api.post('/api/public/clear', {}).catch(() => {})
    go({ name: 'home' })
  }

  if (err) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-12">
        <Card className="p-8 text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-alert-soft text-alert">
            <Lock size={22} />
          </div>
          <h2 className="font-display text-2xl font-semibold">Verification Required</h2>
          <p className="mt-2 text-[14px] text-ink/60">{err}</p>
          <Button className="mt-6" onClick={() => go({ name: 'home' })}>
            <ArrowLeft size={15} /> Back to Lookup
          </Button>
        </Card>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-12">
        <Card>
          <Skeleton rows={5} />
        </Card>
      </div>
    )
  }

  const lapsed = data.planStatus === 'Lapsed'

  return (
    <div className="mx-auto max-w-5xl px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" onClick={leaveToSearch}>
          <ArrowLeft size={15} /> End Session &amp; Back to Search
        </Button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 font-mono text-[12px] font-medium text-brand-deep">
          <Clock size={13} /> Session expires in {mins}:{secs}
        </span>
      </div>

      <h1 className="mt-6 font-display text-[32px] font-semibold tracking-tight">Verified Plan Status</h1>
      <p className="text-[14.5px] text-ink/60">
        Masked confidential summary as of {fmtDate(data.asOfDate)} · sensitive account details are hidden
      </p>

      {lapsed && (
        <div className="mt-6 flex gap-3 rounded-lg border border-alert/25 bg-alert-soft p-4 text-alert">
          <AlertTriangle size={20} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Plan Status: Lapsed</p>
            <p className="text-[13.5px]">
              Payment has been missed for 2 consecutive months. Please contact your agent or the main office to reinstate your plan.
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-6">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Plan Holder</dt>
              <dd className="mt-1.5 text-[16px] font-semibold">{data.maskedName}</dd>
              <dd className="mt-0.5 font-mono text-[12px] text-ink/50">{data.maskedNo}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Plan Name</dt>
              <dd className="mt-1.5 text-[16px] font-semibold">{data.planName}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Monthly Payment</dt>
              <dd className="mt-1.5 font-mono text-[15px] font-medium text-brand-deep">{peso(data.monthlyPremium)} / month</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Plan Status</dt>
              <dd className="mt-1.5">
                <Badge>{data.planStatus}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Last Payment Date</dt>
              <dd className="mt-1.5 text-[15px] font-medium">
                {data.lastPaymentDate ? fmtDate(data.lastPaymentDate) : 'No payment recorded yet'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Paid-Months Streak</dt>
              <dd className="mt-1.5 font-mono text-[15px] font-medium">
                {data.streak} / {data.requiredMonths} months
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Next Due Month</dt>
              <dd className="mt-1.5 text-[15px] font-medium">{fmtMonth(data.nextDueMonth)}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <p className="font-display text-lg font-semibold">Contestability Status</p>
            <Badge>{data.contestabilityStatus}</Badge>
          </div>
          <ContestBar value={data.streak} required={data.requiredMonths} lapsed={lapsed} />
          <p className="mt-4 text-[13px] leading-relaxed text-ink/60">
            {data.contestabilityStatus === 'Contestable'
              ? 'This plan has completed its required paid-months contestability period.'
              : lapsed
                ? 'Contestability progress reset because the plan lapsed.'
                : 'Continue paying monthly on schedule to reach contestability.'}
          </p>
        </Card>
      </div>

      <Card className="mt-5">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold">Monthly Payment History</h2>
          <p className="text-[13px] text-ink/55">A month-by-month record of your plan payments and dues.</p>
        </div>
        {data.paymentHistory.length === 0 ? (
          <Empty title="No payment history yet" text="Monthly payment details will appear here when available." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Month</th>
                  <th className={th}>Status</th>
                  <th className={th}>Payment Date</th>
                  <th className={cx(th, 'text-right')}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.paymentHistory.map((item) => (
                  <tr key={item.month} className="hover:bg-paper">
                    <td className={cx(td, 'font-medium')}>{fmtMonth(item.month)}</td>
                    <td className={td}><Badge>{item.status}</Badge></td>
                    <td className={td}>{item.paymentDate ? fmtDate(item.paymentDate) : '—'}</td>
                    <td className={cx(td, 'text-right font-mono')}>
                      {item.amount !== null ? peso(item.amount) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
