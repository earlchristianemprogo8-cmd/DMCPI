import { useEffect, useState } from 'react'
import { Check, Plus, Pencil, Trash2, UserRound, Users, CheckCircle2, ArrowLeft, ArrowRight } from 'lucide-react'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { ageAt, contestLabel, contestRequired, fmtDate, peso, type Agent, type Beneficiary, type Plan } from '../lib/data'
import { Badge, Button, Card, CardHead, Empty, Field, Info2, PageHead, Skeleton, Tabs, cx, errCls, inputCls, td, th } from '../components/ui'

const sel = inputCls + ' pr-8'
const STEPS = ['Personal Information', 'Beneficiary', 'Plan Selection', 'Review & Confirm']
const blank = {
  surname: '',
  first: '',
  middle: '',
  income: '',
  sex: '',
  civil: '',
  street: '',
  barangay: '',
  city: '',
  province: 'Laguna',
  birthDate: '',
  birthplace: '',
  occupation: '',
  religion: '',
}

export default function Registration({ tab = 'holder' }: { tab?: 'holder' | 'agent' }) {
  const { go } = useStore()
  return (
    <>
      <PageHead
        crumbs={[{ label: 'Main Office' }, { label: 'Registration' }]}
        title="Registration"
        sub="Register new plan holders with beneficiaries and plan snapshots, or onboard a field agent with login credentials."
      />
      <Tabs
        value={tab}
        onChange={(t) => go({ name: 'registration', tab: t })}
        items={[
          { value: 'holder', label: 'Register Plan Holder', icon: <UserRound size={16} /> },
          { value: 'agent', label: 'Register Agent', icon: <Users size={16} /> },
        ]}
      />
      <div className="mt-5">{tab === 'holder' ? <HolderWizard /> : <AgentForm />}</div>
    </>
  )
}

