import ExcelJS from 'exceljs'
import { fmtMonth, fmtShort } from './data'

export type TemplateReportRow = {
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

export type TemplateSummaryGroup = {
  name: string
  payments: number
  revenue: number
  holders: number
  missed: number
}

export type TemplateRegisteredHolder = {
  id: number
  holderNo: string
  fullName: string
  planName: string
  monthlyPremium: number
  agentId: number
  agentName: string
  streak: number
  planStatus: 'Active' | 'Lapsed'
}

export type TemplateReportPayload = {
  title: string
  start: string
  end: string
  generatedDate: string
  rows: TemplateReportRow[]
  newCount: number
  registeredAgents?: { id: number; name: string }[]
  registeredHolders?: TemplateRegisteredHolder[]
  sum: {
    payments: number
    revenue: number
    paid: number
    lapsed: number
    missed: number
    avg: number
    byPlan: TemplateSummaryGroup[]
    byAgent: TemplateSummaryGroup[]
  }
}

function triggerDownload(buffer: ArrayBuffer | Uint8Array, filename: string) {
  const bytes = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer)
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function inspectExcelTemplate(buffer: ArrayBuffer): Promise<{ sheetNames: string[] }> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  return { sheetNames: wb.worksheets.map((w) => w.name) }
}

const ROW_TAG_REGEX = /\{\{(ROW_NUM|HOLDER_NO|HOLDER_NAME|PLAN|AGENT|PAYMENT_DATE|MONTH|AMOUNT|STATUS|STREAK|CONTESTABILITY)\}\}/
const PLAN_TAG_REGEX = /\{\{(PLAN_NAME|PLAN_PAYMENTS|PLAN_HOLDERS|PLAN_MISSED|PLAN_REVENUE)\}\}/
const AGENT_TAG_REGEX = /\{\{(AGENT_NAME|AGENT_PAYMENTS|AGENT_HOLDERS|AGENT_MISSED|AGENT_REVENUE)\}\}/

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value
  if (v === null || v === undefined) return ''
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
    return v.richText.map((r) => r.text).join('')
  }
  return ''
}

function cloneStyle(style: Partial<ExcelJS.Style>): Partial<ExcelJS.Style> {
  return JSON.parse(JSON.stringify(style)) as Partial<ExcelJS.Style>
}

function shiftFormulaRanges(formula: string, startRow: number, delta: number): string {
  if (delta <= 0) return formula
  return formula.replace(/(\$?[A-Z]{1,3})(\$?)(\d+):(\$?[A-Z]{1,3})(\$?)(\d+)/g, (full, c1, d1, r1s, c2, d2, r2s) => {
    const r1 = parseInt(r1s, 10)
    const r2 = parseInt(r2s, 10)
    // Expand range ending at startRow (e.g. SUM(G6:G6) -> SUM(G6:G45))
    if (r1 <= startRow && r2 === startRow) {
      return `${c1}${d1}${r1}:${c2}${d2}${r2 + delta}`
    }
    if (r1 > startRow && r2 > startRow) {
      return `${c1}${d1}${r1 + delta}:${c2}${d2}${r2 + delta}`
    }
    return full
  })
}

function expandTemplateRows<T>(
  ws: ExcelJS.Worksheet,
  tplRowIdx: number,
  items: T[],
  fillCell: (cell: ExcelJS.Cell, templateText: string, item: T, idx: number, colIdx: number) => void,
) {
  if (items.length === 0) return
  const tplRow = ws.getRow(tplRowIdx)
  const maxCol = Math.max(ws.columnCount, tplRow.cellCount, 12)
  const colMeta: { text: string; style: Partial<ExcelJS.Style> }[] = []
  for (let c = 1; c <= maxCol; c++) {
    const cell = tplRow.getCell(c)
    colMeta.push({
      text: cellText(cell),
      style: cloneStyle(cell.style),
    })
  }
  const rowHeight = tplRow.height
  const delta = items.length - 1

  if (delta > 0) {
    // Shift formulas below template row before splicing
    for (let r = tplRowIdx + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r)
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (cell.value && typeof cell.value === 'object' && 'formula' in cell.value && cell.value.formula) {
          cell.value = {
            ...cell.value,
            formula: shiftFormulaRanges(cell.value.formula, tplRowIdx, delta),
          }
        }
      })
    }
    const blanks = Array.from({ length: delta }, () => [])
    ws.spliceRows(tplRowIdx + 1, 0, ...blanks)
  }

  items.forEach((item, idx) => {
    const targetRow = ws.getRow(tplRowIdx + idx)
    if (rowHeight) targetRow.height = rowHeight
    for (let c = 1; c <= maxCol; c++) {
      const cell = targetRow.getCell(c)
      const meta = colMeta[c - 1]
      cell.style = cloneStyle(meta.style)
      fillCell(cell, meta.text, item, idx, c)
    }
  })
}

