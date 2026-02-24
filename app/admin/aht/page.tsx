'use client'

import { useState, useEffect, useCallback } from 'react'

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

export default function AhtPage() {
  const [targets, setTargets] = useState<AhtTarget[]>([])
  const [form, setForm] = useState(emptyForm)
  const [editing, setEditing] = useState<AhtTarget | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const fetchTargets = useCallback(async () => {
    const res = await fetch('/api/admin/aht')
    if (res.ok) setTargets(await res.json())
  }, [])

  useEffect(() => {
    fetchTargets()
  }, [fetchTargets])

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
    window.scrollTo({ top: 0, behavior: 'smooth' })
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
    if (!form.category.trim()) {
      setError('Category is required.')
      return
    }
    if (isNaN(minutes) || minutes <= 0) {
      setError('AHT Minutes must be a positive number.')
      return
    }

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
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })
        : await fetch('/api/admin/aht', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })

      if (!res.ok) {
        const data = await res.json()
        setError(data.error ?? 'Save failed.')
      } else {
        setSuccess(editing ? 'AHT target updated.' : 'AHT target created.')
        setEditing(null)
        setForm(emptyForm)
        fetchTargets()
      }
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this AHT target?')) return
    const res = await fetch(`/api/admin/aht/${id}`, { method: 'DELETE' })
    if (res.ok) {
      setSuccess('Deleted.')
      fetchTargets()
    } else {
      setError('Delete failed.')
    }
  }

  async function toggleActive(t: AhtTarget) {
    await fetch(`/api/admin/aht/${t.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !t.is_active }),
    })
    fetchTargets()
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AHT Targets</h1>
        <p className="text-slate-500 mt-1">
          Define Average Handling Time (minutes) per category / workstream. These are used to
          compute weighted productivity metrics.
        </p>
      </div>

      {/* Form */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <h2 className="text-lg font-semibold text-slate-800 mb-4">
          {editing ? `Edit: ${editing.category}` : 'Add New AHT Target'}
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
            </label>
            <input
              type="number"
              min="1"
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
              {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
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

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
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
                  <th className="text-center px-6 py-3">Active</th>
                  <th className="text-left px-6 py-3">Notes</th>
                  <th className="text-right px-6 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {targets.map((t) => (
                  <tr key={t.id} className={`hover:bg-slate-50 transition-colors ${!t.is_active ? 'opacity-50' : ''}`}>
                    <td className="px-6 py-3 font-medium text-slate-800">{t.category}</td>
                    <td className="px-6 py-3 text-slate-500">{t.workstream ?? <span className="text-slate-300">—</span>}</td>
                    <td className="px-6 py-3 text-right font-mono font-semibold text-slate-700">{t.aht_minutes}</td>
                    <td className="px-6 py-3 text-center">
                      <button
                        onClick={() => toggleActive(t)}
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          t.is_active
                            ? 'bg-green-100 text-green-700 hover:bg-green-200'
                            : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        {t.is_active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-6 py-3 text-slate-400 text-xs max-w-xs truncate">
                      {t.notes ?? ''}
                    </td>
                    <td className="px-6 py-3 text-right flex justify-end gap-2">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
