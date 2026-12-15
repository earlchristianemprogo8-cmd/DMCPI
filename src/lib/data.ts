export type AuthUser = {
  role: 'admin' | 'agent'
  id: number
  code: string
  name: string
  username: string
  email: string
}

export type PlanBenefit = {
  id?: number
  title: string
  description: string
}

export type Plan = {
  id: number
  code: string
  name: string
  monthly: number
  quarterly: number
  semi: number
  annual: number
  memorial: number
  grocery: number
  term: number
  spotCash?: number | null
  isArchived?: boolean
  benefits?: PlanBenefit[]
  effective: string
  expiration: string
  status: 'Active' | 'Inactive'
  subscriberCount?: number
}

export type Agent = {
  id: number
  code: string
  name: string
  age: number
  contact: string
  email: string
  address: string
  username?: string
  isActive?: boolean
  holderCount?: number
  pendingCount?: number
}

export type Beneficiary = {
  id?: number | string
  name: string
  birthDate: string
  age?: number
  relationship: string
  civil: string
}

export type PaymentStatus = 'Paid' | 'Pending' | 'Rejected' | 'Missed' | 'Lapsed' | 'Due'

export type Payment = {
  id: number
  code: string
  holderId?: number
  date: string
  month: string
  amount: number
  agentId?: number | null
  agentName?: string | null
  adminId?: number | null
  adminName?: string | null
  remittanceId?: number | null
  ref?: string | null
  status: 'Paid' | 'Pending' | 'Rejected' | 'Missed'
  note?: string | null
  rejectionReason?: string | null
  dateRecorded?: string | null
}

export type LedgerRow = {
  month: string
  status: PaymentStatus
  payment: Payment | null
  rejectedPayment?: {
    id: number
    code?: string
    date?: string
    amount?: number
    reason?: string | null
  } | null
}

export type HolderListItem = {
  id: number
  holderCode: string
  holderNo: string
  name: string
  fullName: string
  birthDate: string
  planName: string
  monthlyPremium: number
  agentId: number
  agentCode: string
  agentName: string
  regDate: string
  lastPaymentDate: string | null
  nextPayment: string
  streak: number
  required: number
  completed: boolean
  planStatus: 'Active' | 'Lapsed'
  paymentStatus: 'Up to Date' | 'Due' | 'Overdue' | 'Pending' | 'Lapsed'
  monthStatus?: PaymentStatus | null
}

export type HolderDetail = {
  holder: {
    id: number
    holderCode: string
    holderNo: string
    surname: string
    first: string
    middle: string
    sex: string
    civil: string
    income: string
    birthDate: string
    birthplace: string
    occupation: string
    religion: string
    street: string
    barangay: string
    city: string
    province: string
    regDate: string
    regAge: number
    agentId: number
    agentCode: string
    agentName: string
    plan: {
      id: number
      name: string
      monthly: number
      quarterly: number
      semi: number
      annual: number
      memorial: number
      grocery: number
      term: number
      spotCash?: number | null
    }
    beneficiaries: Beneficiary[]
  }
  derived: {
    age: number
    streak: number
    required: number
    completed: boolean
    contestableDate: string | null
    lapsed: boolean
    planStatus: 'Active' | 'Lapsed'
    paymentStatus: 'Up to Date' | 'Due' | 'Overdue' | 'Pending' | 'Lapsed'
    contestStatus: 'In Progress' | 'Completed' | 'Reset (Lapsed)'
    currentPaid: boolean
    currentPending: boolean
    lastPayment: Payment | null
    nextPayment: string
    rows: LedgerRow[]
  }
  documents: {
    id: number
    title: string
    type: string
    fileName: string
    mimeType: string
    fileSize: number
    uploadedBy: string
    uploadedAt: string
  }[]
  contestabilityLogs: {
    log_id: number
    event_type: string
    streak_count: number
    required_months: number
    is_contestable: boolean
    contestable_date: string | null
    remarks: string
    created_at: string
  }[]
}

export type NotificationItem = {
  id: number
  type: string
  message: string
  referenceId: number | null
  isRead: boolean
  createdAt: string
}

/* ---------- formatting helpers ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const addMonth = (k: string, n: number) => {
  const [y, m] = k.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

export const monthRange = (a: string, b: string) => {
  const out: string[] = []
  for (let k = a; k <= b; k = addMonth(k, 1)) out.push(k)
  return out
}

export const fmtMonth = (k: string) => {
  if (!k || k.length < 7) return k || '—'
  return `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`
}

export const fmtMonthShort = (k: string) => {
  if (!k || k.length < 7) return k || '—'
  return `${MONTHS[+k.slice(5, 7) - 1].slice(0, 3)} ${k.slice(0, 4)}`
}

export const fmtDate = (d: string) => {
  if (!d) return '—'
  return `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`
}

export const fmtShort = (d: string) => {
  if (!d) return '—'
  return `${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`
}

export const fmtDateTime = (dt: string) => {
  if (!dt) return '—'
  const datePart = dt.slice(0, 10)
  const timePart = dt.slice(11, 16)
  return timePart ? `${fmtShort(datePart)} · ${timePart}` : fmtShort(datePart)
}

const pf = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const peso = (n: number) => `₱${pf.format(n)}`
export const pesoInt = (n: number) => `₱${Math.round(n).toLocaleString('en-PH')}`

export const ageAt = (birth: string, on: string) => {
  if (!birth || !on) return 0
  const [by, bm, bd] = birth.split('-').map(Number)
  const [y, m, d] = on.split('-').map(Number)
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

export const contestRequired = (age: number) => (age >= 66 ? 36 : age >= 61 ? 24 : 12)
export const contestLabel = (m: number) => `${m / 12} year${m > 12 ? 's' : ''} (${m} months)`
export const holderName = (h: { first: string; surname: string }) => `${h.first} ${h.surname}`
export const holderFull = (h: { surname: string; first: string; middle?: string }) =>
  `${h.surname}, ${h.first}${h.middle ? ' ' + h.middle : ''}`
export const holderAddress = (h: { street: string; barangay: string; city: string; province: string }) =>
  [h.street, h.barangay, h.city, h.province].filter(Boolean).join(', ')
