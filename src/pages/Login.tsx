import { useState } from 'react'
import { Eye, EyeOff, ArrowLeft, Lock, Shield, Briefcase } from 'lucide-react'
import logo from '../assets/logo.jpg'
import { useStore } from '../lib/store'
import { Button, Field, Modal, Tabs, errCls, inputCls, cx } from '../components/ui'

export default function Login() {
  const { login, go, toast } = useStore()
  const [role, setRole] = useState<'admin' | 'agent'>('admin')
  const [user, setUser] = useState('admin@diamondmemorial.ph')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState<{ user?: string; pw?: string; form?: string }>({})
  const [loading, setLoading] = useState(false)
  const [forgot, setForgot] = useState(false)

  const switchRole = (r: 'admin' | 'agent') => {
    setRole(r)
    setErr({})
    setPw('')
    setUser(r === 'admin' ? 'admin@diamondmemorial.ph' : 'maria.santos')
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n: typeof err = {}
    if (!user.trim()) n.user = 'Username or email is required.'
    if (!pw) n.pw = 'Password is required.'
    setErr(n)
    if (Object.keys(n).length) return

    setLoading(true)
    try {
      const authedUser = await login(user.trim(), pw, role)
      toast(
        `Welcome back, ${authedUser.name}`,
        authedUser.role === 'admin'
          ? 'Signed in to Main Office Administration.'
          : 'Signed in to Agent Collections Portal.',
      )
    } catch (ex) {
      setErr({ form: ex instanceof Error ? ex.message : 'Invalid credentials.' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-deep p-12 text-white lg:flex">
        <div className="absolute -right-32 -bottom-32 size-[520px] rounded-full border border-white/10" />
        <div className="absolute -right-10 -bottom-10 size-[320px] rounded-full border border-white/10" />
        <img src={logo} alt="Diamond Memorial Care Plans, Inc." className="relative w-[340px] rounded" />
        <div className="relative max-w-md">
          <p className="text-[12px] font-semibold tracking-[0.14em] text-white/60 uppercase">
            {role === 'admin' ? 'Main Office Administration' : 'Field Agent Portal'}
          </p>
          <h2 className="mt-3 font-display text-[40px] leading-[1.1] font-semibold">
            Plan Holder and Insurance Management System
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/70">
            {role === 'admin'
              ? 'Plan Holders Ledger, registration, plans, pending remittance approval, and audit reports.'
              : 'View your assigned plan holders due this month, record field cash collections, and track remittance approvals.'}
          </p>
        </div>
        <p className="relative text-[12px] text-white/45">Authorized personnel only. Bcrypt-protected sessions with audit logging.</p>
      </aside>
      <main className="flex flex-col bg-white px-6 py-8 sm:px-12">
        <Button variant="ghost" size="sm" className="self-start" onClick={() => go({ name: 'home' })}>
          <ArrowLeft size={15} /> Public lookup
        </Button>
        <div className="m-auto w-full max-w-sm py-10">
          <img src={logo} alt="" className="mb-8 w-56 rounded lg:hidden" />
          <div className="mb-5 grid size-11 place-items-center rounded-lg bg-brand-soft text-brand">
            <Lock size={20} />
          </div>
          <h1 className="font-display text-[30px] font-semibold tracking-tight">Portal Sign In</h1>
          <p className="mt-1 text-[14px] text-ink/55">Select your role to sign in.</p>

          <div className="mt-5">
            <Tabs
              value={role}
              onChange={switchRole}
              items={[
                { value: 'admin', label: 'Administrator', icon: <Shield size={15} /> },
                { value: 'agent', label: 'Field Agent', icon: <Briefcase size={15} /> },
              ]}
            />
          </div>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {err.form && (
              <div className="rounded-md border border-alert/25 bg-alert-soft px-3 py-2.5 text-[13px] text-alert">
                {err.form}
              </div>
            )}
            <Field label={role === 'admin' ? 'Username / Email' : 'Agent Username / Email'} error={err.user}>
              <input
                className={cx(inputCls, err.user && errCls)}
                value={user}
                onChange={(e) => setUser(e.target.value)}
                autoComplete="username"
              />
            </Field>
            <Field
              label="Password"
              error={err.pw}
              hint={role === 'admin' ? 'Seeded password: admin123' : 'Seeded agent password: agent123'}
            >
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  className={cx(inputCls, 'pr-10', err.pw && errCls)}
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-ink/40 hover:text-ink"
                  aria-label="Toggle password"
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </Field>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-ink/50">{role === 'agent' ? 'Scoped to assigned holders' : 'Full office access'}</span>
              <button type="button" onClick={() => setForgot(true)} className="font-medium text-brand hover:underline">
                Forgot Password?
              </button>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? 'Signing in…' : `Sign in as ${role === 'admin' ? 'Admin' : 'Agent'}`}
            </Button>
          </form>
          <p className="mt-8 text-[12px] leading-relaxed text-ink/45">
            Plan holders do not need an account. To check your plan status, use the public lookup on the homepage.
          </p>
        </div>
      </main>
      <Modal
        open={forgot}
        onClose={() => setForgot(false)}
        title="Reset password"
        width="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setForgot(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setForgot(false)
                toast('Password reset', 'Please contact the Main Office systems administrator.', 'info')
              }}
            >
              Request Reset
            </Button>
          </>
        }
      >
        <Field label="Account email or username">
          <input className={inputCls} defaultValue={user} />
        </Field>
      </Modal>
    </div>
  )
}
