'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import DateRangePicker from '@/components/DateRangePicker'

function defaultDateRange() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 29)
  return {
    from: from.toISOString().split('T')[0],
    to: to.toISOString().split('T')[0],
  }
}

interface Person {
  colleague: string
  email: string | null
  total_cases: number
  total_weighted_minutes: number
  last_active: string
}

export default function PeoplePage() {
  const [range, setRange] = useState(defaultDateRange)
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  const fetchPeople = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/people?from=${range.from}&to=${range.to}`)
      if (res.ok) setPeople(await res.json())
    } finally {
      setLoading(false)
    }
  }, [range.from, range.to])

  useEffect(() => {
    fetchPeople()
  }, [fetchPeople])

  const filtered = people.filter((p) =>
    p.colleague.toLowerCase().includes(search.toLowerCase()) ||
    (p.email ?? '').toLowerCase().includes(search.toLowerCase())
  )

  const maxMinutes = filtered[0]?.total_weighted_minutes ?? 1

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">People</h1>
          <p className="text-slate-500 mt-1">Colleague productivity ranked by AHT-weighted output</p>
        </div>
        <DateRangePicker from={range.from} to={range.to} onChange={(f, t) => setRange({ from: f, to: t })} />
      </div>

      <div className="flex items-center gap-3">
        <input
          type="text"
          placeholder="Search by name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 max-w-sm rounded-md border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
        />
        <span className="text-sm text-slate-400">{filtered.length} people</span>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-16 bg-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm p-12 text-center text-slate-400">
          {search ? 'No results match your search.' : 'No data for this period.'}
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 uppercase text-xs tracking-wide">
              <tr>
                <th className="text-left px-6 py-3">#</th>
                <th className="text-left px-6 py-3">Colleague</th>
                <th className="text-right px-6 py-3">Cases</th>
                <th className="text-right px-6 py-3">Weighted Min</th>
                <th className="text-right px-6 py-3">Weighted Hrs</th>
                <th className="text-left px-6 py-3">Last Active</th>
                <th className="text-left px-6 py-3">Output Bar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((p, i) => {
                const pct = Math.round((p.total_weighted_minutes / maxMinutes) * 100)
                return (
                  <tr key={p.colleague} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-3 text-slate-400 font-mono text-xs">{i + 1}</td>
                    <td className="px-6 py-3">
                      <Link
                        href={`/people/${encodeURIComponent(p.colleague)}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {p.colleague}
                      </Link>
                      {p.email && (
                        <p className="text-slate-400 text-xs">{p.email}</p>
                      )}
                    </td>
                    <td className="px-6 py-3 text-right text-slate-600">{p.total_cases.toLocaleString()}</td>
                    <td className="px-6 py-3 text-right font-mono text-slate-700 font-semibold">
                      {p.total_weighted_minutes.toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-right text-slate-500">
                      {(p.total_weighted_minutes / 60).toFixed(1)}
                    </td>
                    <td className="px-6 py-3 text-slate-400 text-xs">{p.last_active}</td>
                    <td className="px-6 py-3 w-32">
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
