import { prisma } from './prisma'

const DEFAULT_AHT = parseInt(process.env.DEFAULT_AHT ?? '30', 10)

// In-memory cache for AHT targets to avoid repeated DB calls within a single upload
let ahtCache: Array<{ category: string; workstream: string | null; aht_minutes: number }> | null =
  null
let cacheAt = 0
const CACHE_TTL = 60_000 // 1 minute

export async function getAhtTargets() {
  const now = Date.now()
  if (ahtCache && now - cacheAt < CACHE_TTL) return ahtCache

  const targets = await prisma.ahtTarget.findMany({
    where: { is_active: true },
    select: { category: true, workstream: true, aht_minutes: true },
  })
  ahtCache = targets
  cacheAt = now
  return targets
}

export function invalidateAhtCache() {
  ahtCache = null
}

export async function resolveAht(category: string | null, workstream: string | null): Promise<number> {
  if (!category) return DEFAULT_AHT

  const targets = await getAhtTargets()

  // 1) Exact match: category + workstream
  if (workstream) {
    const exact = targets.find(
      (t) =>
        t.category.toLowerCase() === category.toLowerCase() &&
        t.workstream?.toLowerCase() === workstream.toLowerCase()
    )
    if (exact) return exact.aht_minutes
  }

  // 2) Category only
  const catOnly = targets.find(
    (t) => t.category.toLowerCase() === category.toLowerCase() && !t.workstream
  )
  if (catOnly) return catOnly.aht_minutes

  // 3) Default fallback
  return DEFAULT_AHT
}