function detectHeaderColumns(ws: ExcelJS.Worksheet): { headerRowIdx: number; colMap: Map<number, string> } | null {
  const matchers: [RegExp, string][] = [
    [/^(no\.?|#|seq)$/i, 'rowNum'],
    [/plan\s*holder\s*(no|id|#)|policy\s*(no|id|#)|holder\s*id/i, 'holderNo'],
    [/plan\s*holder(\s*name)?$|^name$|^member(\s*name)?$|^client(\s*name)?$/i, 'name'],
    [/plan(\s*type|\s*name)?$|^package$/i, 'plan'],
    [/^agent|^collector/i, 'agent'],
    [/payment\s*date|^date(\s*paid)?$/i, 'date'],
    [/month|covered/i, 'month'],
    [/amount|premium|collection/i, 'amount'],
    [/payment\s*status|^status$/i, 'status'],
    [/streak|months\s*paid/i, 'streak'],
    [/contest/i, 'contest'],
  ]

  for (let r = 1; r <= Math.min(ws.rowCount, 30); r++) {
    const row = ws.getRow(r)
    const map = new Map<number, string>()
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const txt = cellText(cell).replace(/\s+/g, ' ').trim()
      if (!txt) return
      for (const [re, key] of matchers) {
        if (re.test(txt)) {
          map.set(colNumber, key)
          break
        }
      }
    })
    if (map.size >= 2) {
      return { headerRowIdx: r, colMap: map }
    }
  }
  return null
}

function isFFSOConsolidatedWorkbook(wb: ExcelJS.Workbook): boolean {
  const hasSummary = wb.worksheets.some((w) => w.name.trim().toUpperCase() === 'SUMMARY')
  const hasAgentSheet = wb.worksheets.some((w) => {
    const t = cellText(w.getCell('B7')).toUpperCase()
    return t.includes('CONSOLIDATED') || t.includes('REMITTANCE')
  })
  return hasSummary && hasAgentSheet
}

function exportFFSOConsolidatedWorkbook(wb: ExcelJS.Workbook, payload: TemplateReportPayload) {
  wb.calcProperties.fullCalcOnLoad = true

  const summarySheet = wb.worksheets.find((w) => w.name.trim().toUpperCase() === 'SUMMARY')!
  const agentSheets = wb.worksheets.filter((w) => w !== summarySheet)

  // Period label (e.g., "DECEMBER 2026")
  const periodLabel = payload.rows[0]?.month
    ? fmtMonth(payload.rows[0].month).toUpperCase()
    : `${fmtShort(payload.start)} - ${fmtShort(payload.end)}`.toUpperCase()

  // Update SUMMARY header period & date without touching styles
  summarySheet.getCell('K10').value = periodLabel
  summarySheet.getCell('O10').value = fmtShort(payload.generatedDate).toUpperCase()

  const b5Text = cellText(summarySheet.getCell('B5'))
  if (b5Text.includes('FOR THE MONTH OF')) {
    summarySheet.getCell('B5').value = b5Text.replace(/FOR THE MONTH OF\s+.*/i, `FOR THE MONTH OF ${periodLabel}`)
  }

  // Remove old attached agent sheets from the uploaded template
  for (const ws of agentSheets) {
    wb.removeWorksheet(ws.id)
  }

  // Unmerge D14:D29 if present so rows can expand cleanly for all DB plan holders
  try {
    summarySheet.unMergeCells('D14:D29')
  } catch {
    // ignore if not merged
  }

  const holders = payload.registeredHolders ?? []
  const paidByHolder = new Map<number, number>()
  for (const r of payload.rows) {
    if (r.status === 'PAID' && r.amount > 0) {
      paidByHolder.set(r.id, (paidByHolder.get(r.id) ?? 0) + r.amount)
    }
  }

  // Update SUMMARY column headers to reflect Plan Holder Ledger records
  summarySheet.getCell('B13').value = 'PLAN HOLDER NAME'
  summarySheet.getCell('C13').value = 'PLAN'
  summarySheet.getCell('D13').value = 'AGENT'
  summarySheet.getCell('E13').value = 'PLAN HOLDER NO.'
  summarySheet.getCell('F13').value = 'ACTIVE'
  summarySheet.getCell('G13').value = 'STREAK'
  summarySheet.getCell('H13').value = 'LAPSED'
  summarySheet.getCell('I13').value = 'MONTHLY / PAID'

  const baseSlots = 16 // rows 14..29
  if (holders.length > baseSlots) {
    const delta = holders.length - baseSlots
    const tplRow = summarySheet.getRow(14)
    const tplStyles = Array.from({ length: 26 }, (_, c) => cloneStyle(tplRow.getCell(c + 1).style))
    const blanks = Array.from({ length: delta }, () => [])
    summarySheet.spliceRows(30, 0, ...blanks)
    for (let i = 0; i < delta; i++) {
      const r = summarySheet.getRow(30 + i)
      tplStyles.forEach((st, c) => {
        r.getCell(c + 1).style = cloneStyle(st)
      })
    }
    const lastHolderRow = 13 + holders.length
    const totalRow = summarySheet.getRow(30 + delta)
    for (let c = 1; c <= 26; c++) {
      const cell = totalRow.getCell(c)
      const v = cell.value
      if (v && typeof v === 'object' && 'formula' in v && typeof v.formula === 'string') {
        cell.value = { formula: v.formula.replace(/29\b/g, String(lastHolderRow)) }
      }
    }
  }

  const clearCount = Math.max(holders.length, baseSlots)
  for (let idx = 0; idx < clearCount; idx++) {
    const rowIdx = 14 + idx
    const sRow = summarySheet.getRow(rowIdx)
    const h = holders[idx]
    if (!h) {
      for (let c = 1; c <= 26; c++) sRow.getCell(c).value = null
      continue
    }
    for (let c = 10; c <= 26; c++) sRow.getCell(c).value = null
    sRow.getCell(1).value = idx + 1
    sRow.getCell(2).value = h.fullName.toUpperCase()
    sRow.getCell(3).value = h.planName
    sRow.getCell(4).value = h.agentName
    sRow.getCell(5).value = h.holderNo
    sRow.getCell(6).value = h.planStatus === 'Lapsed' ? 0 : 1
    sRow.getCell(7).value = h.streak
    sRow.getCell(8).value = h.planStatus === 'Lapsed' ? 1 : 0
    sRow.getCell(9).value = paidByHolder.get(h.id) ?? h.monthlyPremium
  }

  // Add a dedicated PLAN HOLDER LEDGER sheet with ONLY the real plan holders from the DB
  if (holders.length > 0) {
    const ledgerSheet = wb.addWorksheet('PLAN HOLDER LEDGER')
    ledgerSheet.getCell('A1').value = 'DIAMOND MEMORIAL CARE PLANS, INC.'
    ledgerSheet.getCell('A1').font = { bold: true, size: 12 }
    ledgerSheet.getCell('A2').value = 'PLAN HOLDER LEDGER (DATABASE RECORDS)'
    ledgerSheet.getCell('A2').font = { bold: true, size: 10 }

    const headers = ['NO.', 'PLAN HOLDER NO.', 'PLAN HOLDER NAME', 'PLAN', 'AGENT', 'MONTHLY PREMIUM', 'STREAK', 'STATUS']
    headers.forEach((h, i) => {
      const cell = ledgerSheet.getRow(4).getCell(i + 1)
      cell.value = h
      cell.font = { bold: true, size: 9 }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDFEEE4' } }
    })

    holders.forEach((h, hIdx) => {
      const r = ledgerSheet.getRow(5 + hIdx)
      r.getCell(1).value = hIdx + 1
      r.getCell(2).value = h.holderNo
      r.getCell(3).value = h.fullName
      r.getCell(4).value = h.planName
      r.getCell(5).value = h.agentName
      r.getCell(6).value = h.monthlyPremium
      r.getCell(6).numFmt = '#,##0.00'
      r.getCell(7).value = h.streak
      r.getCell(8).value = h.planStatus
    })
  }
}

export async function populateReportWorkbook(
  buffer: ArrayBuffer,
  payload: TemplateReportPayload,
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)

  if (isFFSOConsolidatedWorkbook(wb)) {
    exportFFSOConsolidatedWorkbook(wb, payload)
    return wb
  }

  const scalarMap: Record<string, string | number> = {
    '{{COMPANY_NAME}}': 'Diamond Memorial Care Plans, Inc.',
    '{{REPORT_TITLE}}': payload.title,
    '{{DATE_RANGE}}': `${fmtShort(payload.start)} – ${fmtShort(payload.end)}`,
    '{{GENERATED_DATE}}': fmtShort(payload.generatedDate),
    '{{TOTAL_PAYMENTS}}': payload.sum.payments,
    '{{TOTAL_REVENUE}}': payload.sum.revenue,
    '{{PAID_HOLDERS}}': payload.sum.paid,
    '{{LAPSED_HOLDERS}}': payload.sum.lapsed,
    '{{NEW_HOLDERS}}': payload.newCount,
    '{{AVERAGE_PAYMENT}}': +payload.sum.avg.toFixed(2),
  }

  for (const ws of wb.worksheets) {
    // 1. Replace scalar placeholders
    ws.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        const txt = cellText(cell)
        if (!txt || !txt.includes('{{')) return
        if (txt.trim() in scalarMap) {
          cell.value = scalarMap[txt.trim()]
          return
        }
        let replaced = txt
        let changed = false
        for (const [tag, val] of Object.entries(scalarMap)) {
          if (replaced.includes(tag)) {
            replaced = replaced.split(tag).join(String(val))
            changed = true
          }
        }
        if (changed) cell.value = replaced
      })
    })

    // 2. Find repeating ledger row by placeholder tag
    let ledgerRowIdx = -1
    ws.eachRow({ includeEmpty: false }, (row, rIdx) => {
      if (ledgerRowIdx !== -1) return
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (ROW_TAG_REGEX.test(cellText(cell))) {
          ledgerRowIdx = rIdx
        }
      })
    })

    if (ledgerRowIdx !== -1) {
      expandTemplateRows(ws, ledgerRowIdx, payload.rows, (cell, tplText, item, idx) => {
        const t = tplText.trim()
        if (t === '{{ROW_NUM}}') cell.value = idx + 1
        else if (t === '{{HOLDER_NO}}') cell.value = item.holderNo
        else if (t === '{{HOLDER_NAME}}') cell.value = item.name
        else if (t === '{{PLAN}}') cell.value = item.plan
        else if (t === '{{AGENT}}') cell.value = item.agent
        else if (t === '{{PAYMENT_DATE}}') cell.value = item.date ? fmtShort(item.date) : '—'
        else if (t === '{{MONTH}}') cell.value = fmtMonth(item.month)
        else if (t === '{{AMOUNT}}') cell.value = item.amount
        else if (t === '{{STATUS}}') cell.value = item.status
        else if (t === '{{STREAK}}') cell.value = item.streak
        else if (t === '{{CONTESTABILITY}}') cell.value = item.contest
        else if (tplText.includes('{{')) {
          cell.value = tplText
            .replace(/\{\{ROW_NUM\}\}/g, String(idx + 1))
            .replace(/\{\{HOLDER_NO\}\}/g, item.holderNo)
            .replace(/\{\{HOLDER_NAME\}\}/g, item.name)
            .replace(/\{\{PLAN\}\}/g, item.plan)
            .replace(/\{\{AGENT\}\}/g, item.agent)
            .replace(/\{\{PAYMENT_DATE\}\}/g, item.date ? fmtShort(item.date) : '—')
            .replace(/\{\{MONTH\}\}/g, fmtMonth(item.month))
            .replace(/\{\{AMOUNT\}\}/g, String(item.amount))
            .replace(/\{\{STATUS\}\}/g, item.status)
            .replace(/\{\{STREAK\}\}/g, String(item.streak))
            .replace(/\{\{CONTESTABILITY\}\}/g, item.contest)
        }
      })
    } else {
      // Fallback: header auto-matching if uploaded sheet has standard headers without {{...}} tags
      const detected = detectHeaderColumns(ws)
      if (detected) {
        const dataStartIdx = detected.headerRowIdx + 1
        expandTemplateRows(ws, dataStartIdx, payload.rows, (cell, _tplText, item, idx, colIdx) => {
          const key = detected.colMap.get(colIdx)
          if (!key) return
          if (key === 'rowNum') cell.value = idx + 1
          else if (key === 'holderNo') cell.value = item.holderNo
          else if (key === 'name') cell.value = item.name
          else if (key === 'plan') cell.value = item.plan
          else if (key === 'agent') cell.value = item.agent
          else if (key === 'date') cell.value = item.date ? fmtShort(item.date) : '—'
          else if (key === 'month') cell.value = fmtMonth(item.month)
          else if (key === 'amount') cell.value = item.amount
          else if (key === 'status') cell.value = item.status
          else if (key === 'streak') cell.value = item.streak
          else if (key === 'contest') cell.value = item.contest
        })
      }
    }

    // 3. Optional repeating Plan Summary row
    let planRowIdx = -1
    ws.eachRow({ includeEmpty: false }, (row, rIdx) => {
      if (planRowIdx !== -1) return
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (PLAN_TAG_REGEX.test(cellText(cell))) planRowIdx = rIdx
      })
    })
    if (planRowIdx !== -1) {
      expandTemplateRows(ws, planRowIdx, payload.sum.byPlan, (cell, tplText, g) => {
        const t = tplText.trim()
        if (t === '{{PLAN_NAME}}') cell.value = g.name
        else if (t === '{{PLAN_PAYMENTS}}') cell.value = g.payments
        else if (t === '{{PLAN_HOLDERS}}') cell.value = g.holders
        else if (t === '{{PLAN_MISSED}}') cell.value = g.missed
        else if (t === '{{PLAN_REVENUE}}') cell.value = g.revenue
      })
    }

    // 4. Optional repeating Agent Summary row
    let agentRowIdx = -1
    ws.eachRow({ includeEmpty: false }, (row, rIdx) => {
      if (agentRowIdx !== -1) return
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (AGENT_TAG_REGEX.test(cellText(cell))) agentRowIdx = rIdx
      })
    })
    if (agentRowIdx !== -1) {
      expandTemplateRows(ws, agentRowIdx, payload.sum.byAgent, (cell, tplText, g) => {
        const t = tplText.trim()
        if (t === '{{AGENT_NAME}}') cell.value = g.name
        else if (t === '{{AGENT_PAYMENTS}}') cell.value = g.payments
        else if (t === '{{AGENT_HOLDERS}}') cell.value = g.holders
        else if (t === '{{AGENT_MISSED}}') cell.value = g.missed
        else if (t === '{{AGENT_REVENUE}}') cell.value = g.revenue
      })
    }
  }

  return wb
}

