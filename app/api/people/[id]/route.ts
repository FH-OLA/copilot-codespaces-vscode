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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { searchParams } = new URL(req.url)
  const from = searchParams.get('from')
  const to = searchParams.get('to')

  // Decode URL-encoded colleague name
  const colleague = decodeURIComponent(id)

  const where: {
    colleague: string
    completed_date?: { gte?: Date; lte?: Date }
  } = { colleague }

  if (from || to) {
    where.completed_date = {}
    if (from) where.completed_date.gte = new Date(from)
    if (to) where.completed_date.lte = new Date(to)
  }

  const [events, targets] = await Promise.all([
    prisma.caseEvent.findMany({
      where,
      orderBy: { completed_at: 'desc' },
      select: {
        id: true,
        case_ref: true,
        workstream: true,
        task: true,
        category: true,
        status: true,
        team_manager: true,
        colleague: true,
        submitter_name: true,
        submitter_email: true,
        completed_at: true,
        completed_date: true,
        completed_hour: true,
      },
    }),
    getAhtTargets(),
  ])

  if (events.length === 0) {
    return NextResponse.json({ error: 'Person not found' }, { status: 404 })
  }

  // Daily aggregation
  const byDate: Record<string, { cases: number; weighted_minutes: number }> = {}
  const byCategory: Record<string, { count: number; minutes: number }> = {}
  let totalWeightedMinutes = 0

  for (const ev of events) {
    const aht = resolveAhtSync(ev.category, ev.workstream, targets)
    const dateKey = ev.completed_date.toISOString().split('T')[0]

    totalWeightedMinutes += aht

    if (!byDate[dateKey]) byDate[dateKey] = { cases: 0, weighted_minutes: 0 }
    byDate[dateKey].cases++
    byDate[dateKey].weighted_minutes += aht

    const cat = ev.category ?? 'Unknown'
    if (!byCategory[cat]) byCategory[cat] = { count: 0, minutes: 0 }
    byCategory[cat].count++
    byCategory[cat].minutes += aht
  }

  const dailyTrend = Object.entries(byDate)
    .map(([date, data]) => ({ date, ...data }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const categoryBreakdown = Object.entries(byCategory)
    .map(([category, data]) => ({ category, ...data }))
    .sort((a, b) => b.minutes - a.minutes)

  return NextResponse.json({
    colleague,
    submitter_name: events[0].submitter_name,
    submitter_email: events[0].submitter_email,
    team_manager: events[0].team_manager,
    total_cases: events.length,
    total_weighted_minutes: totalWeightedMinutes,
    daily_trend: dailyTrend,
    category_breakdown: categoryBreakdown,
    recent_events: events.slice(0, 50),
  })
}
