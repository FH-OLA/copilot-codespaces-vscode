import * as XLSX from 'xlsx'
import crypto from 'crypto'

// ─────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────

/** A single data row that has passed all validation. Ready to insert. */
export type ParsedRow = {
  case_ref: string | null
  workstream: string | null
  task: string | null
  category: string | null
  status: string | null
  team_manager: string | null
  colleague: string | null
  submitter_name: string | null
  submitter_email: string | null
  // Temporal – always populated (validated)
  completed_at: Date
  completed_date: string // YYYY-MM-DD (UTC)
  completed_hour: number // 0–23 (UTC)
  // Deduplication
  dedupe_key: string
  // Original raw cells for audit
  raw: Record<string, unknown>
}

/** A row that failed validation or processing. */
export type RowError = {
  /** 1-based row number in the sheet (2 = first data row after header). */
  rowNum: number
  message: string
}

export type ExcelParseResult = {
  rows: ParsedRow[]
  rowErrors: RowError[]
  /** Total data rows found in the sheet (valid + failed). */
  totalRows: number
}

// ─────────────────────────────────────────────────────────────
// File-level hash (SHA-256) for duplicate-file detection
// ─────────────────────────────────────────────────────────────

export function hashFile(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

// ─────────────────────────────────────────────────────────────
// Row-level dedupe key (SHA-1)
// ─────────────────────────────────────────────────────────────

export function computeDedupeKey(
  submitter_email: string | null,
  completed_at: Date,
  case_ref: string | null,
  colleague: string | null
): string {
  const input =
    (submitter_email ?? '').toLowerCase() +
    '|' +
    completed_at.toISOString() +
    '|' +
    (case_ref ?? '') +
    '|' +
    (colleague ?? '').toLowerCase()
  return crypto.createHash('sha1').update(input).digest('hex')
}

// ─────────────────────────────────────────────────────────────
// Header normalisation
// trim → lowercase → collapse internal whitespace runs to single space
// ─────────────────────────────────────────────────────────────

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ')
}

// ─────────────────────────────────────────────────────────────
// Alias map  (canonical field → accepted header strings)
// ─────────────────────────────────────────────────────────────

type FieldName =
  | 'completed_at'
  | 'submitter_email'
  | 'submitter_name'
  | 'case_ref'
  | 'colleague'
  | 'workstream'
  | 'task'
  | 'category'
  | 'status'
  | 'team_manager'

const FIELD_ALIASES: Record<FieldName, string[]> = {
  completed_at: [
    'completed at',
    'completion time',
    'submitted at',
    'timestamp',
    'completion',
    'time submitted',
    'completion date',
    'date completed',
    'completed date',
    'start time',
  ],
  submitter_email: [
    'submitter email',
    'email',
    'email address',
    'responder email',
    'respondent email',
  ],
  submitter_name: [
    'submitter name',
    'name',
    'responder',
    'respondent name',
    'full name',
  ],
  case_ref: [
    'case ref',
    'case reference',
    'case id',
    'ref',
  ],
  colleague: [
    'colleague',
    'team member',
    'assignee',
    'case handler',
  ],
  workstream: [
    'workstream',
    'stream',
    'queue',
  ],
  task: [
    'task',
    'activity',
    'work item',
  ],
  category: [
    'category',
    'type',
    'case type',
  ],
  status: [
    'status',
    'outcome',
    'result',
  ],
  team_manager: [
    'team manager',
    'manager',
    'line manager',
  ],
}

/**
 * Flat lookup: normalised header string → canonical FieldName.
 * Built once at module load.
 */
const ALIAS_LOOKUP = new Map<string, FieldName>()
for (const [field, aliases] of Object.entries(FIELD_ALIASES) as [FieldName, string[]][]) {
  for (const alias of aliases) {
    ALIAS_LOOKUP.set(alias, field)
  }
}

// ─────────────────────────────────────────────────────────────
// String coercion
// ─────────────────────────────────────────────────────────────

function coerceString(val: unknown): string | null {
  if (val === null || val === undefined) return null
  const s = String(val).trim()
  return s === '' ? null : s
}

// ─────────────────────────────────────────────────────────────
// Date parsing
//
// Priority:
//  1. JS Date  (xlsx with cellDates:true)
//  2. Excel serial number
//  3. UK format  dd/mm/yyyy [HH:MM[:SS]]
//  4. ISO / any format JS Date can handle
// All results are UTC Date objects.
// ─────────────────────────────────────────────────────────────

/**
 * UK date regex: dd/mm/yyyy with optional time HH:MM or HH:MM:SS
 * Accepts both space and T as the date-time separator.
 */
const UK_DATE_RE =
  /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/

/**
 * Convert an Excel serial date number to a UTC Date.
 * Excel's epoch is 1 Jan 1900 = serial 1, but it incorrectly treats
 * 1900 as a leap year (serial 60 = fictitious 29 Feb 1900), so serials
 * > 59 are shifted by -1 day relative to the real calendar.
 */
function excelSerialToUTC(serial: number): Date | null {
  if (!isFinite(serial) || serial < 1) return null
  // Correct for the Excel 1900 leap-year bug
  const adjusted = serial > 59 ? serial - 1 : serial
  // Days since 1 Jan 1900 (serial 1 = day 0 offset from Jan 1)
  const ms = (adjusted - 1) * 86_400_000
  const jan1_1900_utc = Date.UTC(1900, 0, 1)
  const d = new Date(jan1_1900_utc + ms)
  return isNaN(d.getTime()) ? null : d
}

