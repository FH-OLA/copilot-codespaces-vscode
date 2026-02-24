import * as XLSX from 'xlsx'
import crypto from 'crypto'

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
  completed_at: Date | null
  raw: Record<string, unknown>
}

/**
 * Compute SHA-256 hash of file buffer for file-level deduplication.
 */
export function hashFile(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

/**
 * Compute SHA-1 dedupe key for row-level deduplication.
 */
export function computeDedupeKey(
  submitter_email: string | null,
  completed_at: Date | null,
  case_ref: string | null,
  colleague: string | null
): string {
  const parts = [
    (submitter_email ?? '').toLowerCase(),
    completed_at ? completed_at.toISOString() : '',
    case_ref ?? '',
    (colleague ?? '').toLowerCase(),
  ].join('|')
  return crypto.createHash('sha1').update(parts).digest('hex')
}

/**
 * Normalise a cell value to a string or null.
 */
function str(val: unknown): string | null {
  if (val === null || val === undefined) return null
  const s = String(val).trim()
  return s.length > 0 ? s : null
}

/**
 * Parse an Excel serial date number or a date string into a JS Date.
 * Microsoft Forms exports dates as strings in various formats.
 */
function parseDate(val: unknown): Date | null {
  if (val === null || val === undefined) return null

  // XLSX may have already parsed it to a JS Date
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val

  // Numeric serial date (Excel epoch)
  if (typeof val === 'number') {
    const d = XLSX.SSF.parse_date_code(val)
    if (d) {
      return new Date(Date.UTC(d.y, d.m - 1, d.d, d.H, d.M, d.S))
    }
    return null
  }

  // String date
  if (typeof val === 'string') {
    const cleaned = val.trim()
    if (!cleaned) return null
    const d = new Date(cleaned)
    return isNaN(d.getTime()) ? null : d
  }

  return null
}

/**
 * Flexible column header matching – normalises headers by lowercasing
 * and stripping non-alphanumeric characters so minor label differences
 * in the Excel file don't break parsing.
 */
function normalise(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const COLUMN_MAP: Record<string, keyof ParsedRow | 'completed_at'> = {
  caseref: 'case_ref',
  casereference: 'case_ref',
  workstream: 'workstream',
  task: 'task',
  category: 'category',
  status: 'status',
  teammanager: 'team_manager',
  colleague: 'colleague',
  submittername: 'submitter_name',
  name: 'submitter_name',
  submitteremail: 'submitter_email',
  email: 'submitter_email',
  completedat: 'completed_at',
  completiondate: 'completed_at',
  completiontime: 'completed_at',
  datecompleted: 'completed_at',
  completeddate: 'completed_at',
  submittedat: 'completed_at',
  starttime: 'completed_at',
}

export function parseExcelBuffer(buffer: Buffer): { rows: ParsedRow[]; errors: string[] } {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) return { rows: [], errors: ['No sheets found in workbook'] }

  const sheet = workbook.Sheets[sheetName]
  const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
    defval: null,
    raw: false,
  })

  const errors: string[] = []
  const rows: ParsedRow[] = []

  if (rawRows.length === 0) return { rows, errors }

  // Build header → field mapping from the first row keys
  const sampleKeys = Object.keys(rawRows[0])
  const headerMap: Record<string, string> = {}
  for (const key of sampleKeys) {
    const norm = normalise(key)
    if (COLUMN_MAP[norm]) {
      headerMap[key] = COLUMN_MAP[norm]
    }
  }

  rawRows.forEach((raw, idx) => {
    try {
      const mapped: Partial<ParsedRow & { completed_at: Date | null }> = {}

      for (const [key, field] of Object.entries(headerMap)) {
        if (field === 'completed_at') {
          mapped.completed_at = parseDate(raw[key])
        } else {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(mapped as any)[field] = str(raw[key])
        }
      }

      rows.push({
        case_ref: mapped.case_ref ?? null,
        workstream: mapped.workstream ?? null,
        task: mapped.task ?? null,
        category: mapped.category ?? null,
        status: mapped.status ?? null,
        team_manager: mapped.team_manager ?? null,
        colleague: mapped.colleague ?? null,
        submitter_name: mapped.submitter_name ?? null,
        submitter_email: mapped.submitter_email ?? null,
        completed_at: mapped.completed_at ?? null,
        raw: raw as Record<string, unknown>,
      })
    } catch (e) {
      errors.push(`Row ${idx + 2}: ${e instanceof Error ? e.message : String(e)}`)
    }
  })

  return { rows, errors }
}
