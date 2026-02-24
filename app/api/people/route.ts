import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ahtJoins, ahtCoalesce } from '@/lib/aht-sql'

type PersonRow = {
  colleague:              string
  submitter_email:        string | null
  total_cases:            number
  total_weighted_minutes: number
  last_active:            string  // YYYY-MM-DD
}

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams

  const fromParam = sp.get('from')
  const toParam   = sp.get('to')

  // colleague IS NOT NULL is always required
  const conditions: Prisma.Sql[] = [
    Prisma.sql`ce.colleague IS NOT NULL`,
  ]

  if (fromParam) conditions.push(Prisma.sql`ce.completed_date >= ${fromParam}::date`)
  if (toParam)   conditions.push(Prisma.sql`ce.completed_date <= ${toParam}::date`)

  const whereClause = Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`

  // GROUP BY colleague – AHT resolved per-row by LATERAL JOINs, then summed
  const rows = await prisma.$queryRaw<PersonRow[]>`
    SELECT
      ce.colleague,
      MAX(ce.submitter_email)       AS submitter_email,
      COUNT(*)::int                 AS total_cases,
      SUM(${ahtCoalesce})::int      AS total_weighted_minutes,
      MAX(ce.completed_date)::text  AS last_active
    FROM case_events ce
    ${ahtJoins}
    ${whereClause}
    GROUP BY ce.colleague
    ORDER BY total_weighted_minutes DESC
  `

  const list = rows.map((r) => ({
    colleague:              r.colleague,
    email:                  r.submitter_email,
    total_cases:            Number(r.total_cases),
    total_weighted_minutes: Number(r.total_weighted_minutes),
    last_active:            r.last_active,
  }))

  return NextResponse.json(list)
}
