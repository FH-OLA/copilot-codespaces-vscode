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

  const where: { completed_date?: { gte?: Date; lte?: Date }; colleague?: { not: null } } = {
    colleague: { not: null },
  }

  if (from || to) {
    where.completed_date = {}
    if (from) where.completed_date.gte = new Date(from)
    if (to) where.completed_date.lte = new Date(to)
  }

  const [events, targets] = await Promise.all([
    prisma.caseEvent.findMany({
      where,
      select: {
        colleague: true,
        submitter_email: true,
        category: true,
        workstream: true,
        completed_date: true,
      },
    }),
    getAhtTargets(),
  ])

  const people: Record<
    string,
    {
      colleague: string
      email: string | null
      total_cases: number
      total_weighted_minutes: number
      last_active: string
    }
  > = {}

  for (const ev of events) {
    if (!ev.colleague) continue
    const aht = resolveAhtSync(ev.category, ev.workstream, targets)
    const dateKey = ev.completed_date.toISOString().split('T')[0]

    if (!people[ev.colleague]) {
      people[ev.colleague] = {
        colleague: ev.colleague,
        email: ev.submitter_email,
        total_cases: 0,
        total_weighted_minutes: 0,
        last_active: dateKey,
      }
    }

    people[ev.colleague].total_cases++
    people[ev.colleague].total_weighted_minutes += aht
    if (dateKey > people[ev.colleague].last_active) {
      people[ev.colleague].last_active = dateKey
    }
  }

  const list = Object.values(people).sort(
    (a, b) => b.total_weighted_minutes - a.total_weighted_minutes
  )

  return NextResponse.json(list)
}
