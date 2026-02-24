'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

interface AhtTarget {
  id: string
  category: string
  workstream: string | null
  aht_minutes: number
  is_active: boolean
  notes: string | null
  created_at: string
  updated_at: string
}

const emptyForm = {
  category: '',
  workstream: '',
  aht_minutes: '',
  is_active: true,
  notes: '',
}

// ─────────────────────────────────────────────────────────────────────────────
// Auth helpers
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_KEY = 'admin_password'

function getStoredPassword(): string {
  try { return sessionStorage.getItem(SESSION_KEY) ?? '' } catch { return '' }
}
function setStoredPassword(pw: string) {
  try { sessionStorage.setItem(SESSION_KEY, pw) } catch { /* noop */ }
}
function clearStoredPassword() {
  try { sessionStorage.removeItem(SESSION_KEY) } catch { /* noop */ }
}

function authHeaders(pw: string): HeadersInit {
  return pw ? { Authorization: `Bearer ${pw}` } : {}
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV helpers
// ─────────────────────────────────────────────────────────────────────────────

interface CsvRow {
  category: string
  workstream: string | null
  aht_minutes: number
}

function parseCsvPaste(raw: string): { rows: CsvRow[]; errors: string[] } {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean)
  const errors: string[] = []
  const rows: CsvRow[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // skip header line
    if (i === 0 && /category/i.test(line)) continue

    const cols = line.split(',').map((c) => c.trim())
    const [cat, ws, minStr] = cols

    if (!cat) { errors.push(`Row ${i + 1}: category is required`); continue }
    const mins = parseInt(minStr ?? '', 10)
    if (isNaN(mins) || mins <= 0) { errors.push(`Row ${i + 1}: aht_minutes must be a positive integer`); continue }
    if (mins > 480) { errors.push(`Row ${i + 1}: aht_minutes must be ≤ 480`); continue }

    rows.push({ category: cat, workstream: ws || null, aht_minutes: mins })
  }

  return { rows, errors }
}

// ─────────────────────────────────────────────────────────────────────────────
// Password overlay
// ─────────────────────────────────────────────────────────────────────────────

function PasswordOverlay({ onSubmit }: { onSubmit: (pw: string) => void }) {
  const [value, setValue] = useState('')
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
      <div className="bg-white rounded-xl shadow-xl p-8 w-full max-w-sm mx-4">
        <h2 className="text-lg font-semibold text-slate-800 mb-1">Admin access required</h2>
        <p className="text-sm text-slate-500 mb-4">Enter the admin password to manage AHT targets.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (value.trim()) onSubmit(value.trim())
          }}
          className="flex flex-col gap-3"
        >
          <input
            type="password"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Password"
            className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          <button
            type="submit"
            disabled={!value.trim()}
            className="px-4 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            Unlock
          </button>
        </form>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

