import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ahtJoins, ahtCoalesce } from '@/lib/aht-sql'

// ─────────────────────────────────────────────────────────────────────────────
// Raw query row types
// ─────────────────────────────────────────────────────────────────────────────

type DayRow = {
  completed_date:   string
  cases:            number
  weighted_minutes: number
}

type CatRow = {
  category:         string | null
  cases:            number
  weighted_minutes: number
}

type EventRow = {
  id:           string
  case_ref:     string | null
  workstream:   string | null
  task:         string | null
  category:     string | null
  status:       string | null
  completed_at: Date
}

type MetaRow = {
  submitter_name:  string | null
  submitter_email: string | null
  team_manager:    string | null
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper: zero-fill a date range
// ─────────────────────────────────────────────────────────────────────────────

function fillDailyTrend(
  rows: DayRow[],
  fromStr: string | null,
  toStr: string | null,
): Array<{ date: string; cases: number; weighted_minutes: number }> {
  if (rows.length === 0 && !fromStr) return []

  const sorted   = [...rows].sort((a, b) => a.completed_date.localeCompare(b.completed_date))
  const startStr = fromStr ?? sorted[0]?.completed_date
  const endStr   = toStr   ?? sorted[sorted.length - 1]?.completed_date
  if (!startStr || !endStr) return []

  const byDate = new Map(rows.map((r) => [r.completed_date, r]))
  const trend: Array<{ date: string; cases: number; weighted_minutes: number }> = []

  const cur = new Date(startStr + 'T00:00:00.000Z')
  const end = new Date(endStr   + 'T00:00:00.000Z')

  while (cur <= end) {
    const date = cur.toISOString().slice(0, 10)
    const row  = byDate.get(date)
    trend.push({
      date,
      cases:            row ? Number(row.cases)            : 0,
      weighted_minutes: row ? Number(row.weighted_minutes) : 0,
    })
    cur.setUTCDate(cur.getUTCDate() + 1)
  }

  return trend
}

// ─────────────────────────────────────────────────────────────────────────────
// Route
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id }    = await params
  const sp        = new URL(req.url).searchParams
  const fromParam = sp.get('from')
  const toParam   = sp.get('to')

  const colleague = decodeURIComponent(id)

  // Date range conditions (shared across all three sub-queries)
  const dateConditions: Prisma.Sql[] = []
  if (fromParam) dateConditions.push(Prisma.sql`ce.completed_date >= ${fromParam}::date`)
  if (toParam)   dateConditions.push(Prisma.sql`ce.completed_date <= ${toParam}::date`)

  const dateWhere = dateConditions.length > 0
    ? Prisma.sql`AND ${Prisma.join(dateConditions, ' AND ')}`
    : Prisma.sql``

  // Run three queries in parallel
  const [dayRows, catRows, eventRows, metaRows] = await Promise.all([

    // 1. Daily trend: one row per day with aggregated AHT
    prisma.$queryRaw<DayRow[]>`
      SELECT
        ce.completed_date::text        AS completed_date,
        COUNT(*)::int                  AS cases,
        SUM(${ahtCoalesce})::int       AS weighted_minutes
      FROM case_events ce
      ${ahtJoins}
      WHERE ce.colleague = ${colleague}
        ${dateWhere}
      GROUP BY ce.completed_date
      ORDER BY ce.completed_date ASC
    `,

    // 2. Category breakdown
    prisma.$queryRaw<CatRow[]>`
      SELECT
        ce.category,
        COUNT(*)::int                  AS cases,
        SUM(${ahtCoalesce})::int       AS weighted_minutes
      FROM case_events ce
      ${ahtJoins}
      WHERE ce.colleague = ${colleague}
        ${dateWhere}
      GROUP BY ce.category
      ORDER BY cases DESC
    `,

    // 3. Recent 50 events (no AHT needed – just display data)
    prisma.caseEvent.findMany({
      where: {
        colleague,
        ...(fromParam || toParam
          ? {
              completed_date: {
                ...(fromParam ? { gte: new Date(fromParam + 'T00:00:00.000Z') } : {}),
                ...(toParam   ? { lte: new Date(toParam   + 'T00:00:00.000Z') } : {}),
              },
            }
          : {}),
      },
      orderBy: { completed_at: 'desc' },
      take: 50,
      select: {
        id: true,
        case_ref: true,
        workstream: true,
        task: true,
        category: true,
        status: true,
        completed_at: true,
      },
    }),

    // 4. Colleague metadata (first record)
    prisma.$queryRaw<MetaRow[]>`
      SELECT
        MAX(submitter_name)  AS submitter_name,
        MAX(submitter_email) AS submitter_email,
        MAX(team_manager)    AS team_manager
      FROM case_events
      WHERE colleague = ${colleague}
      LIMIT 1
    `,
  ])

  if (dayRows.length === 0 && eventRows.length === 0) {
    return NextResponse.json({ error: 'Person not found' }, { status: 404 })
  }

  // Compute totals from daily rows (avoids a fourth aggregate query)
  const total_cases            = dayRows.reduce((s, r) => s + Number(r.cases),            0)
  const total_weighted_minutes = dayRows.reduce((s, r) => s + Number(r.weighted_minutes), 0)

  const daily_trend    = fillDailyTrend(dayRows, fromParam, toParam)
  const category_breakdown = catRows.map((r) => ({
    category:         r.category ?? '(none)',
    count:            Number(r.cases),
    minutes:          Number(r.weighted_minutes),
  }))

  const meta = metaRows[0] ?? { submitter_name: null, submitter_email: null, team_manager: null }

  return NextResponse.json({
    colleague,
    submitter_name:  meta.submitter_name,
    submitter_email: meta.submitter_email,
    team_manager:    meta.team_manager,
    total_cases,
    total_weighted_minutes,
    daily_trend,
    category_breakdown,
    recent_events: eventRows,
  })
}
