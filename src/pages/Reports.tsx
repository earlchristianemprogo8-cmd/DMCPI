import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Printer, FileSpreadsheet, Loader2, ShieldAlert, Upload, X } from 'lucide-react'
import * as XLSX from 'xlsx'
import { api } from '../lib/api'
import { buildTemplatePreview, exportReportWithTemplate, inspectExcelTemplate, type TemplatePreviewSheet, type TemplateReportPayload } from '../lib/excelTemplate'
import { useStore } from '../lib/store'
import { addMonth, fmtDateTime, fmtMonth, fmtShort, peso, type Agent, type HolderListItem, type Plan } from '../lib/data'
import { Badge, Button, Card, CardHead, Empty, Field, PageHead, Skeleton, Tabs, cx, inputCls, td, th } from '../components/ui'

type Kind = 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly'
const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00Z')
  x.setUTCDate(x.getUTCDate() + n)
  return iso(x)
}
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate()

function periodRange(kind: Kind, period: string) {
  if (kind === 'Weekly') return [period, addDays(period, 6)]
  if (kind === 'Monthly') {
    const [y, m] = period.split('-').map(Number)
    return [`${period}-01`, `${period}-${lastDay(y, m)}`]
  }
  if (kind === 'Quarterly') {
    const [y, q] = period.split('-Q').map(Number)
    const sm = (q - 1) * 3 + 1
    return [`${y}-${String(sm).padStart(2, '0')}-01`, `${y}-${String(sm + 2).padStart(2, '0')}-${lastDay(y, sm + 2)}`]
  }
  return [`${period}-01-01`, `${period}-12-31`]
}

type RRow = {
  id: number
  holderNo: string
  name: string
  plan: string
  agent: string
  date: string
  month: string
  amount: number
  status: string
  streak: number
  contest: string
}

type LookupAttemptItem = {
  id: number
  holderId: number | null
  holderNo: string
  holderName: string
  ipAddress: string
  attemptedAt: string
  success: boolean
}

type AuditLogItem = {
  id: number
  userType: string
  userId: number | null
  action: string
  targetTable: string
  targetId: string
  details: Record<string, unknown>
  timestamp: string
  ipAddress: string
}