export default function AhtPage() {
  const [targets, setTargets] = useState<AhtTarget[]>([])
  const [form, setForm] = useState(emptyForm)
  const [editing, setEditing] = useState<AhtTarget | null>(null)
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Auth
  const [password, setPassword] = useState<string>('')
  const [needsAuth, setNeedsAuth] = useState(false)

  // CSV paste panel
  const [showCsv, setShowCsv] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [csvErrors, setCsvErrors] = useState<string[]>([])
  const [csvImporting, setCsvImporting] = useState(false)
  const [csvSuccess, setCsvSuccess] = useState<string | null>(null)

  const formTopRef = useRef<HTMLDivElement>(null)

  // ── fetch helpers ──────────────────────────────────────────────────────────

  const fetchTargets = useCallback(async (pw: string) => {
    const res = await fetch('/api/admin/aht', { headers: authHeaders(pw) })
    if (res.status === 401) {
      setNeedsAuth(true)
      return
    }
    if (res.ok) {
      setTargets(await res.json())
      setNeedsAuth(false)
    }
  }, [])

  // On mount: restore password from sessionStorage and load data
  useEffect(() => {
    const stored = getStoredPassword()
    setPassword(stored)
    fetchTargets(stored)
  }, [fetchTargets])

  function handlePasswordSubmit(pw: string) {
    setStoredPassword(pw)
    setPassword(pw)
    fetchTargets(pw)
  }

  function handle401() {
    clearStoredPassword()
    setPassword('')
    setNeedsAuth(true)
  }

  // ── form helpers ───────────────────────────────────────────────────────────

  function startEdit(t: AhtTarget) {
    setEditing(t)
    setForm({
      category: t.category,
      workstream: t.workstream ?? '',
      aht_minutes: String(t.aht_minutes),
      is_active: t.is_active,
      notes: t.notes ?? '',
    })
    setError(null)
    setSuccess(null)
    formTopRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  function cancelEdit() {
    setEditing(null)
    setForm(emptyForm)
    setError(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    const minutes = parseInt(form.aht_minutes, 10)
    if (!form.category.trim()) { setError('Category is required.'); return }
    if (isNaN(minutes) || minutes <= 0) { setError('AHT Minutes must be a positive integer.'); return }
    if (minutes > 480) { setError('AHT Minutes must be 480 or less.'); return }

    setSaving(true)
    try {
      const body = {
        category: form.category.trim(),
        workstream: form.workstream.trim() || null,
        aht_minutes: minutes,
        is_active: form.is_active,
        notes: form.notes.trim() || null,
      }

      const res = editing
        ? await fetch(`/api/admin/aht/${editing.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', ...authHeaders(password) },
            body: JSON.stringify(body),
          })
        : await fetch('/api/admin/aht', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders(password) },
            body: JSON.stringify(body),
          })

      if (res.status === 401) { handle401(); return }

      if (!res.ok) {
        const data = await res.json()
        setError(data.error ?? 'Save failed.')
      } else {
        setSuccess(editing ? 'AHT target updated.' : 'AHT target created.')
        setEditing(null)
        setForm(emptyForm)
        fetchTargets(password)
      }
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this AHT target? This cannot be undone.')) return
    const res = await fetch(`/api/admin/aht/${id}`, {
      method: 'DELETE',
      headers: authHeaders(password),
    })
    if (res.status === 401) { handle401(); return }
    if (res.ok) {
      setSuccess('Target deleted.')
      fetchTargets(password)
    } else {
      setError('Delete failed.')
    }
  }

  async function toggleActive(t: AhtTarget) {
    setTogglingId(t.id)
    try {
      const res = await fetch(`/api/admin/aht/${t.id}/toggle`, {
        method: 'PATCH',
        headers: authHeaders(password),
      })
      if (res.status === 401) { handle401(); return }
      if (res.ok) fetchTargets(password)
    } finally {
      setTogglingId(null)
    }
  }

  // ── CSV import ─────────────────────────────────────────────────────────────

  async function handleCsvImport() {
    setCsvErrors([])
    setCsvSuccess(null)
    const { rows, errors } = parseCsvPaste(csvText)
    if (errors.length) { setCsvErrors(errors); return }
    if (rows.length === 0) { setCsvErrors(['No valid rows found.']); return }

    setCsvImporting(true)
    let created = 0
    const failed: string[] = []

    for (const row of rows) {
      const res = await fetch('/api/admin/aht', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(password) },
        body: JSON.stringify({ ...row, is_active: true }),
      })
      if (res.status === 401) { handle401(); setCsvImporting(false); return }
      if (res.ok) {
        created++
      } else {
        const data = await res.json()
        failed.push(`${row.category}/${row.workstream ?? '*'}: ${data.error ?? 'failed'}`)
      }
    }

    setCsvImporting(false)
    if (failed.length) {
      setCsvErrors(failed)
    } else {
      setCsvText('')
      setCsvSuccess(`Imported ${created} target${created !== 1 ? 's' : ''}.`)
      fetchTargets(password)
    }
    if (created > 0) fetchTargets(password)
  }

  // ── render ─────────────────────────────────────────────────────────────────

  return (
    <>
      {needsAuth && <PasswordOverlay onSubmit={handlePasswordSubmit} />}

      <div className="space-y-8">
        <div ref={formTopRef}>
          <h1 className="text-2xl font-bold text-slate-900">AHT Targets</h1>
          <p className="text-slate-500 mt-1">
            Define Average Handling Time (minutes) per category / workstream. These weights are
            applied when computing productivity metrics.
          </p>
        </div>

        {/* ── Create / Edit Form ── */}
        <div className="bg-white rounded-xl shadow-sm p-6">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">
            {editing ? `Edit: ${editing.category}${editing.workstream ? ` / ${editing.workstream}` : ''}` : 'Add New AHT Target'}
          </h2>

          {error && (
            <div className="mb-4 border border-red-300 bg-red-50 text-red-800 text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-4 border border-green-300 bg-green-50 text-green-800 text-sm rounded-lg px-4 py-3">
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Category <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="e.g. FOI Request"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Workstream <span className="text-slate-400 text-xs">(optional)</span>
              </label>
              <input
                type="text"
                value={form.workstream}
                onChange={(e) => setForm({ ...form, workstream: e.target.value })}
                placeholder="e.g. Complex"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                AHT Minutes <span className="text-red-500">*</span>
                <span className="text-slate-400 text-xs ml-1">(1–480)</span>
              </label>
              <input
                type="number"
                min="1"
                max="480"
                value={form.aht_minutes}
                onChange={(e) => setForm({ ...form, aht_minutes: e.target.value })}
                placeholder="30"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Optional note"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>

            <div className="flex items-center gap-2 pt-6">
              <input
                type="checkbox"
                id="is_active"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-400"
              />
              <label htmlFor="is_active" className="text-sm text-slate-700">
                Active
              </label>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {saving ? 'Saving…' : editing ? 'Update' : 'Create'}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="px-5 py-2 rounded-md bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        {/* ── Bulk CSV Import ── */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => { setShowCsv((v) => !v); setCsvErrors([]); setCsvSuccess(null) }}
            className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-slate-50 transition-colors"
          >
            <span className="text-base font-semibold text-slate-800">Bulk CSV Import</span>
            <span className="text-slate-400 text-sm">{showCsv ? '▲ Hide' : '▼ Show'}</span>
          </button>

          {showCsv && (
            <div className="px-6 pb-6 border-t border-slate-100">
              <p className="text-sm text-slate-500 mt-4 mb-2">
                Paste CSV rows with columns: <code className="bg-slate-100 px-1 rounded text-xs">category, workstream, aht_minutes</code>.
                A header row is optional and will be skipped. Leave workstream blank for category-only targets.
              </p>
              <p className="text-xs text-slate-400 mb-3 font-mono">
                FOI Request,Complex,45<br />
                FOI Request,,30<br />
                SAR,,60
              </p>

              {csvErrors.length > 0 && (
                <div className="mb-3 border border-amber-300 bg-amber-50 text-amber-800 text-sm rounded-lg px-4 py-3">
                  <p className="font-medium mb-1">Errors ({csvErrors.length})</p>
                  <ul className="list-disc list-inside space-y-0.5 text-xs font-mono max-h-32 overflow-y-auto">
                    {csvErrors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
              {csvSuccess && (
                <div className="mb-3 border border-green-300 bg-green-50 text-green-800 text-sm rounded-lg px-4 py-3">
                  {csvSuccess}
                </div>
              )}

              <textarea
                rows={8}
                value={csvText}
                onChange={(e) => { setCsvText(e.target.value); setCsvErrors([]); setCsvSuccess(null) }}
                placeholder="category,workstream,aht_minutes"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              <div className="flex gap-3 mt-3">
                <button
                  type="button"
                  onClick={handleCsvImport}
                  disabled={csvImporting || !csvText.trim()}
                  className="px-5 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {csvImporting ? 'Importing…' : 'Import'}
                </button>
                <button
                  type="button"
                  onClick={() => { setCsvText(''); setCsvErrors([]); setCsvSuccess(null) }}
                  className="px-5 py-2 rounded-md bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200 transition-colors"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Targets Table ── */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-800">
              Existing Targets ({targets.length})
            </h2>
          </div>

          {targets.length === 0 ? (
            <div className="px-6 py-12 text-center text-slate-400">No AHT targets configured yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 uppercase text-xs tracking-wide">
                  <tr>
                    <th className="text-left px-6 py-3">Category</th>
                    <th className="text-left px-6 py-3">Workstream</th>
                    <th className="text-right px-6 py-3">AHT (min)</th>
                    <th className="text-center px-6 py-3">Status</th>
                    <th className="text-left px-6 py-3">Notes</th>
                    <th className="text-left px-6 py-3">Updated</th>
                    <th className="text-right px-6 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {targets.map((t) => (
                    <tr
                      key={t.id}
                      className={`hover:bg-slate-50 transition-colors ${!t.is_active ? 'opacity-50' : ''}`}
                    >
                      <td className="px-6 py-3 font-medium text-slate-800">{t.category}</td>
                      <td className="px-6 py-3 text-slate-500">
                        {t.workstream ?? <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-6 py-3 text-right font-mono font-semibold text-slate-700">
                        {t.aht_minutes}
                      </td>
                      <td className="px-6 py-3 text-center">
                        <button
                          onClick={() => toggleActive(t)}
                          disabled={togglingId === t.id}
                          className={`px-2 py-0.5 rounded-full text-xs font-medium transition-colors disabled:opacity-50 ${
                            t.is_active
                              ? 'bg-green-100 text-green-700 hover:bg-green-200'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {togglingId === t.id ? '…' : t.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-6 py-3 text-slate-400 text-xs max-w-xs truncate">
                        {t.notes ?? ''}
                      </td>
                      <td className="px-6 py-3 text-slate-400 text-xs whitespace-nowrap">
                        {new Date(t.updated_at).toLocaleDateString('en-GB', {
                          day: '2-digit', month: 'short', year: 'numeric',
                        })}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <div className="flex justify-end gap-3">
                          <button
                            onClick={() => startEdit(t)}
                            className="text-blue-600 hover:text-blue-800 text-xs font-medium"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(t.id)}
                            className="text-red-500 hover:text-red-700 text-xs font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
