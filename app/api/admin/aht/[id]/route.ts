import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { invalidateAhtCache } from '@/lib/aht'

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await req.json()

  const { category, workstream, aht_minutes, is_active, notes } = body

  if (category !== undefined && typeof category !== 'string') {
    return NextResponse.json({ error: 'category must be a string' }, { status: 400 })
  }
  if (aht_minutes !== undefined && (typeof aht_minutes !== 'number' || aht_minutes <= 0)) {
    return NextResponse.json({ error: 'aht_minutes must be a positive number' }, { status: 400 })
  }

  try {
    const target = await prisma.ahtTarget.update({
      where: { id },
      data: {
        ...(category !== undefined && { category: category.trim() }),
        ...(workstream !== undefined && { workstream: workstream ? workstream.trim() : null }),
        ...(aht_minutes !== undefined && { aht_minutes: Math.round(aht_minutes) }),
        ...(is_active !== undefined && { is_active }),
        ...(notes !== undefined && { notes: notes ? notes.trim() : null }),
      },
    })

    invalidateAhtCache()

    return NextResponse.json(target)
  } catch {
    return NextResponse.json({ error: 'AHT target not found' }, { status: 404 })
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  try {
    await prisma.ahtTarget.delete({ where: { id } })
    invalidateAhtCache()
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'AHT target not found' }, { status: 404 })
  }
}