export async function exportReportWithTemplate(
  buffer: ArrayBuffer,
  filename: string,
  payload: TemplateReportPayload,
) {
  const wb = await populateReportWorkbook(buffer, payload)
  const out = await wb.xlsx.writeBuffer()
  triggerDownload(out, filename)
}

export type PreviewCell = {
  col: number
  text: string
  rowSpan: number
  colSpan: number
  bg?: string
  color?: string
  bold?: boolean
  align?: 'left' | 'center' | 'right'
}

export type PreviewRow = {
  rowNum: number
  cells: PreviewCell[]
}

export type TemplatePreviewSheet = {
  name: string
  colLetters: string[]
  rows: PreviewRow[]
}

function colToNum(letters: string): number {
  let n = 0
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64)
  }
  return n
}

function numToCol(n: number): string {
  let s = ''
  let num = n
  while (num > 0) {
    const m = (num - 1) % 26
    s = String.fromCharCode(65 + m) + s
    num = Math.floor((num - 1) / 26)
  }
  return s
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/.exec(ref.trim())
  if (!m) return null
  return { col: colToNum(m[2]), row: parseInt(m[4], 10) }
}

function argbToCss(argb?: string): string | undefined {
  if (!argb || argb.length < 6) return undefined
  const hex = argb.length === 8 ? argb.slice(2) : argb
  if (!/^[0-9A-Fa-f]{6}$/.test(hex)) return undefined
  return `#${hex}`
}

