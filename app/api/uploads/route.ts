import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { hashFile, parseExcelBuffer } from '@/lib/excel'
import { resolveAht } from '@/lib/aht'

export const runtime = 'nodejs'
export const maxDuration = 60

/** Maximum number of row-level error messages returned to the caller. */
const MAX_ROW_ERRORS = 50

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file')

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const filename = (file as File).name

    if (!filename.endsWith('.xlsx') && !filename.endsWith('.xls')) {
      return NextResponse.json(
        { error: 'Only .xlsx or .xls files are supported' },
        { status: 400 }
      )
    }

    // ── File-level deduplication ─────────────────────────────────────────
    const hash = hashFile(buffer)
    const existing = await prisma.upload.findUnique({ where: { hash } })
    if (existing) {
      return NextResponse.json(
        {
          error: 'Duplicate file',
          message: `This file was already imported on ${existing.uploaded_at.toISOString()} as "${existing.filename}"`,
          upload: existing,
        },
        { status: 409 }
      )
    }

    // ── Parse Excel ──────────────────────────────────────────────────────
    const { rows, rowErrors, totalRows } = parseExcelBuffer(buffer)

    // Seed the error accumulator with parse-phase failures (capped at MAX)
    const allRowErrors: string[] = rowErrors
      .slice(0, MAX_ROW_ERRORS)
      .map((e) => e.message)

    // Create the upload record; rows_failed starts with parse-phase failures
    const upload = await prisma.upload.create({
      data: {
        filename,
        hash,
        rows_total: totalRows,
        rows_inserted: 0,
        rows_skipped_duplicates: 0,
        rows_failed: rowErrors.length,
      },
    })

    let inserted = 0
    let skipped = 0
    let failed = rowErrors.length

    // ── Insert rows ──────────────────────────────────────────────────────
    for (const row of rows) {
      try {
        await prisma.caseEvent.create({
          data: {
            case_ref: row.case_ref,
            workstream: row.workstream,
            task: row.task,
            category: row.category,
            status: row.status,
            team_manager: row.team_manager,
            colleague: row.colleague,
            submitter_name: row.submitter_name,
            submitter_email: row.submitter_email,
            completed_at: row.completed_at,
            // completed_date is a Prisma Date scalar – pass as UTC midnight
            completed_date: new Date(row.completed_date + 'T00:00:00.000Z'),
            completed_hour: row.completed_hour,
            source_upload_id: upload.id,
            dedupe_key: row.dedupe_key,
            raw_row_json: row.raw as object,
          },
        })
        inserted++
      } catch (e: unknown) {
        // P2002 = unique constraint violation → row-level duplicate
        if (
          e instanceof Error &&
          'code' in e &&
          (e as { code: string }).code === 'P2002'
        ) {
          skipped++
        } else {
          failed++
          if (allRowErrors.length < MAX_ROW_ERRORS) {
            allRowErrors.push(
              `DB insert error: ${e instanceof Error ? e.message : String(e)}`
            )
          }
        }
      }
    }

    // Pre-warm AHT cache for subsequent metric queries
    await resolveAht(null, null)

    // Finalise the upload record with true counts
    const updatedUpload = await prisma.upload.update({
      where: { id: upload.id },
      data: {
        rows_inserted: inserted,
        rows_skipped_duplicates: skipped,
        rows_failed: failed,
      },
    })

    return NextResponse.json({
      success: true,
      upload: updatedUpload,
      summary: {
        rows_total: totalRows,
        rows_inserted: inserted,
        rows_skipped_duplicates: skipped,
        rows_failed: failed,
      },
      // Up to MAX_ROW_ERRORS messages (parse failures + DB failures combined)
      row_errors: allRowErrors,
    })
  } catch (e) {
    console.error('Upload error:', e)
    return NextResponse.json(
      { error: 'Internal server error', message: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    )
  }
}

export async function GET() {
  const uploads = await prisma.upload.findMany({
    orderBy: { uploaded_at: 'desc' },
    take: 100,
  })
  return NextResponse.json(uploads)
}
