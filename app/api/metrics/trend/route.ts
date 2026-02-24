import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ahtJoins, ahtCoalesce } from '@/lib/aht-sql'

type TrendRow = {
  completed_date: string  // YYYY-MM-DD
  cases:          number
  weighted_minutes: number
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const days = Math.min(parseInt(searchParams.get('days') ?? '30', 10), 365)

  // Compute inclusive UTC date boundaries
  const endDate   = new Date()
  endDate.setUTCHours(0, 0, 0, 0)
  const startDate = new Date(endDate)
  startDate.setUTCDate(startDate.getUTCDate() - (days - 1))

  const startStr = startDate.toISOString().slice(0, 10)
  const endStr   = endDate.toISOString().slice(0, 10)

  // Aggregate directly in SQL with AHT resolved via LATERAL JOINs
  const rows = await prisma.$queryRaw<TrendRow[]>`
    SELECT
      ce.completed_date::text                AS completed_date,
      COUNT(*)::int                          AS cases,
      SUM(${ahtCoalesce})::int               AS weighted_minutes
    FROM case_events ce
    ${ahtJoins}
    WHERE ce.completed_date >= ${startStr}::date
      AND ce.completed_date <= ${endStr}::date
    GROUP BY ce.completed_date
    ORDER BY ce.completed_date ASC
  `

  // Index by date for O(1) lookup during gap-fill
  const byDate = new Map(rows.map((r) => [r.completed_date, r]))

  // Zero-fill every calendar day in the window
  const trend: Array<{ date: string; cases: number; weighted_minutes: number }> = []
  const cur = new Date(startDate)
  while (cur <= endDate) {
    const date = cur.toISOString().slice(0, 10)
    const row  = byDate.get(date)
    trend.push({
      date,
      cases:            row ? Number(row.cases)            : 0,
      weighted_minutes: row ? Number(row.weighted_minutes) : 0,
    })
    cur.setUTCDate(cur.getUTCDate() + 1)
  }

  return NextResponse.json(trend)
}