function formatNumByFmt(val: number, numFmt?: string): string {
  if (!Number.isFinite(val)) return ''
  if (numFmt && (numFmt.includes('0.00') || numFmt.includes('#,##0.'))) {
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  if (Number.isInteger(val)) return val.toLocaleString('en-US')
  return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export async function readExcelWorkbookPreview(
  buffer: ArrayBuffer,
): Promise<TemplatePreviewSheet[]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  return extractPreviewSheets(wb)
}

export function downloadRawExcelBuffer(buffer: ArrayBuffer, filename: string) {
  triggerDownload(buffer, filename)
}

export async function buildTemplatePreview(
  buffer: ArrayBuffer,
  payload: TemplateReportPayload,
): Promise<TemplatePreviewSheet[]> {
  const wb = await populateReportWorkbook(buffer, payload)
  return extractPreviewSheets(wb)
}

function extractPreviewSheets(wb: ExcelJS.Workbook): TemplatePreviewSheet[] {
  const sheetByName = new Map<string, ExcelJS.Worksheet>()
  wb.worksheets.forEach((w) => sheetByName.set(w.name, w))

  const evalCache = new Map<string, string | number>()
  const visiting = new Set<string>()

  const evalCell = (ws: ExcelJS.Worksheet, ref: string): string | number => {
    const key = `${ws.name}!${ref}`
    if (evalCache.has(key)) return evalCache.get(key)!
    if (visiting.has(key)) return 0
    visiting.add(key)

    const cell = ws.getCell(ref)
    const v = cell.value
    let out: string | number = ''

    if (v === null || v === undefined) {
      out = ''
    } else if (typeof v === 'number' || typeof v === 'string') {
      out = v
    } else if (typeof v === 'boolean') {
      out = v ? 'TRUE' : 'FALSE'
    } else if (v instanceof Date) {
      out = v.toISOString().slice(0, 10)
    } else if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
      out = v.richText.map((r) => r.text).join('')
    } else if (typeof v === 'object' && 'formula' in v && typeof v.formula === 'string') {
      out = evalFormula(ws, v.formula, v.result)
    }

    visiting.delete(key)
    evalCache.set(key, out)
    return out
  }

  const evalFormula = (ws: ExcelJS.Worksheet, rawFormula: string, fallback?: unknown): string | number => {
    const f = rawFormula.trim().replace(/^=/, '')
    // Cross-sheet range ref like 'FRANCELISO E.'!B16:C16
    const sheetRange = /^'([^']+)'!([A-Z]{1,3}\d+):([A-Z]{1,3}\d+)$/i.exec(f)
    if (sheetRange) {
      const targetWs = sheetByName.get(sheetRange[1])
      if (targetWs) return evalCell(targetWs, sheetRange[2])
    }
    // Cross-sheet single ref like 'FRANCELISO E.'!G36
    const sheetSingle = /^'([^']+)'!(\$?[A-Z]{1,3}\$?\d+)$/i.exec(f)
    if (sheetSingle) {
      const targetWs = sheetByName.get(sheetSingle[1])
      if (targetWs) return evalCell(targetWs, sheetSingle[2].replace(/\$/g, ''))
    }
    // Replace SUM(range) calls
    let expr = f.replace(/SUM\(([^)]+)\)/gi, (_m, inner: string) => {
      let sum = 0
      for (const part of inner.split(',')) {
        const p = part.trim()
        const rm = /^(\$?[A-Z]{1,3})(\$?)(\d+):(\$?[A-Z]{1,3})(\$?)(\d+)$/.exec(p)
        if (rm) {
          const c1 = colToNum(rm[1].replace('$', ''))
          const r1 = parseInt(rm[3], 10)
          const c2 = colToNum(rm[4].replace('$', ''))
          const r2 = parseInt(rm[6], 10)
          for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
            for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
              const val = evalCell(ws, `${numToCol(c)}${r}`)
              if (typeof val === 'number') sum += val
            }
          }
        } else {
          const val = evalCell(ws, p.replace(/\$/g, ''))
          if (typeof val === 'number') sum += val
        }
      }
      return String(sum)
    })
    // Replace remaining cross-sheet refs and local cell refs
    expr = expr.replace(/'([^']+)'!(\$?[A-Z]{1,3}\$?\d+)/g, (_m, sName: string, ref: string) => {
      const targetWs = sheetByName.get(sName)
      if (!targetWs) return '0'
      const val = evalCell(targetWs, ref.replace(/\$/g, ''))
      return typeof val === 'number' ? String(val) : '0'
    })
    expr = expr.replace(/\b(\$?[A-Z]{1,3}\$?\d+)\b/g, (_m, ref: string) => {
      const val = evalCell(ws, ref.replace(/\$/g, ''))
      return typeof val === 'number' ? String(val) : '0'
    })
    if (/^[0-9+\-*/().\s]+$/.test(expr)) {
      try {
        const res = Function(`"use strict"; return (${expr});`)()
        if (typeof res === 'number' && Number.isFinite(res)) return res
      } catch {
        // fallback below
      }
    }
    if (typeof fallback === 'number' || typeof fallback === 'string') return fallback
    return ''
  }

  return wb.worksheets.map((ws) => {
    const maxRow = Math.min(Math.max(ws.rowCount, 1), 150)
    const maxCol = Math.min(Math.max(ws.columnCount, 1), 28)

    const masterSpan = new Map<string, { rowSpan: number; colSpan: number }>()
    const covered = new Set<string>()
    for (const m of ws.model.merges ?? []) {
      const [sRef, eRef] = m.split(':')
      const s = parseCellRef(sRef)
      const e = parseCellRef(eRef)
      if (!s || !e) continue
      const r1 = Math.min(s.row, e.row)
      const r2 = Math.min(Math.max(s.row, e.row), maxRow)
      const c1 = Math.min(s.col, e.col)
      const c2 = Math.min(Math.max(s.col, e.col), maxCol)
      masterSpan.set(`${r1}:${c1}`, { rowSpan: r2 - r1 + 1, colSpan: c2 - c1 + 1 })
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          if (r !== r1 || c !== c1) covered.add(`${r}:${c}`)
        }
      }
    }

    const colLetters = Array.from({ length: maxCol }, (_, i) => numToCol(i + 1))
    const rows: PreviewRow[] = []

    for (let r = 1; r <= maxRow; r++) {
      const cells: PreviewCell[] = []
      for (let c = 1; c <= maxCol; c++) {
        const coord = `${r}:${c}`
        if (covered.has(coord)) continue
        const span = masterSpan.get(coord) ?? { rowSpan: 1, colSpan: 1 }
        const ref = `${numToCol(c)}${r}`
        const cell = ws.getCell(ref)
        const raw = evalCell(ws, ref)
        const text = typeof raw === 'number' ? formatNumByFmt(raw, cell.numFmt) : String(raw)

        const fill = cell.fill as ExcelJS.FillPattern | undefined
        const bg =
          fill && fill.type === 'pattern' && fill.pattern !== 'none'
            ? argbToCss(fill.fgColor?.argb)
            : undefined
        const color = argbToCss(cell.font?.color?.argb)
        const bold = Boolean(cell.font?.bold)
        const hAlign = cell.alignment?.horizontal
        const align: 'left' | 'center' | 'right' =
          hAlign === 'center'
            ? 'center'
            : hAlign === 'right' || typeof raw === 'number'
              ? 'right'
              : 'left'

        cells.push({
          col: c,
          text,
          rowSpan: span.rowSpan,
          colSpan: span.colSpan,
          bg,
          color,
          bold,
          align,
        })
      }
      rows.push({ rowNum: r, cells })
    }

    return { name: ws.name, colLetters, rows }
  })
}
