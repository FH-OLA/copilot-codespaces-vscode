/**
 * Simple password-based admin guard for API routes.
 *
 * Set ADMIN_PASSWORD in your environment.  If the variable is not set the
 * guard is bypassed – useful for local development without a password.
 *
 * Client usage:
 *   fetch('/api/admin/...', { headers: { Authorization: `Bearer ${pw}` } })
 *
 * Server usage (inside a route handler):
 *   const denied = requireAdmin(req)
 *   if (denied) return denied
 */

import { NextRequest, NextResponse } from 'next/server'

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD?.trim()

/**
 * Returns a 401 NextResponse when auth fails, or null when it passes.
 * When ADMIN_PASSWORD is not configured the check is skipped entirely.
 */
export function requireAdmin(req: NextRequest): NextResponse | null {
  if (!ADMIN_PASSWORD) return null   // no password → open access (dev mode)

  const auth  = req.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''

  if (token !== ADMIN_PASSWORD) {
    return NextResponse.json(
      { error: 'Unauthorized', hint: 'Provide the admin password as Bearer token.' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="Admin"' } },
    )
  }

  return null
}
