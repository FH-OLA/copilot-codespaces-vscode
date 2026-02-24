import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { invalidateAhtCache } from '@/lib/aht'
import { requireAdmin } from '@/lib/admin-auth'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = requireAdmin(req)
  if (denied) return denied

  const { id } = await params

  try {
    const current = await prisma.ahtTarget.findUniqueOrThrow({ where: { id }, select: { is_active: true } })

    const target = await prisma.ahtTarget.update({
      where: { id },
      data: { is_active: !current.is_active },
    })

    invalidateAhtCache()

    return NextResponse.json(target)
  } catch {
    return NextResponse.json({ error: 'AHT target not found' }, { status: 404 })
  }
}
