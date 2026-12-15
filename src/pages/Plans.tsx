import { useCallback, useEffect, useState } from 'react'
import { Plus, Search, Eye, Pencil, Power, Info, Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { fmtShort, peso, type Plan, type PlanBenefit } from '../lib/data'
import { Badge, Button, Card, Confirm, Empty, Field, Info2, Modal, PageHead, Skeleton, cx, errCls, inputCls, td, th } from '../components/ui'

export default function Plans() {
  const { toast, serverToday } = useStore()
  const [plans, setPlans] = useState<Plan[]>([])
  const [nextCode, setNextCode] = useState('PL-...')
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [edit, setEdit] = useState<Plan | null>(null)
  const [view, setView] = useState<Plan | null>(null)
  const [toggle, setToggle] = useState<Plan | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<Plan | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    api
      .get<{ plans: Plan[]; nextPlanCode: string }>('/api/admin/plans')
      .then((res) => {
        setPlans(res.plans)
        setNextCode(res.nextPlanCode)
      })
      .catch((ex) => toast('Error loading plans', ex instanceof Error ? ex.message : 'Unable to load plans.', 'error'))
      .finally(() => setLoading(false))
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const rows = plans.filter((p) => {
    if (!showArchived && p.isArchived) return false
    return `${p.name} ${p.code}`.toLowerCase().includes(q.toLowerCase())
  })

  const blank: Plan = {
    id: 0,
    code: nextCode,
    name: '',
    monthly: 0,
    quarterly: 0,
    semi: 0,
    annual: 0,
    memorial: 0,
    grocery: 0,
    term: 0,
    spotCash: null,
    isArchived: false,
    benefits: [],
    effective: serverToday,
    expiration: '2027-12-31',
    status: 'Active',
  }

  const savePlan = async (p: Plan) => {
    try {
      if (p.id === 0) {
        await api.post('/api/admin/plans', p)
      } else {
        await api.put('/api/admin/plans', p)
      }
      toast('Plan saved', `${p.name} — ${p.isArchived ? 'Archived' : p.status}`)
      setEdit(null)
      load()
    } catch (ex) {
      toast('Save failed', ex instanceof Error ? ex.message : 'Unable to save plan.', 'error')
    }
  }

  const confirmToggle = async () => {
    if (!toggle) return
    const nextStatus = toggle.status === 'Active' ? 'Inactive' : 'Active'
    await savePlan({ ...toggle, status: nextStatus })
  }

  const confirmArchive = async () => {
    if (!archiveTarget) return
    await savePlan({ ...archiveTarget, isArchived: !archiveTarget.isArchived })
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await api.del('/api/admin/plans', { id: deleteTarget.id })
      toast('Plan deleted', `${deleteTarget.name} (${deleteTarget.code}) was removed.`, 'info')
      load()
    } catch (ex) {
      toast('Cannot delete plan', ex instanceof Error ? ex.message : 'Plan has subscribers; archive it instead.', 'error')
    }
  }

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Main Office' }, { label: 'Plans' }]}
        title="Plan Management"
        sub="Manage memorial care plans, spot cash options, detailed benefits, and archive status."
        action={
          <Button onClick={() => setEdit(blank)}>
            <Plus size={16} /> Add New Plan
          </Button>
        }
      />
      <div className="mb-5 flex gap-3 rounded-lg border border-brand/20 bg-brand-soft/60 p-4 text-[13.5px] text-brand-deep">
        <Info size={18} className="mt-0.5 shrink-0" />
        Only non-archived <b className="mx-1">Active</b> plans appear in Registration. Archived plans remain intact for existing subscribers and historical reports.
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
          <div className="relative w-full max-w-sm">
            <Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/35" />
            <input className={inputCls + ' pl-9'} placeholder="Search Plan" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink/70">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="size-4 accent-[#0f6b7a]"
            />
            Show archived plans
          </label>
        </div>
        {loading ? (
          <Skeleton rows={4} />
        ) : rows.length === 0 ? (
          <Empty title="No plans found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Code', 'Plan Name', 'Monthly', 'Installment Rates', 'Spot Cash', 'Coverage Worth', 'Term', 'Status', 'Actions'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className={cx('hover:bg-paper', (p.status === 'Inactive' || p.isArchived) && 'text-ink/55')}>
                    <td className={cx(td, 'font-mono text-[12.5px]')}>{p.code}</td>
                    <td className={cx(td, 'font-semibold tracking-wide')}>
                      {p.name}
                      {(p.benefits?.length ?? 0) > 0 && (
                        <span className="ml-2 rounded bg-mist px-1.5 py-0.5 text-[10.5px] font-normal text-ink/60">
                          {p.benefits!.length} benefit{p.benefits!.length !== 1 ? 's' : ''}
                        </span>
                      )}
                    </td>
                    <td className={cx(td, 'font-mono text-[13px] font-semibold')}>{peso(p.monthly)}</td>
                    <td className={cx(td, 'font-mono text-[11.5px] text-ink/65')}>
                      Q: {peso(p.quarterly)} · S: {peso(p.semi)} · A: {peso(p.annual)}
                    </td>
                    <td className={cx(td, 'font-mono text-[13px]')}>{p.spotCash ? peso(p.spotCash) : '—'}</td>
                    <td className={cx(td, 'font-mono text-[12px]')}>
                      <span>{peso(p.memorial)}</span>
                      <span className="block text-[11px] text-ink/50">+ {peso(p.grocery)} grocery</span>
                    </td>
                    <td className={td}>{p.term} Yrs</td>
                    <td className={td}>
                      <Badge>{p.isArchived ? 'Archived' : p.status}</Badge>
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setView(p)}>
                          <Eye size={14} /> View
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEdit(p)}>
                          <Pencil size={14} /> Edit
                        </Button>
                        {!p.isArchived && (
                          <Button
                            size="sm"
                            variant={p.status === 'Active' ? 'ghost' : 'subtle'}
                            title={p.status === 'Active' ? 'Deactivate' : 'Activate'}
                            onClick={() => setToggle(p)}
                          >
                            <Power size={14} />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          title={p.isArchived ? 'Unarchive' : 'Archive'}
                          onClick={() => setArchiveTarget(p)}
                        >
                          {p.isArchived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Delete plan"
                          className="text-alert hover:!bg-alert-soft"
                          onClick={() => setDeleteTarget(p)}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {edit && <PlanForm plan={edit} isNew={edit.id === 0} onClose={() => setEdit(null)} onSave={savePlan} />}

      <Modal
        open={!!view}
        onClose={() => setView(null)}
        title={view?.name ?? ''}
        sub={view?.code}
        width="max-w-2xl"
        footer={
          <Button variant="outline" onClick={() => setView(null)}>
            Close
          </Button>
        }
      >
        {view && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3">
              <Info2 label="Monthly" value={peso(view.monthly)} mono />
              <Info2 label="Quarterly" value={peso(view.quarterly)} mono />
              <Info2 label="Semi-Annual" value={peso(view.semi)} mono />
              <Info2 label="Annual" value={peso(view.annual)} mono />
              <Info2 label="Spot Cash" value={view.spotCash ? peso(view.spotCash) : 'Not offered'} mono />
              <Info2 label="Term of Payment" value={`${view.term} Years`} />
              <Info2 label="Memorial Worth" value={peso(view.memorial)} mono />
              <Info2 label="Grocery Worth" value={peso(view.grocery)} mono />
              <Info2 label="Status" value={<Badge>{view.isArchived ? 'Archived' : view.status}</Badge>} />
              <Info2 label="Effective Date" value={fmtShort(view.effective)} />
              <Info2 label="Expiration Date" value={fmtShort(view.expiration)} />
              <Info2 label="Current Subscribers" value={view.subscriberCount ?? 0} />
            </dl>

            <div className="border-t border-line pt-4">
              <p className="mb-3 text-[12px] font-semibold tracking-[0.08em] text-ink/50 uppercase">
                Detailed Plan Benefits ({view.benefits?.length ?? 0})
              </p>
              {!view.benefits || view.benefits.length === 0 ? (
                <p className="text-[13px] text-ink/55">No detailed benefits listed yet. Click Edit to add benefits.</p>
              ) : (
                <div className="space-y-2.5">
                  {view.benefits.map((b, i) => (
                    <div key={b.id ?? i} className="rounded-lg border border-line bg-paper p-3.5">
                      <p className="text-[13.5px] font-semibold text-ink">{b.title}</p>
                      {b.description && <p className="mt-1 text-[13px] text-ink/65">{b.description}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Confirm
        open={!!toggle}
        onClose={() => setToggle(null)}
        danger={toggle?.status === 'Active'}
        title={toggle?.status === 'Active' ? `Deactivate ${toggle?.name}?` : `Activate ${toggle?.name}?`}
        text={
          toggle?.status === 'Active'
            ? 'This plan will no longer be offered during registration. Existing plan holders are not affected.'
            : 'This plan will become available for new plan holder registrations.'
        }
        confirmLabel={toggle?.status === 'Active' ? 'Deactivate' : 'Activate'}
        onConfirm={confirmToggle}
      />

      <Confirm
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        danger={!archiveTarget?.isArchived}
        title={archiveTarget?.isArchived ? `Unarchive ${archiveTarget?.name}?` : `Archive ${archiveTarget?.name}?`}
        text={
          archiveTarget?.isArchived
            ? 'This plan will return to the main Plans list.'
            : 'Archived plans no longer appear in new registrations, while existing subscribers, ledger history, and old reports stay intact.'
        }
        confirmLabel={archiveTarget?.isArchived ? 'Unarchive' : 'Archive Plan'}
        onConfirm={confirmArchive}
      />

      <Confirm
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        danger
        title={`Delete ${deleteTarget?.name}?`}
        text={
          (deleteTarget?.subscriberCount ?? 0) > 0
            ? `${deleteTarget?.subscriberCount} plan holder(s) are subscribed to this plan, so deletion will be blocked. Consider archiving instead.`
            : 'This permanently deletes the plan and its benefits. Continue?'
        }
        confirmLabel="Delete Plan"
        onConfirm={confirmDelete}
      />
    </>
  )
}

function PlanForm({
  plan,
  isNew,
  onClose,
  onSave,
}: {
  plan: Plan
  isNew: boolean
  onClose: () => void
  onSave: (p: Plan) => void
}) {
  const [f, setF] = useState<Plan>({ ...plan, benefits: plan.benefits ? [...plan.benefits] : [] })
  const [err, setErr] = useState<Record<string, string>>({})
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')

  const num = (k: 'monthly' | 'quarterly' | 'semi' | 'annual' | 'memorial' | 'grocery' | 'term', label: string) => (
    <Field label={label} error={err[k]}>
      <input
        type="number"
        min={0}
        className={cx(inputCls, 'font-mono', err[k] && errCls)}
        value={f[k] || ''}
        onChange={(e) => {
          const v = +e.target.value
          setF(k === 'monthly' ? { ...f, monthly: v, quarterly: v * 3, semi: v * 6, annual: v * 12 } : { ...f, [k]: v })
        }}
      />
    </Field>
  )

  const addBenefit = () => {
    if (!newTitle.trim()) return
    const next: PlanBenefit[] = [...(f.benefits ?? []), { title: newTitle.trim(), description: newDesc.trim() }]
    setF({ ...f, benefits: next })
    setNewTitle('')
    setNewDesc('')
  }

  const updateBenefit = (idx: number, patch: Partial<PlanBenefit>) => {
    const next = (f.benefits ?? []).map((b, i) => (i === idx ? { ...b, ...patch } : b))
    setF({ ...f, benefits: next })
  }

  const removeBenefit = (idx: number) => {
    setF({ ...f, benefits: (f.benefits ?? []).filter((_, i) => i !== idx) })
  }

  const save = () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Required'
      ; (['monthly', 'quarterly', 'semi', 'annual', 'memorial', 'grocery', 'term'] as const).forEach((k) => {
        if (!(f[k] > 0)) e[k] = 'Must be greater than 0'
      })
    if (f.expiration && f.expiration < f.effective) e.expiration = 'Must be after effective date'
    setErr(e)
    if (!Object.keys(e).length) onSave({ ...f, name: f.name.trim().toUpperCase() })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'Add New Plan' : `Edit ${plan.name}`}
      sub={`${f.code}${isNew ? '' : ' · changes apply to future registrations'}`}
      width="max-w-2xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save Plan</Button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan Name" error={err.name} className="sm:col-span-2">
            <input className={cx(inputCls, err.name && errCls)} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. PREMIUM" />
          </Field>
          {num('monthly', 'Monthly Premium (₱)')}
          {num('quarterly', 'Quarterly Premium (₱)')}
          {num('semi', 'Semi-Annual Premium (₱)')}
          {num('annual', 'Annual Premium (₱)')}
          <Field label="Spot Cash Option (₱, Optional)">
            <input
              type="number"
              min={0}
              className={inputCls + ' font-mono'}
              placeholder="One-time lump sum amount"
              value={f.spotCash ?? ''}
              onChange={(e) => setF({ ...f, spotCash: e.target.value === '' ? null : +e.target.value })}
            />
          </Field>
          {num('term', 'Term of Payment (Years)')}
          {num('memorial', 'Memorial Worth (₱)')}
          {num('grocery', 'Grocery Worth (₱)')}
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Plan['status'] })}>
              <option>Active</option>
              <option>Inactive</option>
            </select>
          </Field>
          <Field label="Effective Date">
            <input type="date" className={inputCls} value={f.effective} onChange={(e) => setF({ ...f, effective: e.target.value })} />
          </Field>
          <Field label="Expiration Date" error={err.expiration}>
            <input type="date" className={cx(inputCls, err.expiration && errCls)} value={f.expiration} onChange={(e) => setF({ ...f, expiration: e.target.value })} />
          </Field>
        </div>

        <div className="border-t border-line pt-4">
          <p className="mb-3 text-[12px] font-semibold tracking-[0.08em] text-ink/55 uppercase">Plan Benefits</p>
          <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
            <input
              className={inputCls}
              placeholder="Benefit title (e.g. Casket Service)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <input
              className={inputCls}
              placeholder="Description (e.g. Standard metal casket & viewing setup)"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
            <Button variant="subtle" onClick={addBenefit}>
              <Plus size={15} /> Add
            </Button>
          </div>
          {(f.benefits?.length ?? 0) > 0 && (
            <div className="space-y-2">
              {f.benefits!.map((b, i) => (
                <div key={i} className="grid items-center gap-2 rounded-md border border-line bg-paper p-2.5 sm:grid-cols-[1fr_1.4fr_auto]">
                  <input
                    className={inputCls + ' h-8 text-xs'}
                    value={b.title}
                    onChange={(e) => updateBenefit(i, { title: e.target.value })}
                  />
                  <input
                    className={inputCls + ' h-8 text-xs'}
                    value={b.description}
                    onChange={(e) => updateBenefit(i, { description: e.target.value })}
                  />
                  <Button size="sm" variant="ghost" className="text-alert hover:!bg-alert-soft" onClick={() => removeBenefit(i)}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