export default function Reports({ initialTab = 'generate' }: { initialTab?: 'generate' | 'logs' }) {
  const { serverToday, curMonth, toast, go } = useStore()
  const [mainTab, setMainTab] = useState<'generate' | 'logs'>(initialTab)

  const periods = useMemo<Record<Kind, { v: string; l: string }[]>>(() => {
    const d = new Date(serverToday + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
    const week0 = iso(d)
    const curY = +serverToday.slice(0, 4)
    const curM = +serverToday.slice(5, 7)
    const curQ = Math.ceil(curM / 3)
    const qList: string[] = []
    let qy = curY
    let qq = curQ
    for (let i = 0; i < 6; i++) {
      qList.push(`${qy}-Q${qq}`)
      qq--
      if (qq === 0) {
        qq = 4
        qy--
      }
    }
    return {
      Weekly: Array.from({ length: 10 }, (_, i) => {
        const v = addDays(week0, -7 * i)
        return { v, l: `Week of ${fmtShort(v)} – ${fmtShort(addDays(v, 6))}` }
      }),
      Monthly: Array.from({ length: 12 }, (_, i) => {
        const v = addMonth(curMonth, -i)
        return { v, l: fmtMonth(v) }
      }),
      Quarterly: qList.map((v) => ({ v, l: v.replace('-', ' ') })),
      Yearly: [String(curY), String(curY - 1), String(curY - 2)].map((v) => ({ v, l: v })),
    }
  }, [serverToday, curMonth])

  const [kind, setKind] = useState<Kind>('Monthly')
  const [period, setPeriod] = useState(curMonth)
  const [[start, end], setRange] = useState(() => periodRange('Monthly', curMonth))
  const [plan, setPlan] = useState('')
  const [agentId, setAgentId] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [sheet, setSheet] = useState<'ledger' | 'summary'>('ledger')
  const [report, setReport] = useState<{ rows: RRow[]; title: string; newCount: number } | null>(null)

  const [plans, setPlans] = useState<Plan[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [holders, setHolders] = useState<HolderListItem[]>([])

  const [lookupAttempts, setLookupAttempts] = useState<LookupAttemptItem[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([])
  const [logsLoading, setLogsLoading] = useState(false)

  const [tplName, setTplName] = useState('')
  const [tplSheets, setTplSheets] = useState<string[]>([])
  const [tplBuffer, setTplBuffer] = useState<ArrayBuffer | null>(null)
  const [tplPreview, setTplPreview] = useState<TemplatePreviewSheet[]>([])
  const [activeTplSheet, setActiveTplSheet] = useState(0)
  const tplInputRef = useRef<HTMLInputElement>(null)

  const handleTemplateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const buf = await file.arrayBuffer()
      const info = await inspectExcelTemplate(buf.slice(0))
      setTplBuffer(buf)
      setTplName(file.name)
      setTplSheets(info.sheetNames)
      setActiveTplSheet(0)
      toast('Excel format loaded', `${file.name} — replaced attached agents with ${agents.length} registered DB agent(s).`)
    } catch {
      toast('Invalid Excel file', 'Please upload a valid .xlsx file.', 'error')
    } finally {
      e.target.value = ''
    }
  }

  useEffect(() => {
    api.get<{ plans: Plan[] }>('/api/admin/plans').then((r) => setPlans(r.plans ?? [])).catch(() => {})
    api.get<{ agents: Agent[] }>('/api/admin/agents').then((r) => setAgents(r.agents ?? [])).catch(() => {})
    api.get<{ items: HolderListItem[] }>('/api/admin/holders?pageSize=500').then((r) => setHolders(r.items ?? [])).catch(() => {})
  }, [])

  useEffect(() => {
    if (mainTab !== 'logs') return
    setLogsLoading(true)
    api
      .get<{ lookupAttempts: LookupAttemptItem[]; auditLogs: AuditLogItem[] }>('/api/admin/reports')
      .then((res) => {
        setLookupAttempts(res.lookupAttempts)
        setAuditLogs(res.auditLogs)
      })
      .finally(() => setLogsLoading(false))
  }, [mainTab])

  const changeKind = (k: Kind) => {
    setKind(k)
    const p = periods[k][0].v
    setPeriod(p)
    setRange(periodRange(k, p))
  }
  const changePeriod = (p: string) => {
    setPeriod(p)
    setRange(periodRange(kind, p))
  }

  const generate = async () => {
    setLoading(true)
    try {
      const periodLabel = periods[kind].find((p) => p.v === period)?.l ?? period
      const res = await api.post<{ rows: RRow[]; title: string; newCount: number }>('/api/admin/reports', {
        kind,
        periodLabel,
        start,
        end,
        plan,
        agentId: agentId ? +agentId : 0,
        status,
      })
      setSheet('ledger')
      setReport(res)
      toast('Report generated', `${res.rows.length} ledger rows retrieved and logged.`)
    } catch (ex) {
      toast('Report generation failed', ex instanceof Error ? ex.message : 'Unable to generate report.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const group = (rows: RRow[], key: (r: RRow) => string) => {
    const m = new Map<string, { payments: number; revenue: number; holders: Set<number>; missed: number }>()
    rows.forEach((r) => {
      const g = m.get(key(r)) ?? { payments: 0, revenue: 0, holders: new Set(), missed: 0 }
      if (r.status === 'PAID') {
        g.payments++
        g.revenue += r.amount
        g.holders.add(r.id)
      } else {
        g.missed++
      }
      m.set(key(r), g)
    })
    return [...m]
      .map(([name, g]) => ({ name, payments: g.payments, revenue: g.revenue, holders: g.holders.size, missed: g.missed }))
      .sort((a, b) => b.revenue - a.revenue)
  }

  const sum = report && {
    payments: report.rows.filter((r) => r.status === 'PAID').length,
    revenue: report.rows.reduce((a, r) => a + r.amount, 0),
    paid: new Set(report.rows.filter((r) => r.status === 'PAID').map((r) => r.id)).size,
    lapsed: new Set(report.rows.filter((r) => r.status === 'LAPSED').map((r) => r.id)).size,
    missed: report.rows.filter((r) => r.status === 'MISSED').length,
    byPlan: group(report.rows, (r) => r.plan),
    byAgent: group(report.rows, (r) => r.agent),
  }
  const avg = sum && sum.payments ? sum.revenue / sum.payments : 0

  const buildPayload = (): TemplateReportPayload => ({
    title: report?.title ?? `${kind} Report`,
    start,
    end,
    generatedDate: serverToday,
    rows: report?.rows ?? [],
    newCount: report?.newCount ?? 0,
    registeredAgents: (agents ?? []).map((a) => ({ id: a.id, name: a.name })),
    registeredHolders: (holders ?? []).map((h) => ({
      id: h.id,
      holderNo: h.holderNo,
      fullName: h.fullName,
      planName: h.planName,
      monthlyPremium: h.monthlyPremium,
      agentId: h.agentId,
      agentName: h.agentName,
      streak: h.streak,
      planStatus: h.planStatus,
    })),
    sum: {
      payments: sum?.payments ?? 0,
      revenue: sum?.revenue ?? 0,
      paid: sum?.paid ?? 0,
      lapsed: sum?.lapsed ?? 0,
      missed: sum?.missed ?? 0,
      avg: avg || 0,
      byPlan: sum?.byPlan ?? [],
      byAgent: sum?.byAgent ?? [],
    },
  })

  useEffect(() => {
    if (!tplBuffer) {
      setTplPreview([])
      setActiveTplSheet(0)
      return
    }
    let cancelled = false
    buildTemplatePreview(tplBuffer.slice(0), buildPayload())
      .then((sheets) => {
        if (!cancelled) {
          setTplPreview(sheets)
          setActiveTplSheet((prev) => (prev < sheets.length ? prev : 0))
        }
      })
      .catch(() => {
        if (!cancelled) setTplPreview([])
      })
    return () => {
      cancelled = true
    }
  }, [tplBuffer, agents, holders, report, start, end, serverToday])

  const download = async () => {
    if (tplBuffer) {
      const outName = `DMCPI_${kind}_Report_${period}.xlsx`
      try {
        await exportReportWithTemplate(tplBuffer.slice(0), outName, buildPayload())
        toast('Excel downloaded', `Saved ${outName} with registered DB agents in the uploaded format.`)
      } catch (ex) {
        toast('Template export failed', ex instanceof Error ? ex.message : 'Unable to populate template.', 'error')
      }
      return
    }
    if (!report || !sum) return
    const wb = XLSX.utils.book_new()

    const headerRows: (string | number)[][] = [
      ['DIAMOND MEMORIAL CARE PLANS, INC.'],
      [report.title],
      [`Period Covered: ${fmtShort(start)} – ${fmtShort(end)}`],
      [`Generated On: ${fmtShort(serverToday)}`],
      [],
      ['Plan Holder No.', 'Plan Holder Name', 'Plan Type', 'Agent', 'Payment Date', 'Month Covered', 'Amount Paid (₱)', 'Payment Status', 'Payment Streak', 'Contestability Status'],
      ...report.rows.map((r) => [
        r.holderNo,
        r.name,
        r.plan,
        r.agent,
        r.date ? fmtShort(r.date) : '—',
        fmtMonth(r.month),
        r.amount,
        r.status,
        r.streak,
        r.contest,
      ]),
      [],
      ['', '', '', '', '', 'TOTAL REVENUE', sum.revenue, '', '', ''],
    ]

    const ws = XLSX.utils.aoa_to_sheet(headerRows)
    ws['!cols'] = [16, 26, 14, 22, 16, 18, 16, 15, 15, 22].map((w) => ({ wch: w }))
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 9 } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: 9 } },
    ]

    // Apply currency & number formatting to Amount Paid & Streak columns
    const startRow = 6
    const endRow = startRow + report.rows.length
    for (let r = startRow; r <= endRow + 1; r++) {
      const amtRef = XLSX.utils.encode_cell({ r, c: 6 })
      if (ws[amtRef] && typeof ws[amtRef].v === 'number') ws[amtRef].z = '₱#,##0.00'
      const strkRef = XLSX.utils.encode_cell({ r, c: 8 })
      if (ws[strkRef] && typeof ws[strkRef].v === 'number') ws[strkRef].z = '#,##0'
    }
    XLSX.utils.book_append_sheet(wb, ws, 'Ledger Report')

    const summaryRows: (string | number)[][] = [
      ['DIAMOND MEMORIAL CARE PLANS, INC.'],
      [`${report.title} — Revenue & Collection Summary`],
      [`Period Covered: ${fmtShort(start)} – ${fmtShort(end)}`],
      [],
      ['Key Metrics', 'Value'],
      ['Total Payments', sum.payments],
      ['Total Revenue', sum.revenue],
      ['Average Payment', +avg.toFixed(2)],
      ['Paid Plan Holders', sum.paid],
      ['Lapsed Plan Holders', sum.lapsed],
      ['Missed Payments', sum.missed],
      ['New Plan Holders Registered', report.newCount],
      [],
      ['Revenue by Plan Type', 'Payments', 'Paid Plan Holders', 'Missed / Lapsed', 'Revenue'],
      ...sum.byPlan.map((g) => [g.name, g.payments, g.holders, g.missed, g.revenue]),
      ['Subtotal (All Plans)', sum.payments, sum.paid, sum.byPlan.reduce((a, g) => a + g.missed, 0), sum.revenue],
      [],
      ['Revenue by Agent', 'Payments', 'Paid Plan Holders', 'Missed / Lapsed', 'Revenue'],
      ...sum.byAgent.map((g) => [g.name, g.payments, g.holders, g.missed, g.revenue]),
      ['Subtotal (All Agents)', sum.payments, sum.paid, sum.byAgent.reduce((a, g) => a + g.missed, 0), sum.revenue],
    ]
    const summary = XLSX.utils.aoa_to_sheet(summaryRows)
    summary['!cols'] = [{ wch: 32 }, { wch: 14 }, { wch: 18 }, { wch: 16 }, { wch: 18 }]
    summary['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 4 } },
    ]
    for (let r = 5; r < summaryRows.length; r++) {
      const c1 = XLSX.utils.encode_cell({ r, c: 1 })
      const c4 = XLSX.utils.encode_cell({ r, c: 4 })
      if ((r === 6 || r === 7) && summary[c1] && typeof summary[c1].v === 'number') summary[c1].z = '₱#,##0.00'
      if (summary[c4] && typeof summary[c4].v === 'number') summary[c4].z = '₱#,##0.00'
    }
    XLSX.utils.book_append_sheet(wb, summary, 'Revenue Summary')
    XLSX.writeFile(wb, `DMCPI_${kind}_Report_${period}.xlsx`)
  }

  const COLS = ['Plan Holder No.', 'Plan Holder Name', 'Plan Type', 'Agent', 'Payment Date', 'Month Covered', 'Amount Paid', 'Payment Status', 'Payment Streak', 'Contestability Status']
  const LETTERS = 'ABCDEFGHIJ'

  return (
    <>
      <div className="no-print">
        <PageHead
          crumbs={[{ label: 'Main Office' }, { label: 'Reports & Audit' }]}
          title="Reports & Audit Trail"
          sub="Generate ledger reports from PostgreSQL or inspect public lookup attempts and system audit logs."
        />
        <div className="mb-5">
          <Tabs
            value={mainTab}
            onChange={(t) => {
              setMainTab(t)
              go({ name: 'reports', tab: t })
            }}
            items={[
              { value: 'generate', label: 'Report Generation', icon: <FileSpreadsheet size={16} /> },
              { value: 'logs', label: 'Public Lookup & Audit Logs', icon: <ShieldAlert size={16} /> },
            ]}
          />
        </div>
      </div>

      {mainTab === 'logs' ? (
        <div className="space-y-6">
          <Card>
            <CardHead title="Public Lookup Attempts" sub="Tracks successful and failed birthdate verification attempts (15-min lockout after 5 failures)" />
            {logsLoading ? (
              <Skeleton rows={4} />
            ) : lookupAttempts.length === 0 ? (
              <Empty title="No public lookup attempts logged yet" />
            ) : (
              <div className="max-h-96 overflow-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      {['Time', 'Plan Holder', 'IP Address', 'Result'].map((c) => (
                        <th key={c} className={cx(th, 'sticky top-0 z-10')}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lookupAttempts.map((a) => (
                      <tr key={a.id} className="hover:bg-paper">
                        <td className={cx(td, 'font-mono text-[12px]')}>{fmtDateTime(a.attemptedAt)}</td>
                        <td className={td}>
                          <span className="font-medium">{a.holderName}</span>{' '}
                          <span className="font-mono text-[11.5px] text-ink/50">({a.holderNo})</span>
                        </td>
                        <td className={cx(td, 'font-mono text-[12px]')}>{a.ipAddress}</td>
                        <td className={td}>
                          <Badge tone={a.success ? 'green' : 'red'}>{a.success ? 'Verified' : 'Failed'}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHead title="System Audit Trail" sub="Logins, agent collections, cancellations, remittance accept/reject, and admin actions" />
            {logsLoading ? (
              <Skeleton rows={5} />
            ) : auditLogs.length === 0 ? (
              <Empty title="No audit events logged yet" />
            ) : (
              <div className="max-h-[480px] overflow-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      {['Timestamp', 'Role', 'User ID', 'Action', 'Target', 'IP Address', 'Details'].map((c) => (
                        <th key={c} className={cx(th, 'sticky top-0 z-10')}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-paper">
                        <td className={cx(td, 'font-mono text-[12px]')}>{fmtDateTime(l.timestamp)}</td>
                        <td className={td}>
                          <Badge tone={l.userType === 'admin' ? 'teal' : l.userType === 'agent' ? 'amber' : 'gray'}>{l.userType}</Badge>
                        </td>
                        <td className={cx(td, 'font-mono text-[12px]')}>{l.userId ?? '—'}</td>
                        <td className={cx(td, 'font-mono text-[12px] font-semibold')}>{l.action}</td>
                        <td className={cx(td, 'font-mono text-[12px]')}>
                          {l.targetTable}
                          {l.targetId ? ` #${l.targetId}` : ''}
                        </td>
                        <td className={cx(td, 'font-mono text-[12px]')}>{l.ipAddress}</td>
                        <td className={cx(td, 'max-w-[260px] truncate font-mono text-[11.5px] text-ink/60')}>
                          {Object.keys(l.details).length ? JSON.stringify(l.details) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <>
          <div className="no-print">
            <Card>
              <div className="border-b border-line p-5">
                <Tabs
                  value={kind}
                  onChange={changeKind}
                  items={(['Weekly', 'Monthly', 'Quarterly', 'Yearly'] as Kind[]).map((k) => ({ value: k, label: k }))}
                />
              </div>
              <div className="grid gap-4 p-5 md:grid-cols-3 xl:grid-cols-6">
                <Field label="Report Period">
                  <select className={inputCls} value={period} onChange={(e) => changePeriod(e.target.value)}>
                    {periods[kind].map((p) => (
                      <option key={p.v} value={p.v}>
                        {p.l}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Start Date">
                  <input type="date" className={inputCls} value={start} onChange={(e) => setRange([e.target.value, end])} />
                </Field>
                <Field label="End Date">
                  <input type="date" className={inputCls} value={end} onChange={(e) => setRange([start, e.target.value])} />
                </Field>
                <Field label="Plan Type">
                  <select className={inputCls} value={plan} onChange={(e) => setPlan(e.target.value)}>
                    <option value="">All plans</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Agent">
                  <select className={inputCls} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                    <option value="">All agents</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment Status">
                  <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">All</option>
                    <option>PAID</option>
                    <option>PENDING</option>
                    <option>MISSED</option>
                    <option>LAPSED</option>
                  </select>
                </Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/60 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={tplInputRef}
                    type="file"
                    accept=".xlsx"
                    className="hidden"
                    onChange={handleTemplateUpload}
                  />
                  <Button variant="outline" size="sm" onClick={() => tplInputRef.current?.click()}>
                    <Upload size={14} /> {tplName ? 'Replace Uploaded Excel' : 'Upload Excel File (.xlsx)'}
                  </Button>
                  {tplName && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand-deep">
                      {tplName} ({tplSheets.join(', ')})
                      <button
                        type="button"
                        onClick={() => {
                          setTplBuffer(null)
                          setTplName('')
                          setTplSheets([])
                          setTplPreview([])
                          setActiveTplSheet(0)
                        }}
                        className="hover:text-alert"
                        aria-label="Clear template"
                      >
                        <X size={13} />
                      </button>
                    </span>
                  )}
                </div>
                <Button onClick={generate} disabled={loading}>
                  {loading ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />} Generate Report
                </Button>
              </div>
            </Card>
          </div>

          {loading && (
            <Card className="mt-5 grid place-items-center py-16 text-[14px] text-ink/55">
              <Loader2 className="mb-3 animate-spin text-brand" />
              Retrieving live PostgreSQL ledger records…
            </Card>
          )}

          {!loading && !report && !tplBuffer && (
            <Card className="no-print mt-5">
              <Empty title="No report generated yet" text="Choose a report type and period, then click Generate Report to preview — or upload an Excel (.xlsx) file to preview and copy its format & data." />
            </Card>
          )}

          {!loading && tplBuffer && tplPreview.length > 0 && (
            <div className="print-area mt-5">
              <Card className="overflow-hidden">
                <div className="border-b border-line bg-paper px-5 py-3">
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-brand uppercase">Uploaded Excel Workbook</p>
                </div>
                <CardHead
                  title={tplName}
                  sub={`${tplPreview.length} worksheet(s) · Copied directly from uploaded file`}
                  action={
                    <div className="no-print flex gap-2">
                      <Button variant="outline" onClick={() => window.print()}>
                        <Printer size={16} /> Print Report
                      </Button>
                      <Button onClick={download} className="!bg-[#1d6f42] hover:!bg-[#175a35]">
                        <Download size={16} /> Download Excel
                      </Button>
                    </div>
                  }
                />
                <div className="max-h-[600px] overflow-auto bg-[#f3f3f3]">
                  {(() => {
                    const activeSheet = tplPreview[activeTplSheet] ?? tplPreview[0]
                    return (
                      <table className="w-max min-w-full border-collapse font-mono text-[11.5px]">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th className="w-10 border border-[#d4d4d4] bg-[#e8e8e8]" />
                            {activeSheet.colLetters.map((l) => (
                              <th key={l} className="border border-[#d4d4d4] bg-[#e8e8e8] px-2 py-0.5 font-normal text-ink/50">
                                {l}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="bg-white">
                          {activeSheet.rows.map((r) => (
                            <tr key={r.rowNum}>
                              <td className="border border-[#d4d4d4] bg-[#e8e8e8] px-1.5 text-center text-ink/50">{r.rowNum}</td>
                              {r.cells.map((c) => (
                                <td
                                  key={`${r.rowNum}-${c.col}`}
                                  rowSpan={c.rowSpan > 1 ? c.rowSpan : undefined}
                                  colSpan={c.colSpan > 1 ? c.colSpan : undefined}
                                  style={{
                                    backgroundColor: c.bg,
                                    color: c.color,
                                    fontWeight: c.bold ? 600 : 400,
                                    textAlign: c.align,
                                  }}
                                  className="border border-[#d4d4d4] px-2 py-1 whitespace-nowrap"
                                >
                                  {c.text}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )
                  })()}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-[#f3f3f3] px-3 py-1.5 text-[12px]">
                  {tplPreview.map((s, idx) => (
                    <button
                      key={s.name}
                      onClick={() => setActiveTplSheet(idx)}
                      className={cx(
                        'no-print rounded-t px-2.5 py-1 whitespace-nowrap',
                        activeTplSheet === idx
                          ? 'border-b-2 border-[#1d6f42] bg-white font-medium'
                          : 'text-ink/55 hover:bg-white/60 hover:text-ink',
                      )}
                    >
                      {s.name}
                    </button>
                  ))}
                  <span className="ml-auto">
                    <Badge tone="teal">File: {tplName}</Badge>
                  </span>
                </div>
              </Card>
            </div>
          )}

          {!loading && !tplBuffer && report && sum && (
            <div className="print-area mt-5">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
                {[
                  ['Total Payments', sum.payments],
                  ['Total Revenue', peso(sum.revenue)],
                  ['Paid Plan Holders', sum.paid],
                  ['Lapsed Plan Holders', sum.lapsed],
                  ['New Plan Holders', report.newCount],
                ].map(([l, v]) => (
                  <Card key={l as string} className="p-4">
                    <p className="text-[11px] font-semibold tracking-[0.08em] text-ink/50 uppercase">{l}</p>
                    <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{v}</p>
                  </Card>
                ))}
              </div>
              <Card className="mt-5 overflow-hidden">
                <div className="border-b border-line bg-paper px-5 py-3">
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-brand uppercase">Diamond Memorial Care Plans, Inc.</p>
                </div>
                <CardHead
                  title={report.title}
                  sub={`Period: ${fmtShort(start)} – ${fmtShort(end)} · ${report.rows.length} ledger record(s) · Total Revenue: ${peso(sum.revenue)}`}
                  action={
                    <div className="no-print flex gap-2">
                      <Button variant="outline" onClick={() => window.print()}>
                        <Printer size={16} /> Print Report
                      </Button>
                      <Button onClick={download} className="!bg-[#1d6f42] hover:!bg-[#175a35]">
                        <Download size={16} /> Download Excel
                      </Button>
                    </div>
                  }
                />
                {sheet === 'summary' ? (
                  <RevenueSummary sum={sum} avg={avg} newCount={report.newCount} />
                ) : report.rows.length === 0 ? (
                  <Empty title="No records in this period" text="Try widening the date range or clearing filters." />
                ) : (
                  <div className="max-h-[560px] overflow-auto bg-[#f3f3f3]">
                    <table className="w-full border-collapse font-mono text-[12px]">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th className="w-10 border border-[#d4d4d4] bg-[#e8e8e8]" />
                          {LETTERS.split('').map((l) => (
                            <th key={l} className="border border-[#d4d4d4] bg-[#e8e8e8] px-2 py-0.5 font-normal text-ink/50">
                              {l}
                            </th>
                          ))}
                        </tr>
                        <tr>
                          <th className="border border-[#d4d4d4] bg-[#e8e8e8] text-center font-normal text-ink/50">1</th>
                          {COLS.map((c) => (
                            <th
                              key={c}
                              className="border border-[#d4d4d4] bg-[#dfeee4] px-2.5 py-1.5 text-left font-sans text-[11.5px] font-semibold whitespace-nowrap text-[#1d4d31]"
                            >
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="bg-white">
                        {report.rows.map((r, i) => (
                          <tr key={`${r.id}-${r.month}-${i}`} className="hover:bg-[#eef6f0]">
                            <td className="border border-[#d4d4d4] bg-[#e8e8e8] text-center text-ink/50">{i + 2}</td>
                            {[r.holderNo, r.name, r.plan, r.agent, r.date ? fmtShort(r.date) : '', fmtMonth(r.month)].map((v, j) => (
                              <td key={j} className="border border-[#e2e2e2] px-2.5 py-1 whitespace-nowrap">
                                {v}
                              </td>
                            ))}
                            <td className="border border-[#e2e2e2] px-2.5 py-1 text-right">{r.amount ? r.amount.toFixed(2) : '0.00'}</td>
                            <td className="border border-[#e2e2e2] px-2.5 py-1">
                              <span
                                className={cx(
                                  r.status === 'PAID'
                                    ? 'text-leaf'
                                    : r.status === 'PENDING'
                                      ? 'text-amber'
                                      : r.status === 'LAPSED'
                                        ? 'text-ink/55'
                                        : 'text-alert',
                                  'font-semibold',
                                )}
                              >
                                {r.status}
                              </span>
                            </td>
                            <td className="border border-[#e2e2e2] px-2.5 py-1 text-right">{r.streak}</td>
                            <td className="border border-[#e2e2e2] px-2.5 py-1 whitespace-nowrap">{r.contest}</td>
                          </tr>
                        ))}
                        <tr className="font-semibold">
                          <td className="border border-[#d4d4d4] bg-[#e8e8e8] text-center font-normal text-ink/50">{report.rows.length + 2}</td>
                          <td colSpan={6} className="border border-[#e2e2e2] bg-[#f7faf8] px-2.5 py-1.5 text-right font-sans">
                            Total Revenue
                          </td>
                          <td className="border border-[#e2e2e2] bg-[#f7faf8] px-2.5 py-1.5 text-right">{sum.revenue.toFixed(2)}</td>
                          <td colSpan={3} className="border border-[#e2e2e2] bg-[#f7faf8]" />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="flex items-center gap-2 border-t border-line bg-[#f3f3f3] px-3 py-1.5 text-[12px]">
                  {(['ledger', 'summary'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setSheet(t)}
                      className={cx(
                        'no-print rounded-t px-3 py-1',
                        sheet === t ? 'border-b-2 border-[#1d6f42] bg-white font-medium' : 'text-ink/55 hover:bg-white/60 hover:text-ink',
                      )}
                    >
                      {t === 'ledger' ? 'Ledger Report' : 'Revenue Summary'}
                    </button>
                  ))}
                  <span className="ml-auto">
                    <Badge tone="green">.xlsx ready</Badge>
                  </span>
                </div>
              </Card>
            </div>
          )}
        </>
      )}
    </>
  )
}

type Group = { name: string; payments: number; revenue: number; holders: number; missed: number }
function RevenueSummary({
  sum,
  avg,
  newCount,
}: {
  sum: { payments: number; revenue: number; paid: number; lapsed: number; missed: number; byPlan: Group[]; byAgent: Group[] }
  avg: number
  newCount: number
}) {
  const cell = 'border border-[#e2e2e2] px-3 py-1.5'
  const Block = ({ title, rows }: { title: string; rows: Group[] }) => (
    <table className="w-full border-collapse bg-white text-[12.5px]">
      <thead>
        <tr>
          {[title, 'Payments', 'Paid Holders', 'Missed / Lapsed', 'Revenue', 'Share'].map((c, i) => (
            <th key={c} className={cx(cell, 'bg-[#dfeee4] font-semibold text-[#1d4d31]', i ? 'text-right' : 'text-left')}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((g) => (
          <tr key={g.name} className="hover:bg-[#eef6f0]">
            <td className={cell}>{g.name}</td>
            <td className={cx(cell, 'text-right font-mono')}>{g.payments}</td>
            <td className={cx(cell, 'text-right font-mono')}>{g.holders}</td>
            <td className={cx(cell, 'text-right font-mono')}>{g.missed}</td>
            <td className={cx(cell, 'text-right font-mono')}>{peso(g.revenue)}</td>
            <td className={cell}>
              <div className="flex items-center justify-end gap-2">
                <div className="h-1.5 w-16 rounded bg-mist">
                  <div className="h-full rounded bg-[#1d6f42]" style={{ width: `${sum.revenue ? (g.revenue / sum.revenue) * 100 : 0}%` }} />
                </div>
                <span className="w-10 text-right font-mono">{sum.revenue ? Math.round((g.revenue / sum.revenue) * 100) : 0}%</span>
              </div>
            </td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className={cx(cell, 'bg-[#f7faf8]')}>Total</td>
          <td className={cx(cell, 'bg-[#f7faf8] text-right font-mono')}>{sum.payments}</td>
          <td className={cx(cell, 'bg-[#f7faf8] text-right font-mono')}>{sum.paid}</td>
          <td className={cx(cell, 'bg-[#f7faf8] text-right font-mono')}>{rows.reduce((a, g) => a + g.missed, 0)}</td>
          <td className={cx(cell, 'bg-[#f7faf8] text-right font-mono')}>{peso(sum.revenue)}</td>
          <td className={cx(cell, 'bg-[#f7faf8]')} />
        </tr>
      </tbody>
    </table>
  )
  return (
    <div className="space-y-5 bg-[#f3f3f3] p-4">
      <table className="w-full max-w-xl border-collapse bg-white text-[12.5px]">
        <tbody>
          {(
            [
              ['Total Payments', sum.payments],
              ['Total Revenue', peso(sum.revenue)],
              ['Average Payment', peso(avg)],
              ['Number of Paid Plan Holders', sum.paid],
              ['Number of Lapsed Plan Holders', sum.lapsed],
              ['Missed Payments', sum.missed],
              ['Number of New Plan Holders', newCount],
            ] as [string, string | number][]
          ).map(([l, v]) => (
            <tr key={l}>
              <td className={cx(cell, 'bg-[#f7faf8] font-medium')}>{l}</td>
              <td className={cx(cell, 'text-right font-mono')}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {sum.byPlan.length > 0 && <Block title="Revenue by Plan Type" rows={sum.byPlan} />}
      {sum.byAgent.length > 0 && <Block title="Revenue by Agent" rows={sum.byAgent} />}
    </div>
  )
}
