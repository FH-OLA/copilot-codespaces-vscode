import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAhtTargets } from '@/lib/aht'

const DEFAULT_AHT = parseInt(process.env.DEFAULT_AHT ?? '30', 10)

function resolveAhtSync(
  category: string | null,
  workstream: string | null,
  targets: Array<{ category: string; workstream: string | null; aht_minutes: number }>
): number {
  if (!category) return DEFAULT_AHT

  if (workstream) {
    const exact = targets.find(
      (t) =>
        t.category.toLowerCase() === category.toLowerCase() &&
        t.workstream?.toLowerCase() === workstream.toLowerCase()
    )
    if (exact) return exact.aht_minutes
  }

  const catOnly = targets.find(
    (t) => t.category.toLowerCase() === category.toLowerCase() && !t.workstream
  )
  if (catOnly) return catOnly.aht_minutes

  return DEFAULT_AHT
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const days = Math.min(parseInt(searchParams.get('days') ?? '30', 10), 365)

  const since = new Date()
  since.setUTCDate(since.getUTCDate() - days)
  since.setUTCHours(0, 0, 0, 0)

  const [events, targets] = await Promise.all([
    prisma.caseEvent.findMany({
      where: { completed_date: { gte: since } },
      select: {
        category: true,
        workstream: true,
        completed_date: true,
      },
      orderBy: { completed_date: 'asc' },
    }),
    getAhtTargets(),
  ])

  // Group by date
  const byDate: Record<string, { cases: number; weighted_minutes: number }> = {}

  for (const ev of events) {
    const dateKey = ev.completed_date.toISOString().split('T')[0]
    if (!byDate[dateKey]) byDate[dateKey] = { cases: 0, weighted_minutes: 0 }
    byDate[dateKey].cases++
    byDate[dateKey].weighted_minutes += resolveAhtSync(ev.category, ev.workstream, targets)
  }

  // Fill in missing dates with zeros
  const trend = []
  const cursor = new Date(since)
  const now = new Date()
  now.setUTCHours(0, 0, 0, 0)

  while (cursor <= now) {
    const dateKey = cursor.toISOString().split('T')[0]
    trend.push({
      date: dateKey,
      cases: byDate[dateKey]?.cases ?? 0,
      weighted_minutes: byDate[dateKey]?.weighted_minutes ?? 0,
    })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return NextResponse.json(trend)
}
