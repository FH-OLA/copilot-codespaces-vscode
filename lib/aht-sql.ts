/**
 * Shared Prisma SQL fragments for resolving AHT (Average Handling Time)
 * directly in the database via LATERAL JOINs and COALESCE.
 *
 * Prerequisites for the query using these fragments:
 *  - The case_events table must be aliased as `ce`.
 *  - Append `${ahtJoins}` to the FROM / JOIN section.
 *  - Use `${ahtCoalesce}` in SELECT for the resolved AHT minutes (integer).
 *  - Use `${ahtIsUnmapped}` in SELECT for a boolean indicating no target matched.
 *
 * AHT resolution order (mirrors the JS logic in lib/aht.ts):
 *  1. Active target where LOWER(category) = LOWER(ce.category)
 *       AND ce.workstream IS NOT NULL
 *       AND LOWER(workstream) = LOWER(ce.workstream)   ← exact match
 *  2. Active target where LOWER(category) = LOWER(ce.category)
 *       AND workstream IS NULL                          ← category-only match
 *  3. DEFAULT_AHT environment variable (default 30)    ← fallback
 *
 * NULL category rows always fall through to the DEFAULT_AHT because
 * LOWER(NULL) comparisons evaluate to NULL (never true).
 */

import { Prisma } from '@prisma/client'

// Evaluated once at module load; server env vars are available at this point.
const DEFAULT_AHT_MINUTES = parseInt(process.env.DEFAULT_AHT ?? '30', 10)

/** Two LEFT JOIN LATERAL blocks that expose a_exact.aht_minutes and a_cat.aht_minutes. */
export const ahtJoins = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT aht_minutes
    FROM   aht_targets
    WHERE  is_active = true
      AND  LOWER(category)   = LOWER(ce.category)
      AND  ce.workstream IS NOT NULL
      AND  LOWER(workstream) = LOWER(ce.workstream)
    LIMIT 1
  ) a_exact ON true
  LEFT JOIN LATERAL (
    SELECT aht_minutes
    FROM   aht_targets
    WHERE  is_active = true
      AND  LOWER(category) = LOWER(ce.category)
      AND  workstream IS NULL
    LIMIT 1
  ) a_cat ON true`

/** COALESCE expression resolving to the effective AHT in minutes (integer). */
export const ahtCoalesce = Prisma.sql`COALESCE(a_exact.aht_minutes, a_cat.aht_minutes, ${DEFAULT_AHT_MINUTES})::int`

/** Boolean expression: true when neither exact nor category-only target was found. */
export const ahtIsUnmapped = Prisma.sql`(a_exact.aht_minutes IS NULL AND a_cat.aht_minutes IS NULL)`
