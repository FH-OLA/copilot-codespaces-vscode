import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { hashFile, parseExcelBuffer, computeDedupeKey } from '@/lib/excel'
import { resolveAht } from '@/lib/aht'

export const runtime = 'nodejs'
export const maxDuration = 60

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

    // File-level deduplication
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

    // Parse Excel
    const { rows, errors: parseErrors } = parseExcelBuffer(buffer)

    // Create upload record
    const upload = await prisma.upload.create({
      data: {
        filename,
        hash,
        rows_total: rows.length,
        rows_inserted: 0,
        rows_skipped_duplicates: 0,
        rows_failed: parseErrors.length,
      },
    })

    let inserted = 0
    let skipped = 0
    let failed = parseErrors.length

    // Process rows
    for (const row of rows) {
      if (!row.completed_at) {
        failed++
        continue
      }

      const dedupeKey = computeDedupeKey(
        row.submitter_email,
        row.completed_at,
        row.case_ref,
        row.colleague
      )

      const completedDate = new Date(
        Date.UTC(
          row.completed_at.getUTCFullYear(),
          row.completed_at.getUTCMonth(),
          row.completed_at.getUTCDate()
        )
      )
      const completedHour = row.completed_at.getUTCHours()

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
            completed_date: completedDate,
            completed_hour: completedHour,
            source_upload_id: upload.id,
            dedupe_key: dedupeKey,
            raw_row_json: row.raw as object,
          },
        })
        inserted++
      } catch (e: unknown) {
        // Unique constraint violation = duplicate row
        if (
          e instanceof Error &&
          'code' in e &&
          (e as { code: string }).code === 'P2002'
        ) {
          skipped++
        } else {
          failed++
        }
      }
    }

    // Pre-warm AHT to ensure it's cached for subsequent metric queries
    await resolveAht(null, null)

    // Update upload record with final counts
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
      parse_errors: parseErrors,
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
