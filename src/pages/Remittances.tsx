import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, XCircle, ClipboardCheck, AlertTriangle, Receipt } from 'lucide-react'
import { api } from '../lib/api'
import { fmtDateTime, fmtMonth, fmtShort, peso } from '../lib/data'
import { useStore } from '../lib/store'
import { Badge, Button, Card, CardHead, Empty, Field, Modal, PageHead, Skeleton, cx, errCls, inputCls, td, th } from '../components/ui'

type PendingPaymentItem = {
  id: number
  code: string
  holderId: number
  holderNo: string
  holderName: string
  planName: string
  month: string
  paymentDate: string
  amount: number
  receiptNo: string | null
  note: string | null
  createdAt: string
}

type AgentPendingGroup = {
  agentId: number
  agentCode: string
  agentName: string
  agentContact: string
  expectedTotal: number
  count: number
  payments: PendingPaymentItem[]
}

type RemittanceHistoryItem = {
  id: number
  referenceNo: string
  agentId: number
  agentCode: string
  agentName: string
  adminName: string
  remittanceDate: string
  expectedAmount: number
  totalAmount: number
  paymentCount: number
  remarks: string
  createdAt: string
}

export default function Remittances({ focusAgentId }: { focusAgentId?: number }) {
  const { go, toast, serverToday, refreshAdminNotifications } = useStore()
  const [groups, setGroups] = useState<AgentPendingGroup[]>([])
  const [history, setHistory] = useState<RemittanceHistoryItem[]>([])
  const [loading, setLoading] = useState(true)

  const [activeGroup, setActiveGroup] = useState<AgentPendingGroup | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [remDate, setRemDate] = useState(serverToday)
  const [actualCash, setActualCash] = useState('')
  const [remarks, setRemarks] = useState('')
  const [confirmAccept, setConfirmAccept] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [rejectItem, setRejectItem] = useState<PendingPaymentItem | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectErr, setRejectErr] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    api
      .get<{ groups: AgentPendingGroup[]; history: RemittanceHistoryItem[] }>('/api/admin/remittances')
      .then((res) => {
        setGroups(res.groups)
        setHistory(res.history)
        if (focusAgentId) {
          const found = res.groups.find((g) => g.agentId === focusAgentId)
          if (found) openReview(found)
        }
      })
      .finally(() => setLoading(false))
  }, [focusAgentId])

  useEffect(() => {
    load()
  }, [load])

  const openReview = (g: AgentPendingGroup, preselectAll = true) => {
    setActiveGroup(g)
    const ids = preselectAll ? g.payments.map((p) => p.id) : []
    setPicked(new Set(ids))
    const total = g.payments.filter((p) => ids.includes(p.id)).reduce((a, b) => a + b.amount, 0)
    setRemDate(serverToday)
    setActualCash(total.toFixed(2))
    setRemarks('')
    setConfirmAccept(false)
  }

  const togglePick = (id: number) => {
    if (!activeGroup) return
    const next = new Set(picked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next)
    const newExpected = activeGroup.payments.filter((p) => next.has(p.id)).reduce((a, b) => a + b.amount, 0)
    setActualCash(newExpected.toFixed(2))
  }

  const selectAllInGroup = () => {
    if (!activeGroup) return
    const all = new Set(activeGroup.payments.map((p) => p.id))
    setPicked(all)
    setActualCash(activeGroup.expectedTotal.toFixed(2))
  }

  const selectedPayments = activeGroup ? activeGroup.payments.filter((p) => picked.has(p.id)) : []
  const selectedExpected = selectedPayments.reduce((a, p) => a + p.amount, 0)
  const parsedCash = Number(actualCash || 0)
  const hasVariance = Math.abs(parsedCash - selectedExpected) > 0.009

  const submitAccept = async () => {
    if (!activeGroup || selectedPayments.length === 0) return
    if (hasVariance && !remarks.trim()) {
      toast('Remark required', 'Cash received differs from expected total. Enter a remark.', 'error')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.post<{ referenceNo: string; acceptedCount: number }>('/api/admin/remittances', {
        action: 'accept',
        agentId: activeGroup.agentId,
        paymentIds: selectedPayments.map((p) => p.id),
        remittanceDate: remDate,
        actualCash: parsedCash,
        remarks: remarks.trim(),
      })
      toast('Remittance Accepted', `${res.referenceNo} · ${res.acceptedCount} payment(s) marked Paid & agent notified.`)
      setActiveGroup(null)
      await refreshAdminNotifications()
      load()
    } catch (ex) {
      toast('Approval failed', ex instanceof Error ? ex.message : 'Server error', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const submitReject = async () => {
    if (!rejectItem) return
    if (!rejectReason.trim()) {
      setRejectErr('A rejection reason is required (e.g. amount mismatch).')
      return
    }
    setSubmitting(true)
    try {
      await api.post('/api/admin/remittances', {
        action: 'reject',
        paymentId: rejectItem.id,
        reason: rejectReason.trim(),
      })
      toast('Payment Rejected', `${rejectItem.code} returned to agent with reason.`, 'info')
      setRejectItem(null)
      setRejectReason('')
      setRejectErr('')
      await refreshAdminNotifications()
      load()
    } catch (ex) {
      toast('Rejection failed', ex instanceof Error ? ex.message : 'Server error', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Main Office' }, { label: 'Pending Remittances' }]}
        title="Pending Remittances"
        sub="Review field agent collections, verify cash turned over at the main office, and accept or reject payments."
      />

      {loading ? (
        <Card>
          <Skeleton rows={5} />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <Empty
            title="No pending agent remittances"
            text="When field agents mark collections as paid in the Agent Portal, they appear here grouped by agent for turnover verification."
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <Card key={g.agentId} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-paper px-5 py-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-xl font-semibold">{g.agentName}</h2>
                    <Badge tone="amber">{g.count} Pending</Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-[12px] text-ink/55">
                    {g.agentCode} · {g.agentContact}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right">
                    <p className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Expected Cash Turnover</p>
                    <p className="font-display text-2xl font-semibold text-brand-deep">{peso(g.expectedTotal)}</p>
                  </div>
                  <Button onClick={() => openReview(g, true)}>
                    <ClipboardCheck size={16} /> Verify &amp; Accept ({g.count})
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      {['Payment Code', 'Plan Holder', 'Plan', 'Month Covered', 'Collection Date', 'Amount', 'Ref / Note', 'Status', 'Action'].map((c) => (
                        <th key={c} className={th}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.payments.map((p) => (
                      <tr key={p.id} className="hover:bg-paper">
                        <td className={cx(td, 'font-mono text-[12.5px] text-ink/60')}>{p.code}</td>
                        <td className={td}>
                          <button className="font-medium text-brand hover:underline" onClick={() => go({ name: 'holder', id: p.holderId })}>
                            {p.holderName}
                          </button>
                          <p className="font-mono text-[11px] text-ink/45">{p.holderNo}</p>
                        </td>
                        <td className={td}>{p.planName}</td>
                        <td className={td}>{fmtMonth(p.month)}</td>
                        <td className={td}>{fmtShort(p.paymentDate)}</td>
                        <td className={cx(td, 'font-mono font-semibold')}>{peso(p.amount)}</td>
                        <td className={cx(td, 'max-w-[200px] truncate text-[12.5px] text-ink/65')}>
                          {p.receiptNo ? `${p.receiptNo}` : ''} {p.note ? `· ${p.note}` : !p.receiptNo ? '—' : ''}
                        </td>
                        <td className={td}>
                          <Badge>Pending</Badge>
                        </td>
                        <td className={td}>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-alert hover:!bg-alert-soft hover:!text-alert"
                            onClick={() => {
                              setRejectItem(p)
                              setRejectReason('')
                              setRejectErr('')
                            }}
                          >
                            <XCircle size={14} /> Reject
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Remittance History */}
      <Card className="mt-6">
        <CardHead title="Accepted Remittance History" sub="Completed agent cash turnovers linked to Paid ledger entries" />
        {history.length === 0 ? (
          <Empty title="No remittance history yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Reference No.', 'Agent', 'Remittance Date', 'Payments', 'Expected', 'Cash Received', 'Accepted By', 'Remarks'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id} className="hover:bg-paper">
                    <td className={cx(td, 'font-mono text-[12.5px] font-semibold text-brand-deep')}>{r.referenceNo}</td>
                    <td className={td}>
                      <span className="font-medium">{r.agentName}</span>{' '}
                      <span className="font-mono text-[11.5px] text-ink/45">({r.agentCode})</span>
                    </td>
                    <td className={td}>{fmtShort(r.remittanceDate)}</td>
                    <td className={cx(td, 'font-mono')}>{r.paymentCount}</td>
                    <td className={cx(td, 'font-mono')}>{peso(r.expectedAmount)}</td>
                    <td className={cx(td, 'font-mono font-semibold text-leaf')}>{peso(r.totalAmount)}</td>
                    <td className={td}>{r.adminName}</td>
                    <td className={cx(td, 'max-w-[220px] truncate text-[12.5px] text-ink/65')}>{r.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Accept Remittance Modal */}
      {activeGroup && (
        <Modal
          open
          onClose={() => setActiveGroup(null)}
          title={`Verify Remittance · ${activeGroup.agentName}`}
          sub="Select collected payments matching the cash handed over at the main office."
          width="max-w-2xl"
          footer={
            confirmAccept ? (
              <>
                <Button variant="outline" onClick={() => setConfirmAccept(false)} disabled={submitting}>
                  Back
                </Button>
                <Button onClick={submitAccept} disabled={submitting}>
                  {submitting ? 'Processing…' : 'Confirm & Mark Payments Paid'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setActiveGroup(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={selectedPayments.length === 0 || (hasVariance && !remarks.trim())}
                  onClick={() => setConfirmAccept(true)}
                >
                  <CheckCircle2 size={16} /> Accept Selected ({selectedPayments.length})
                </Button>
              </>
            )
          }
        >
          {confirmAccept ? (
            <div className="rounded-lg border border-brand/25 bg-brand-soft p-5">
              <p className="font-display text-xl font-semibold">
                Create remittance record for {selectedPayments.length} payment(s) totaling {peso(parsedCash)}?
              </p>
              <p className="mt-2 text-[13.5px] text-ink/70">
                Each selected payment will change from <b>Pending</b> to <b>Paid</b>, update the plan holder’s streak and contestability status, and notify {activeGroup.agentName}.
              </p>
              {remarks && <p className="mt-2 text-[13px] text-ink/75">Remarks: {remarks}</p>}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Remittance Date">
                  <input type="date" className={inputCls} value={remDate} onChange={(e) => setRemDate(e.target.value)} />
                </Field>
                <Field label="Expected Total">
                  <input className={inputCls + ' font-mono'} disabled value={peso(selectedExpected)} />
                </Field>
                <Field label="Actual Cash Received (₱)">
                  <input
                    type="number"
                    step="0.01"
                    className={cx(inputCls, 'font-mono', hasVariance && 'border-amber')}
                    value={actualCash}
                    onChange={(e) => setActualCash(e.target.value)}
                  />
                </Field>
              </div>

              {hasVariance && (
                <div className="flex gap-2.5 rounded-lg border border-amber/35 bg-amber-soft p-3 text-[13px] text-amber">
                  <AlertTriangle size={17} className="mt-0.5 shrink-0" />
                  <span>
                    Cash received ({peso(parsedCash)}) differs from expected total ({peso(selectedExpected)}). A remark is required before confirming.
                  </span>
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-ink/75">Pending Collections</span>
                  <button onClick={selectAllInGroup} className="text-xs font-semibold text-brand hover:underline">
                    Select / Accept All ({activeGroup.payments.length})
                  </button>
                </div>
                <div className="max-h-60 divide-y divide-line/70 overflow-y-auto rounded-lg border border-line">
                  {activeGroup.payments.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-paper">
                      <input
                        type="checkbox"
                        checked={picked.has(p.id)}
                        onChange={() => togglePick(p.id)}
                        className="size-4 accent-[#0f6b7a]"
                      />
                      <span className="font-mono text-[12px] text-ink/50">{p.holderNo}</span>
                      <span className="flex-1 text-[13.5px] font-medium">
                        {p.holderName} · <span className="text-ink/60">{fmtMonth(p.month)}</span>
                      </span>
                      <span className="font-mono text-[13px] font-semibold">{peso(p.amount)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <Field label={hasVariance ? 'Remarks (Required due to cash difference) *' : 'Remarks (Optional)'}>
                <textarea
                  rows={2}
                  className={cx(inputCls, 'h-auto py-2', hasVariance && !remarks.trim() && errCls)}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Cash counted and verified at Calamba Main Office"
                />
              </Field>
            </div>
          )}
        </Modal>
      )}

      {/* Reject Payment Modal */}
      <Modal
        open={!!rejectItem}
        onClose={() => setRejectItem(null)}
        title="Reject Pending Payment"
        sub={rejectItem ? `${rejectItem.code} · ${rejectItem.holderName} (${fmtMonth(rejectItem.month)})` : undefined}
        width="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectItem(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submitReject} disabled={submitting}>
              {submitting ? 'Rejecting…' : 'Reject Payment'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13.5px] text-ink/70">
            The payment will be marked as <b>Rejected</b> and returned to the agent with your reason. Streak and contestability remain unchanged.
          </p>
          <Field label="Rejection Reason * (max 100 chars)" error={rejectErr}>
            <input
              maxLength={100}
              className={cx(inputCls, rejectErr && errCls)}
              placeholder="e.g. Amount mismatch, short cash remitted"
              value={rejectReason}
              onChange={(e) => {
                setRejectReason(e.target.value)
                setRejectErr('')
              }}
              autoFocus
            />
          </Field>
        </div>
      </Modal>
    </>
  )
}
