import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { invalidateAhtCache } from '@/lib/aht'
import { requireAdmin } from '@/lib/admin-auth'

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = requireAdmin(req)
  if (denied) return denied

  const { id } = await params
  const body = await req.json()

  const { category, workstream, aht_minutes, is_active, notes } = body

  if (category !== undefined && (typeof category !== 'string' || !category.trim())) {
    return NextResponse.json({ error: 'category must be a non-empty string' }, { status: 400 })
  }
  if (aht_minutes !== undefined) {
    if (typeof aht_minutes !== 'number' || !Number.isInteger(aht_minutes) || aht_minutes <= 0) {
      return NextResponse.json({ error: 'aht_minutes must be a positive integer' }, { status: 400 })
    }
    if (aht_minutes > 480) {
      return NextResponse.json({ error: 'aht_minutes must be 480 or less' }, { status: 400 })
    }
  }

  try {
    const target = await prisma.ahtTarget.update({
      where: { id },
      data: {
        ...(category !== undefined && { category: category.trim() }),
        ...(workstream !== undefined && { workstream: workstream ? String(workstream).trim() || null : null }),
        ...(aht_minutes !== undefined && { aht_minutes }),
        ...(is_active !== undefined && { is_active }),
        ...(notes !== undefined && { notes: notes ? String(notes).trim() || null : null }),
      },
    })

    invalidateAhtCache()

    return NextResponse.json(target)
  } catch {
    return NextResponse.json({ error: 'AHT target not found' }, { status: 404 })
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = requireAdmin(req)
  if (denied) return denied

  const { id } = await params

  try {
    await prisma.ahtTarget.delete({ where: { id } })
    invalidateAhtCache()
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'AHT target not found' }, { status: 404 })
  }
}
