import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, Info, X, Inbox } from 'lucide-react'
import { useStore } from '../lib/store'

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ')

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'subtle'
  size?: 'sm' | 'md' | 'lg'
}
export function Button({ variant = 'primary', size = 'md', className, ...p }: BtnProps) {
  const v = {
    primary: 'bg-brand text-white hover:bg-brand-deep shadow-[0_1px_0_rgba(0,0,0,.08)]',
    outline: 'border border-line bg-white text-ink hover:border-ink/35',
    ghost: 'text-ink/70 hover:bg-mist hover:text-ink',
    danger: 'bg-alert text-white hover:brightness-95',
    subtle: 'bg-brand-soft text-brand-deep hover:bg-[#d4e8ea]',
  }[variant]
  const s = { sm: 'h-8 px-3 text-[13px]', md: 'h-10 px-4 text-sm', lg: 'h-12 px-6 text-[15px]' }[size]
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-40',
        v, s, className,
      )}
    />
  )
}

const TONES: Record<string, string> = {
  green: 'bg-leaf-soft text-leaf',
  red: 'bg-alert-soft text-alert',
  amber: 'bg-amber-soft text-amber',
  teal: 'bg-brand-soft text-brand-deep',
  gray: 'bg-mist text-ink/60',
}

// Color scheme per spec: Paid = green, Pending = yellow/amber, Missed/Rejected = red, Lapsed = gray
const STATUS_TONE: Record<string, string> = {
  ACTIVE: 'green',
  PAID: 'green',
  'Up to Date': 'green',
  Active: 'green',
  Paid: 'green',
  Contestable: 'green',
  Completed: 'teal',

  PENDING: 'amber',
  Pending: 'amber',
  'Pending Remittance': 'amber',
  Due: 'amber',
  Unpaid: 'amber',
  'Not yet contestable': 'amber',

  MISSED: 'red',
  Missed: 'red',
  Overdue: 'red',
  Rejected: 'red',
  REJECTED: 'red',

  LAPSED: 'gray',
  Lapsed: 'gray',
  'Reset (Lapsed)': 'gray',
  'In Progress': 'gray',
  Inactive: 'gray',
  Archived: 'gray',
}

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const t = tone ?? STATUS_TONE[String(children)] ?? 'gray'
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tracking-wide whitespace-nowrap', TONES[t])}>
      <span className="size-1.5 rounded-full bg-current opacity-80" />
      {children}
    </span>
  )
}

export const inputCls =
  'h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink placeholder:text-ink/35 transition focus:border-brand focus:ring-3 focus:ring-brand/15 focus:outline-none disabled:bg-mist disabled:text-ink/60'
export const errCls = '!border-alert focus:!ring-alert/15'

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1.5', className)}>
      <span className="text-[12.5px] font-medium text-ink/75">{label}</span>
      {children}
      {error ? <span className="text-xs text-alert">{error}</span> : hint ? <span className="text-xs text-ink/45">{hint}</span> : null}
    </label>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-lg border border-line bg-white', className)}>{children}</div>
}

export function CardHead({ title, sub, action }: { title: ReactNode; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
      <div>
        <h3 className="font-display text-[17px] font-semibold text-ink">{title}</h3>
        {sub && <p className="mt-0.5 text-[13px] text-ink/55">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function Info2({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold tracking-[0.08em] text-ink/45 uppercase">{label}</dt>
      <dd className={cx('mt-1 text-[14px] break-words text-ink', mono && 'font-mono text-[13px]')}>{value || '—'}</dd>
    </div>
  )
}

export function ContestBar({ value, required, lapsed }: { value: number; required: number; lapsed?: boolean }) {
  const v = Math.min(value, required)
  return (
    <div>
      <div className="flex gap-[3px]">
        {Array.from({ length: required }, (_, i) => (
          <span
            key={i}
            className={cx('h-3 flex-1 rounded-[2px] transition-colors', i < v ? (v >= required ? 'bg-leaf' : 'bg-brand') : lapsed ? 'bg-alert-soft' : 'bg-mist')}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[12px] text-ink/55">
        <span>{v} / {required} months</span>
        <span>{Math.round((v / required) * 100)}%</span>
      </div>
    </div>
  )
}

export function Modal({ open, onClose, title, sub, children, footer, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: string; sub?: string; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className={cx('w-full rounded-xl bg-white shadow-2xl ring-1 ring-ink/10', width)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold">{title}</h2>
            {sub && <p className="mt-0.5 text-[13px] text-ink/55">{sub}</p>}
          </div>
          <button onClick={onClose} className="-mr-2 rounded-md p-1.5 text-ink/50 hover:bg-mist hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 rounded-b-xl border-t border-line bg-paper px-6 py-3.5">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ open, onClose, onConfirm, title, text, confirmLabel = 'Confirm', danger, busy }: { open: boolean; onClose: () => void; onConfirm: () => void | Promise<void>; title: string; text: string; confirmLabel?: string; danger?: boolean; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} disabled={busy} onClick={async () => { await onConfirm(); onClose() }}>{confirmLabel}</Button></>}>
      <p className="text-sm leading-relaxed text-ink/70">{text}</p>
    </Modal>
  )
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-mist text-ink/40"><Inbox size={20} /></div>
      <p className="font-medium text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[13px] text-ink/55">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-9 animate-pulse rounded bg-mist" style={{ opacity: 1 - i * 0.15 }} />
      ))}
    </div>
  )
}

export const th = 'px-4 py-3 text-left text-[11px] font-semibold tracking-[0.07em] text-ink/50 uppercase whitespace-nowrap bg-paper border-b border-line'
export const td = 'px-4 py-3 text-[13.5px] whitespace-nowrap border-b border-line/70'

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; icon?: ReactNode }[] }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-line bg-white p-1">
      {items.map((it) => (
        <button key={it.value} onClick={() => onChange(it.value)}
          className={cx('flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors', value === it.value ? 'bg-brand text-white' : 'text-ink/60 hover:text-ink')}>
          {it.icon}{it.label}
        </button>
      ))}
    </div>
  )
}

export function Toasts() {
  const { toasts } = useStore()
  return (
    <div className="no-print fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="flex gap-3 rounded-lg border border-line bg-white p-4 shadow-xl" style={{ animation: 'toastIn .25s ease-out' }}>
          <span className={cx('mt-0.5', t.tone === 'success' ? 'text-leaf' : t.tone === 'error' ? 'text-alert' : 'text-brand')}>
            {t.tone === 'success' ? <CheckCircle2 size={18} /> : t.tone === 'error' ? <AlertTriangle size={18} /> : <Info size={18} />}
          </span>
          <div>
            <p className="text-sm font-semibold">{t.title}</p>
            {t.text && <p className="mt-0.5 text-[13px] text-ink/60">{t.text}</p>}
          </div>
        </div>
      ))}
      <style>{'@keyframes toastIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}'}</style>
    </div>
  )
}

export function PageHead({ crumbs, title, sub, action }: { crumbs?: { label: string; onClick?: () => void }[]; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {crumbs && (
          <nav className="mb-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink/50">
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-ink/25">/</span>}
                {c.onClick ? <button onClick={c.onClick} className="hover:text-brand">{c.label}</button> : <span className="text-ink/75">{c.label}</span>}
              </span>
            ))}
          </nav>
        )}
        <h1 className="font-display text-[30px] leading-tight font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-[14.5px] text-ink/60">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  )
}
