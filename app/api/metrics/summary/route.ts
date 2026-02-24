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
  const from = searchParams.get('from')
  const to = searchParams.get('to')

  const where: {
    completed_date?: { gte?: Date; lte?: Date }
  } = {}

  if (from || to) {
    where.completed_date = {}
    if (from) where.completed_date.gte = new Date(from)
    if (to) where.completed_date.lte = new Date(to)
  }

  const [events, targets] = await Promise.all([
    prisma.caseEvent.findMany({
      where,
      select: {
        id: true,
        category: true,
        workstream: true,
        colleague: true,
        completed_date: true,
      },
    }),
    getAhtTargets(),
  ])

  let totalWeightedMinutes = 0
  const byColleague: Record<string, number> = {}
  const byCategory: Record<string, { count: number; minutes: number }> = {}

  for (const ev of events) {
    const aht = resolveAhtSync(ev.category, ev.workstream, targets)
    totalWeightedMinutes += aht

    if (ev.colleague) {
      byColleague[ev.colleague] = (byColleague[ev.colleague] ?? 0) + aht
    }

    const cat = ev.category ?? 'Unknown'
    if (!byCategory[cat]) byCategory[cat] = { count: 0, minutes: 0 }
    byCategory[cat].count++
    byCategory[cat].minutes += aht
  }

  const topColleagues = Object.entries(byColleague)
    .map(([name, minutes]) => ({ name, minutes }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 10)

  const categoryBreakdown = Object.entries(byCategory)
    .map(([category, data]) => ({ category, ...data }))
    .sort((a, b) => b.minutes - a.minutes)

  return NextResponse.json({
    total_cases: events.length,
    total_weighted_minutes: totalWeightedMinutes,
    total_weighted_hours: Math.round(totalWeightedMinutes / 60),
    top_colleagues: topColleagues,
    category_breakdown: categoryBreakdown,
  })
}