function HolderWizard() {
  const { toast, go, serverToday } = useStore()
  const [step, setStep] = useState(0)
  const [f, setF] = useState(blank)
  const [err, setErr] = useState<Record<string, string>>({})
  const [bens, setBens] = useState<Beneficiary[]>([])
  const [planId, setPlanId] = useState<number>(0)
  const [agentId, setAgentId] = useState<number>(0)
  const [done, setDone] = useState<{ id: number; holderNo: string } | null>(null)
  const [saving, setSaving] = useState(false)

  const [plans, setPlans] = useState<Plan[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loadingOpts, setLoadingOpts] = useState(true)

  useEffect(() => {
    Promise.all([
      api.get<{ plans: Plan[] }>('/api/admin/plans').then((r) => setPlans(r.plans)),
      api.get<{ agents: Agent[] }>('/api/admin/agents?status=active').then((r) => setAgents(r.agents)),
    ]).finally(() => setLoadingOpts(false))
  }, [])

  const active = plans.filter((p) => p.status === 'Active' && !p.isArchived)
  const age = ageAt(f.birthDate, serverToday)
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  const validate1 = () => {
    const e: Record<string, string> = {}
    ;(['surname', 'first', 'income', 'sex', 'civil', 'street', 'barangay', 'city', 'province', 'birthDate', 'birthplace', 'occupation'] as const).forEach(
      (k) => {
        if (!f[k].trim()) e[k] = 'Required'
      },
    )
    if (f.birthDate && (age < 18 || f.birthDate > serverToday)) e.birthDate = 'Plan holder must be at least 18 years old.'
    setErr(e)
    return !Object.keys(e).length
  }

  const next = () => {
    if (step === 0 && !validate1()) return
    if (step === 1 && !bens.length) return setErr({ bens: 'Add at least one beneficiary.' })
    if (step === 2 && (!planId || !agentId)) return setErr({ plan: !planId ? 'Select a plan.' : '', agent: !agentId ? 'Assign an agent.' : '' })
    setErr({})
    setStep(step + 1)
  }

  const confirm = async () => {
    setSaving(true)
    try {
      const res = await api.post<{ id: number; holderNo: string }>('/api/admin/holders', {
        ...f,
        regDate: serverToday,
        planId,
        agentId,
        beneficiaries: bens,
      })
      toast('Plan Holder Successfully Registered', `${f.first} ${f.surname} · ${res.holderNo}`)
      setDone(res)
    } catch (ex) {
      toast('Registration failed', ex instanceof Error ? ex.message : 'Unable to register holder.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const reset = () => {
    setF(blank)
    setBens([])
    setPlanId(0)
    setAgentId(0)
    setStep(0)
    setDone(null)
  }

  if (done) {
    return (
      <Card className="mx-auto max-w-xl p-10 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-leaf-soft text-leaf">
          <CheckCircle2 size={28} />
        </div>
        <h2 className="mt-5 font-display text-2xl font-semibold">Plan Holder Successfully Registered</h2>
        <p className="mt-2 text-[14px] text-ink/60">
          {f.first} {f.surname} has been saved to PostgreSQL and added to the Plan Holders Ledger.
        </p>
        <p className="mx-auto mt-6 w-fit rounded-lg border border-dashed border-brand/40 bg-brand-soft px-6 py-3 font-mono text-2xl font-medium text-brand-deep">
          {done.holderNo}
        </p>
        <div className="mt-8 flex justify-center gap-2">
          <Button variant="outline" onClick={reset}>
            Register another
          </Button>
          <Button onClick={() => go({ name: 'holder', id: done.id })}>Open ledger</Button>
        </div>
      </Card>
    )
  }

  if (loadingOpts) {
    return (
      <Card>
        <Skeleton rows={6} />
      </Card>
    )
  }

  const plan = active.find((p) => p.id === planId)
  const E = (k: string) => err[k]
  const inp = (k: keyof typeof blank, ph = '') => (
    <input className={cx(inputCls, E(k) && errCls)} value={f[k]} onChange={set(k)} placeholder={ph} />
  )

  return (
    <>
      <ol className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={cx(
              'flex items-center gap-3 rounded-lg border px-4 py-3',
              i === step ? 'border-brand bg-white' : i < step ? 'border-line bg-white' : 'border-transparent bg-mist/60',
            )}
          >
            <span
              className={cx(
                'grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold',
                i < step ? 'bg-leaf text-white' : i === step ? 'bg-brand text-white' : 'bg-white text-ink/40',
              )}
            >
              {i < step ? <Check size={15} /> : i + 1}
            </span>
            <span className={cx('text-[13.5px] font-medium', i > step && 'text-ink/45')}>{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card>
          <CardHead title="Plan Holder Information" sub="Fields marked * are required." />
          <div className="space-y-7 p-5">
            <fieldset>
              <legend className="mb-3 text-[11.5px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Full Name</legend>
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Surname *" error={E('surname')}>
                  {inp('surname', 'Dela Cruz')}
                </Field>
                <Field label="First Name *" error={E('first')}>
                  {inp('first', 'Juan')}
                </Field>
                <Field label="Middle Name">{inp('middle', 'Reyes')}</Field>
              </div>
            </fieldset>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Income *" error={E('income')}>
                <select className={cx(sel, E('income') && errCls)} value={f.income} onChange={set('income')}>
                  <option value="">Select…</option>
                  {['Below ₱10,000', '₱10,000 – ₱20,000', '₱20,001 – ₱40,000', 'Above ₱40,000'].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </Field>
              <Field label="Sex *" error={E('sex')}>
                <select className={cx(sel, E('sex') && errCls)} value={f.sex} onChange={set('sex')}>
                  <option value="">Select…</option>
                  <option>Male</option>
                  <option>Female</option>
                </select>
              </Field>
              <Field label="Civil Status *" error={E('civil')}>
                <select className={cx(sel, E('civil') && errCls)} value={f.civil} onChange={set('civil')}>
                  <option value="">Select…</option>
                  {['Single', 'Married', 'Widowed', 'Separated'].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </Field>
            </div>
            <fieldset>
              <legend className="mb-3 text-[11.5px] font-semibold tracking-[0.08em] text-ink/45 uppercase">Residence Address</legend>
              <div className="grid gap-4 md:grid-cols-4">
                <Field label="Purok / Street *" error={E('street')}>
                  {inp('street', 'Purok 3')}
                </Field>
                <Field label="Barangay *" error={E('barangay')}>
                  {inp('barangay', 'Brgy. Parian')}
                </Field>
                <Field label="City / Municipality *" error={E('city')}>
                  {inp('city', 'Calamba City')}
                </Field>
                <Field label="Province *" error={E('province')}>
                  {inp('province')}
                </Field>
              </div>
            </fieldset>
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="Birth Date *" error={E('birthDate')}>
                <input
                  type="date"
                  max={serverToday}
                  className={cx(inputCls, E('birthDate') && errCls)}
                  value={f.birthDate}
                  onChange={set('birthDate')}
                />
              </Field>
              <Field label="Age" hint={f.birthDate ? `Contestability: ${contestLabel(contestRequired(age))}` : 'Calculated from birth date'}>
                <input className={inputCls} disabled value={f.birthDate ? `${age} years old` : ''} />
              </Field>
              <Field label="Birthplace *" error={E('birthplace')}>
                {inp('birthplace', 'Calamba City, Laguna')}
              </Field>
              <Field label="Occupation *" error={E('occupation')}>
                {inp('occupation', 'Teacher')}
              </Field>
              <Field label="Religion">{inp('religion', 'Roman Catholic')}</Field>
            </div>
          </div>
        </Card>
      )}

      {step === 1 && <BeneficiaryStep bens={bens} setBens={setBens} error={err.bens} serverToday={serverToday} />}

      {step === 2 && (
        <Card>
          <CardHead title="Select Plan" sub={`${active.length} active plans from Plan Management`} />
          <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
            {active.map((p) => (
              <button
                key={p.id}
                onClick={() => setPlanId(p.id)}
                className={cx(
                  'relative rounded-xl border-2 p-5 text-left transition',
                  planId === p.id ? 'border-brand bg-brand-soft/40' : 'border-line hover:border-brand/40',
                )}
              >
                {planId === p.id && (
                  <span className="absolute top-4 right-4 grid size-6 place-items-center rounded-full bg-brand text-white">
                    <Check size={14} />
                  </span>
                )}
                <p className="text-[12px] font-semibold tracking-[0.12em] text-brand uppercase">{p.name}</p>
                <p className="mt-2 font-display text-[32px] leading-none font-semibold">
                  {peso(p.monthly)}
                  <span className="ml-1 font-sans text-[13px] font-normal text-ink/50">/ month</span>
                </p>
                <dl className="mt-5 space-y-2 border-t border-line pt-4 text-[13px]">
                  {[
                    ['Quarterly', peso(p.quarterly)],
                    ['Semi-Annual', peso(p.semi)],
                    ['Annual', peso(p.annual)],
                    ...(p.spotCash ? [['Spot Cash', peso(p.spotCash)]] : []),
                    ['Memorial Worth', peso(p.memorial)],
                    ['Grocery Worth', peso(p.grocery)],
                    ['Term of Payment', `${p.term} Years`],
                  ].map(([l, v]) => (
                    <div key={l} className="flex justify-between">
                      <dt className="text-ink/55">{l}</dt>
                      <dd className="font-mono text-[12.5px]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </button>
            ))}
            {active.length === 0 && (
              <div className="col-span-full">
                <Empty title="No active plans" text="Activate a plan in Plan Management first." />
              </div>
            )}
          </div>
          {err.plan && <p className="px-5 text-[13px] text-alert">{err.plan}</p>}
          <div className="border-t border-line p-5">
            <Field label="Agent Assignment *" error={err.agent} className="max-w-sm">
              <select className={cx(sel, err.agent && errCls)} value={agentId} onChange={(e) => setAgentId(+e.target.value)}>
                <option value={0}>Select agent…</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.code}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Card>
      )}

      {step === 3 && plan && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ReviewCard title="Plan Holder Information" onEdit={() => setStep(0)}>
            <Info2 label="Full Name" value={`${f.surname}, ${f.first} ${f.middle}`} />
            <Info2 label="Sex" value={f.sex} />
            <Info2 label="Civil Status" value={f.civil} />
            <Info2 label="Income" value={f.income} />
            <Info2 label="Birth Date" value={fmtDate(f.birthDate)} />
            <Info2 label="Age" value={`${age} years old`} />
            <Info2 label="Birthplace" value={f.birthplace} />
            <Info2 label="Occupation" value={f.occupation} />
            <Info2 label="Religion" value={f.religion} />
            <Info2 label="Address" value={[f.street, f.barangay, f.city, f.province].join(', ')} />
          </ReviewCard>
          <ReviewCard title="Beneficiary Information" onEdit={() => setStep(1)}>
            {bens.map((b, idx) => (
              <div key={b.id ?? idx} className="col-span-2 flex justify-between border-b border-line/70 pb-2 text-[14px] last:border-0">
                <span className="font-medium">{b.name}</span>
                <span className="text-ink/60">
                  {b.relationship} · {ageAt(b.birthDate, serverToday)} yrs · {b.civil}
                </span>
              </div>
            ))}
          </ReviewCard>
          <ReviewCard title="Selected Plan" onEdit={() => setStep(2)}>
            <Info2 label="Plan Type" value={plan.name} />
            <Info2 label="Monthly Premium" value={peso(plan.monthly)} mono />
            {plan.spotCash ? <Info2 label="Spot Cash" value={peso(plan.spotCash)} mono /> : null}
            <Info2 label="Memorial Worth" value={peso(plan.memorial)} mono />
            <Info2 label="Grocery Worth" value={peso(plan.grocery)} mono />
            <Info2 label="Annual Premium" value={peso(plan.annual)} mono />
            <Info2 label="Term of Payment" value={`${plan.term} Years`} />
          </ReviewCard>
          <div className="grid gap-5">
            <ReviewCard title="Contestability Period">
              <Info2 label="Required Period" value={contestLabel(contestRequired(age))} />
              <Info2
                label="Rule Applied"
                value={age >= 66 ? '66 years old and above' : age >= 61 ? '61–65 years old' : '18–60 years old'}
              />
            </ReviewCard>
            <ReviewCard title="Agent Assignment" onEdit={() => setStep(2)}>
              <Info2 label="Agent" value={agents.find((a) => a.id === agentId)?.name} />
              <Info2 label="Agent Code" value={agents.find((a) => a.id === agentId)?.code} mono />
            </ReviewCard>
          </div>
        </div>
      )}

      <div className="mt-5 flex justify-between">
        <Button variant="outline" disabled={step === 0 || saving} onClick={() => setStep(step - 1)}>
          <ArrowLeft size={16} /> Go Back
        </Button>
        {step < 3 ? (
          <Button onClick={next}>
            {['Continue to Beneficiary', 'Continue to Plan Selection', 'Continue to Review'][step]} <ArrowRight size={16} />
          </Button>
        ) : (
          <Button onClick={confirm} disabled={saving}>
            <Check size={16} /> {saving ? 'Registering…' : 'Confirm Registration'}
          </Button>
        )}
      </div>
    </>
  )
}

function ReviewCard({ title, onEdit, children }: { title: string; onEdit?: () => void; children: React.ReactNode }) {
  return (
    <Card>
      <CardHead
        title={<span className="text-[13px] tracking-[0.08em] uppercase">{title}</span>}
        action={
          onEdit && (
            <Button size="sm" variant="ghost" onClick={onEdit}>
              <Pencil size={14} /> Edit
            </Button>
          )
        }
      />
      <dl className="grid grid-cols-2 gap-4 p-5">{children}</dl>
    </Card>
  )
}

function BeneficiaryStep({
  bens,
  setBens,
  error,
  serverToday,
}: {
  bens: Beneficiary[]
  setBens: (b: Beneficiary[]) => void
  error?: string
  serverToday: string
}) {
  const empty = { name: '', birthDate: '', relationship: '', civil: '' }
  const [b, setB] = useState(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const [err, setErr] = useState<Record<string, string>>({})

  const add = () => {
    const e: Record<string, string> = {}
    ;(Object.keys(empty) as (keyof typeof empty)[]).forEach((k) => {
      if (!b[k]) e[k] = 'Required'
    })
    setErr(e)
    if (Object.keys(e).length) return
    setBens(editing ? bens.map((x) => (String(x.id) === editing ? { ...b, id: editing } : x)) : [...bens, { ...b, id: `B-${Date.now()}` }])
    setB(empty)
    setEditing(null)
  }

  return (
    <Card>
      <CardHead title="Beneficiary Information" sub="Add one or more beneficiaries for this plan." />
      <div className="grid items-end gap-4 p-5 md:grid-cols-2 xl:grid-cols-[2fr_1.2fr_.7fr_1fr_1fr_auto]">
        <Field label="Beneficiary Name" error={err.name}>
          <input className={cx(inputCls, err.name && errCls)} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} placeholder="Maria Dela Cruz" />
        </Field>
        <Field label="Birth Date" error={err.birthDate}>
          <input type="date" max={serverToday} className={cx(inputCls, err.birthDate && errCls)} value={b.birthDate} onChange={(e) => setB({ ...b, birthDate: e.target.value })} />
        </Field>
        <Field label="Age">
          <input disabled className={inputCls} value={b.birthDate ? ageAt(b.birthDate, serverToday) : ''} />
        </Field>
        <Field label="Relationship" error={err.relationship}>
          <select className={cx(sel, err.relationship && errCls)} value={b.relationship} onChange={(e) => setB({ ...b, relationship: e.target.value })}>
            <option value="">Select…</option>
            {['Spouse', 'Child', 'Parent', 'Sibling', 'Other'].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
        <Field label="Civil Status" error={err.civil}>
          <select className={cx(sel, err.civil && errCls)} value={b.civil} onChange={(e) => setB({ ...b, civil: e.target.value })}>
            <option value="">Select…</option>
            {['Single', 'Married', 'Widowed', 'Separated'].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
        <Button variant="subtle" onClick={add}>
          <Plus size={16} /> {editing ? 'Update' : 'Add Beneficiary'}
        </Button>
      </div>
      {error && !bens.length && <p className="px-5 pb-3 text-[13px] text-alert">{error}</p>}
      {bens.length === 0 ? (
        <div className="border-t border-line">
          <Empty title="No beneficiaries added" text="Use “+ Add Beneficiary” above." />
        </div>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full">
            <thead>
              <tr>
                {['Beneficiary Name', 'Birth Date', 'Age', 'Relation', 'Civil Status', 'Actions'].map((c) => (
                  <th key={c} className={th}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bens.map((x) => (
                <tr key={x.id}>
                  <td className={cx(td, 'font-medium')}>{x.name}</td>
                  <td className={td}>{fmtDate(x.birthDate)}</td>
                  <td className={td}>{ageAt(x.birthDate, serverToday)}</td>
                  <td className={td}>{x.relationship}</td>
                  <td className={td}>{x.civil}</td>
                  <td className={td}>
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setB({ name: x.name, birthDate: x.birthDate, relationship: x.relationship, civil: x.civil })
                          setEditing(String(x.id))
                        }}
                      >
                        <Pencil size={14} /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="hover:!text-alert" onClick={() => setBens(bens.filter((y) => y.id !== x.id))}>
                        <Trash2 size={14} /> Remove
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
  )
}

function AgentForm() {
  const { toast } = useStore()
  const empty = { name: '', age: '', contact: '', email: '', address: '', username: '', password: '' }
  const [f, setF] = useState(empty)
  const [err, setErr] = useState<Record<string, string>>({})
  const [nextCode, setNextCode] = useState('AG-...')
  const [done, setDone] = useState<{ code: string; username: string } | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.get<{ nextAgentCode: string }>('/api/admin/agents').then((r) => setNextCode(r.nextAgentCode)).catch(() => {})
  }, [done])

  const submit = async () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Required'
    if (!(+f.age >= 18)) e.age = 'Agent must be at least 18.'
    if (!/^09\d{2}\s?\d{3}\s?\d{4}$/.test(f.contact.trim())) e.contact = 'Use format 09XX XXX XXXX'
    if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Enter a valid email.'
    if (!f.address.trim()) e.address = 'Required'
    if (f.username.trim().length < 3) e.username = 'Minimum 3 characters.'
    if (f.password.length < 6) e.password = 'Minimum 6 characters.'
    setErr(e)
    if (Object.keys(e).length) return

    setSaving(true)
    try {
      const res = await api.post<{ code: string; username: string }>('/api/admin/agents', {
        ...f,
        age: +f.age,
      })
      toast('Agent Successfully Registered', `${f.name} · ${res.code} (@${res.username})`)
      setDone(res)
    } catch (ex) {
      toast('Agent registration failed', ex instanceof Error ? ex.message : 'Unable to register agent.', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <Card className="mx-auto max-w-xl p-10 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-leaf-soft text-leaf">
          <CheckCircle2 size={28} />
        </div>
        <h2 className="mt-5 font-display text-2xl font-semibold">Agent Successfully Registered</h2>
        <p className="mt-2 text-[14px] text-ink/60">
          {f.name} can now sign into the Agent Portal as <span className="font-mono font-semibold">@{done.username}</span>.
        </p>
        <p className="mx-auto mt-6 w-fit rounded-lg border border-dashed border-brand/40 bg-brand-soft px-6 py-3 font-mono text-2xl font-medium text-brand-deep">
          {done.code}
        </p>
        <Button
          className="mt-8"
          variant="outline"
          onClick={() => {
            setF(empty)
            setDone(null)
          }}
        >
          Register another agent
        </Button>
      </Card>
    )
  }

  const inp = (k: keyof typeof empty, ph: string, type = 'text') => (
    <input
      type={type}
      className={cx(inputCls, err[k] && errCls)}
      value={f[k]}
      placeholder={ph}
      onChange={(e) => setF({ ...f, [k]: e.target.value })}
    />
  )

  return (
    <Card className="max-w-3xl">
      <CardHead title="Agent Registration & Portal Account" action={<Badge tone="teal">Agent Code {nextCode}</Badge>} />
      <div className="grid gap-4 p-5 md:grid-cols-2">
        <Field label="Full Name *" error={err.name} className="md:col-span-2">
          {inp('name', 'Juanito Ramos')}
        </Field>
        <Field label="Age *" error={err.age}>
          {inp('age', '35', 'number')}
        </Field>
        <Field label="Contact Number *" error={err.contact}>
          {inp('contact', '0917 123 4567')}
        </Field>
        <Field label="Email *" error={err.email}>
          {inp('email', 'name@diamondmemorial.ph', 'email')}
        </Field>
        <Field label="Agent Code" hint="System-generated">
          <input disabled className={inputCls + ' font-mono'} value={nextCode} />
        </Field>
        <Field label="Residential Address *" error={err.address} className="md:col-span-2">
          {inp('address', 'Purok 2, Brgy. Real, Calamba City, Laguna')}
        </Field>
        <Field label="Agent Portal Username *" error={err.username}>
          {inp('username', 'juanito.ramos')}
        </Field>
        <Field label="Initial Password * (stored as bcrypt)" error={err.password}>
          {inp('password', 'At least 6 characters', 'password')}
        </Field>
      </div>
      <div className="flex justify-end border-t border-line p-5">
        <Button onClick={submit} disabled={saving}>
          <Check size={16} /> {saving ? 'Registering…' : 'Register Agent'}
        </Button>
      </div>
    </Card>
  )
}
