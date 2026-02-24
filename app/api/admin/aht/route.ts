import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { invalidateAhtCache } from '@/lib/aht'
import { requireAdmin } from '@/lib/admin-auth'

export async function GET(req: NextRequest) {
  const denied = requireAdmin(req)
  if (denied) return denied

  const targets = await prisma.ahtTarget.findMany({
    orderBy: [{ category: 'asc' }, { workstream: 'asc' }],
  })
  return NextResponse.json(targets)
}

export async function POST(req: NextRequest) {
  const denied = requireAdmin(req)
  if (denied) return denied

  const body = await req.json()

  const { category, workstream, aht_minutes, is_active, notes } = body

  if (!category || typeof category !== 'string' || !category.trim()) {
    return NextResponse.json({ error: 'category is required' }, { status: 400 })
  }
  if (typeof aht_minutes !== 'number' || !Number.isInteger(aht_minutes) || aht_minutes <= 0) {
    return NextResponse.json({ error: 'aht_minutes must be a positive integer' }, { status: 400 })
  }
  if (aht_minutes > 480) {
    return NextResponse.json({ error: 'aht_minutes must be 480 or less' }, { status: 400 })
  }

  const target = await prisma.ahtTarget.create({
    data: {
      category: category.trim(),
      workstream: workstream ? String(workstream).trim() || null : null,
      aht_minutes,
      is_active: is_active !== false,
      notes: notes ? String(notes).trim() || null : null,
    },
  })

  invalidateAhtCache()

  return NextResponse.json(target, { status: 201 })
}
