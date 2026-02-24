import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ahtJoins, ahtCoalesce, ahtIsUnmapped } from '@/lib/aht-sql'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type RawRow = {
  colleague: string | null
  submitter_name: string | null
  category: string | null
  workstream: string | null
  status: string | null
  completed_date: string   // YYYY-MM-DD  (DATE column cast to text)
  completed_hour: number
  aht_minutes: number
  is_unmapped: boolean
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Iterate every calendar day in [start, end] inclusive (UTC midnight). */
function* eachDay(startIso: string, endIso: string): Generator<string> {
  const cur = new Date(startIso + 'T00:00:00.000Z')
  const end = new Date(endIso   + 'T00:00:00.000Z')
  while (cur <= end) {
    yield cur.toISOString().slice(0, 10)
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Route
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams

  const fromParam = sp.get('from')
  const toParam   = sp.get('to')
  const wsParam   = sp.get('workstream')
  const catParam  = sp.get('category')
  const stParam   = sp.get('status')
  const colParam  = sp.get('colleague')

  // ── WHERE conditions ───────────────────────────────────────────────────────
  // completed_date is a PostgreSQL DATE column (always UTC).
  // Passing string params as ::date lets the planner use the date index.
  const conditions: Prisma.Sql[] = []

  if (fromParam) conditions.push(Prisma.sql`ce.completed_date >= ${fromParam}::date`)
  if (toParam)   conditions.push(Prisma.sql`ce.completed_date <= ${toParam}::date`)
  if (wsParam)   conditions.push(Prisma.sql`ce.workstream = ${wsParam}`)
  if (catParam)  conditions.push(Prisma.sql`ce.category   = ${catParam}`)
  if (stParam)   conditions.push(Prisma.sql`ce.status     = ${stParam}`)
  if (colParam)  conditions.push(Prisma.sql`ce.colleague  = ${colParam}`)

  const whereClause = conditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
    : Prisma.sql``

  // ── Single SQL query – AHT resolved via LATERAL JOINs ────────────────────
  const rows = await prisma.$queryRaw<RawRow[]>`
    SELECT
      ce.colleague,
      ce.submitter_name,
      ce.category,
      ce.workstream,
      ce.status,
      ce.completed_date::text  AS completed_date,
      ce.completed_hour        AS completed_hour,
      ${ahtCoalesce}           AS aht_minutes,
      ${ahtIsUnmapped}         AS is_unmapped
    FROM case_events ce
    ${ahtJoins}
    ${whereClause}
    ORDER BY ce.completed_date ASC
  `

  // ── JS aggregations ────────────────────────────────────────────────────────

  const colleagueCases:   Record<string, number> = {}
  const colleagueMinutes: Record<string, number> = {}
  const hourCases:        Record<number, number> = {}
  const workstreamCases:  Record<string, number> = {}
  const workstreamMin:    Record<string, number> = {}
  const categoryCases:    Record<string, number> = {}
  const categoryMin:      Record<string, number> = {}
  const statusCases:      Record<string, number> = {}
  const dateCases:        Record<string, number> = {}
  const dateMinutes:      Record<string, number> = {}

  let totalWeightedMinutes = 0
  let unmapped_aht_count   = 0
  const uniqueColleagues   = new Set<string>()

  for (const row of rows) {
    // pg driver returns pg INTEGER as number; guard against BigInt just in case
    const aht = Number(row.aht_minutes)
    const hr  = Number(row.completed_hour)

    totalWeightedMinutes += aht
    if (row.is_unmapped) unmapped_aht_count++

    if (row.colleague) {
      uniqueColleagues.add(row.colleague)
      colleagueCases[row.colleague]   = (colleagueCases[row.colleague]   ?? 0) + 1
      colleagueMinutes[row.colleague] = (colleagueMinutes[row.colleague] ?? 0) + aht
    }

    hourCases[hr] = (hourCases[hr] ?? 0) + 1

    const ws = row.workstream ?? '(none)'
    workstreamCases[ws] = (workstreamCases[ws] ?? 0) + 1
    workstreamMin[ws]   = (workstreamMin[ws]   ?? 0) + aht

    const cat = row.category ?? '(none)'
    categoryCases[cat] = (categoryCases[cat] ?? 0) + 1
    categoryMin[cat]   = (categoryMin[cat]   ?? 0) + aht

    const st = row.status ?? '(none)'
    statusCases[st] = (statusCases[st] ?? 0) + 1

    dateCases[row.completed_date]   = (dateCases[row.completed_date]   ?? 0) + 1
    dateMinutes[row.completed_date] = (dateMinutes[row.completed_date] ?? 0) + aht
  }

  // ── Shape sorted output ────────────────────────────────────────────────────

  const cases_by_colleague = Object.entries(colleagueCases)
    .map(([name, cases]) => ({ id: encodeURIComponent(name), name, cases }))
    .sort((a, b) => b.cases - a.cases)

  const weighted_minutes_by_colleague = Object.entries(colleagueMinutes)
    .map(([name, weighted_minutes]) => ({ id: encodeURIComponent(name), name, weighted_minutes }))
    .sort((a, b) => b.weighted_minutes - a.weighted_minutes)

  // All 24 hours always present, zero-filled
  const cases_by_hour = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    cases: hourCases[hour] ?? 0,
  }))

  const by_workstream = Object.entries(workstreamCases)
    .map(([workstream, cases]) => ({
      workstream,
      cases,
      weighted_minutes: workstreamMin[workstream] ?? 0,
    }))
    .sort((a, b) => b.cases - a.cases)

  const by_category = Object.entries(categoryCases)
    .map(([category, cases]) => ({
      category,
      cases,
      weighted_minutes: categoryMin[category] ?? 0,
    }))
    .sort((a, b) => b.cases - a.cases)

  const by_status = Object.entries(statusCases)
    .map(([status, cases]) => ({ status, cases }))
    .sort((a, b) => b.cases - a.cases)

  // ── Daily trend: zero-fill the full [from, to] window ────────────────────
  const daily_trend: Array<{ date: string; cases: number; weighted_minutes: number }> = []

  const sortedDates = Object.keys(dateCases).sort()
  const startStr = fromParam ?? sortedDates[0]
  const endStr   = toParam   ?? sortedDates[sortedDates.length - 1]

  if (startStr && endStr) {
    for (const date of eachDay(startStr, endStr)) {
      daily_trend.push({
        date,
        cases:            dateCases[date]   ?? 0,
        weighted_minutes: dateMinutes[date] ?? 0,
      })
    }
  }

  // ── Response ───────────────────────────────────────────────────────────────
  return NextResponse.json({
    totals: {
      total_cases:            rows.length,
      unique_colleagues:      uniqueColleagues.size,
      total_weighted_minutes: totalWeightedMinutes,
      total_weighted_hours:   Math.round(totalWeightedMinutes / 60),
    },
    cases_by_colleague,
    weighted_minutes_by_colleague,
    cases_by_hour,
    by_workstream,
    by_category,
    by_status,
    unmapped_aht_count,
    daily_trend,
  })
}
