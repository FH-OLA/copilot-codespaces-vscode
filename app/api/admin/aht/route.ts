import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { invalidateAhtCache } from '@/lib/aht'

export async function GET() {
  const targets = await prisma.ahtTarget.findMany({
    orderBy: [{ category: 'asc' }, { workstream: 'asc' }],
  })
  return NextResponse.json(targets)
}

export async function POST(req: NextRequest) {
  const body = await req.json()

  const { category, workstream, aht_minutes, is_active, notes } = body

  if (!category || typeof category !== 'string') {
    return NextResponse.json({ error: 'category is required' }, { status: 400 })
  }
  if (typeof aht_minutes !== 'number' || aht_minutes <= 0) {
    return NextResponse.json({ error: 'aht_minutes must be a positive number' }, { status: 400 })
  }

  const target = await prisma.ahtTarget.create({
    data: {
      category: category.trim(),
      workstream: workstream ? String(workstream).trim() : null,
      aht_minutes: Math.round(aht_minutes),
      is_active: is_active !== false,
      notes: notes ? String(notes).trim() : null,
    },
  })

  invalidateAhtCache()

  return NextResponse.json(target, { status: 201 })
}