function parseDate(val: unknown): Date | null {
  if (val === null || val === undefined) return null

  // 1. Already a JS Date (xlsx cellDates:true)
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val
  }

  // 2. Excel serial number
  if (typeof val === 'number') {
    return excelSerialToUTC(val)
  }

  if (typeof val === 'string') {
    const s = val.trim()
    if (s === '') return null

    // 3. UK format dd/mm/yyyy [HH:MM[:SS]]
    const uk = UK_DATE_RE.exec(s)
    if (uk) {
      const [, dd, mm, yyyy, HH = '0', MM = '0', SS = '0'] = uk
      const d = new Date(
        Date.UTC(
          parseInt(yyyy, 10),
          parseInt(mm, 10) - 1,
          parseInt(dd, 10),
          parseInt(HH, 10),
          parseInt(MM, 10),
          parseInt(SS, 10)
        )
      )
      return isNaN(d.getTime()) ? null : d
    }

    // 4. ISO 8601 / RFC 2822 / any format JS can parse
    const d = new Date(s)
    return isNaN(d.getTime()) ? null : d
  }

  return null
}

// ─────────────────────────────────────────────────────────────
// Main export
// ─────────────────────────────────────────────────────────────

export function parseExcelBuffer(buffer: Buffer): ExcelParseResult {
  // Parse with raw:true so numeric serial dates arrive as numbers
  // and we can apply our own date logic. cellDates:false keeps dates
  // as raw numbers rather than auto-converting them to JS Dates.
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false, raw: true })

  const sheetName = workbook.SheetNames[0]
  if (!sheetName) {
    return {
      rows: [],
      rowErrors: [{ rowNum: 0, message: 'No worksheets found in workbook' }],
      totalRows: 0,
    }
  }

  const sheet = workbook.Sheets[sheetName]
  const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
    defval: null,
    raw: true,
  })

  if (rawRows.length === 0) {
    return { rows: [], rowErrors: [], totalRows: 0 }
  }

  // ── Build header → FieldName map from the first row's keys ──────────────
  // If a header matches multiple aliases for the same field, the first wins.
  // If two different headers map to the same field, the first column wins.
  const headerToField = new Map<string, FieldName>()
  const fieldSeen = new Set<FieldName>()

  for (const rawHeader of Object.keys(rawRows[0])) {
    const norm = normalizeHeader(rawHeader)
    const field = ALIAS_LOOKUP.get(norm)
    if (field && !fieldSeen.has(field)) {
      headerToField.set(rawHeader, field)
      fieldSeen.add(field)
    }
  }

  const rows: ParsedRow[] = []
  const rowErrors: RowError[] = []
  const totalRows = rawRows.length

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i]
    const rowNum = i + 2 // row 1 = header, so first data row = 2

    try {
      // Map raw cell values to canonical fields
      const mapped: Partial<Record<FieldName, unknown>> = {}
      for (const [header, field] of headerToField) {
        const cellVal = raw[header]
        if (cellVal !== null && cellVal !== undefined) {
          mapped[field] = cellVal
        }
      }

      // ── Validation: completed_at must be present and parseable ───────────
      const completed_at = parseDate(mapped.completed_at)
      if (!completed_at) {
        rowErrors.push({
          rowNum,
          message: `Row ${rowNum}: completed_at is missing or cannot be parsed (raw value: ${JSON.stringify(mapped.completed_at ?? null)})`,
        })
        continue
      }

      // ── Validation: at least one identifier must be present ──────────────
      const submitter_email = coerceString(mapped.submitter_email)
      const submitter_name = coerceString(mapped.submitter_name)
      const colleague = coerceString(mapped.colleague)

      if (!submitter_email && !submitter_name && !colleague) {
        rowErrors.push({
          rowNum,
          message: `Row ${rowNum}: at least one identifier required (submitter_email, submitter_name, or colleague)`,
        })
        continue
      }

      // ── Derived temporal fields ──────────────────────────────────────────
      const completed_date = completed_at.toISOString().slice(0, 10) // YYYY-MM-DD
      const completed_hour = completed_at.getUTCHours()               // 0–23

      // ── Optional string fields ───────────────────────────────────────────
      const case_ref = coerceString(mapped.case_ref)
      const workstream = coerceString(mapped.workstream)
      const task = coerceString(mapped.task)
      const category = coerceString(mapped.category)
      const status = coerceString(mapped.status)
      const team_manager = coerceString(mapped.team_manager)

      // ── Dedupe key ───────────────────────────────────────────────────────
      const dedupe_key = computeDedupeKey(submitter_email, completed_at, case_ref, colleague)

      rows.push({
        case_ref,
        workstream,
        task,
        category,
        status,
        team_manager,
        colleague,
        submitter_name,
        submitter_email,
        completed_at,
        completed_date,
        completed_hour,
        dedupe_key,
        raw: raw as Record<string, unknown>,
      })
    } catch (e) {
      rowErrors.push({
        rowNum,
        message: `Row ${rowNum}: unexpected error – ${e instanceof Error ? e.message : String(e)}`,
      })
    }
  }

  return { rows, rowErrors, totalRows }
}
