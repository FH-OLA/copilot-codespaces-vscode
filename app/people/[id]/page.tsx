'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'
import DateRangePicker from '@/components/DateRangePicker'
import StatCard from '@/components/StatCard'

function defaultDateRange() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 29)
  return {
    from: from.toISOString().split('T')[0],
    to: to.toISOString().split('T')[0],
  }
}

const PIE_COLORS = [
  '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444',
  '#06b6d4', '#f97316', '#84cc16', '#ec4899', '#6366f1',
]

interface PersonData {
  colleague: string
  submitter_name: string | null
  submitter_email: string | null
  team_manager: string | null
  total_cases: number
  total_weighted_minutes: number
  daily_trend: Array<{ date: string; cases: number; weighted_minutes: number }>
  category_breakdown: Array<{ category: string; count: number; minutes: number }>
  recent_events: Array<{
    id: string
    case_ref: string | null
    workstream: string | null
    task: string | null
    category: string | null
    status: string | null
    completed_at: string
  }>
}

export default function PersonPage() {
  const params = useParams()
  const id = params?.id as string
  const [range, setRange] = useState(defaultDateRange)
  const [data, setData] = useState<PersonData | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setNotFound(false)
    try {
      const res = await fetch(`/api/people/${id}?from=${range.from}&to=${range.to}`)
      if (res.status === 404) {
        setNotFound(true)
      } else if (res.ok) {
        setData(await res.json())
      }
    } finally {
      setLoading(false)
    }
  }, [id, range.from, range.to])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 bg-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="text-center py-24">
        <p className="text-xl font-semibold text-slate-700">Person not found</p>
        <p className="text-slate-400 mt-2">No data for &ldquo;{decodeURIComponent(id)}&rdquo; in this date range.</p>
        <Link href="/people" className="mt-4 inline-block text-blue-600 hover:underline text-sm">
          &larr; Back to People
        </Link>
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="space-y-8">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link href="/people" className="hover:text-blue-600">People</Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">{data.colleague}</span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{data.colleague}</h1>
          <div className="flex items-center gap-3 mt-1 text-sm text-slate-500">
            {data.submitter_email && <span>{data.submitter_email}</span>}
            {data.team_manager && (
              <span className="bg-slate-100 px-2 py-0.5 rounded text-xs">
                Manager: {data.team_manager}
              </span>
            )}
          </div>
        </div>
        <DateRangePicker from={range.from} to={range.to} onChange={(f, t) => setRange({ from: f, to: t })} />
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Cases" value={data.total_cases} accent="blue" />
        <StatCard
          title="Weighted Hours"
          value={(data.total_weighted_minutes / 60).toFixed(1)}
          subtitle="AHT-weighted"
          accent="green"
        />
        <StatCard
          title="Weighted Minutes"
          value={data.total_weighted_minutes.toLocaleString()}
          accent="purple"
        />
        <StatCard
          title="Avg per Day"
          value={
            data.daily_trend.filter((d) => d.cases > 0).length > 0
              ? Math.round(
                  data.total_cases /
                    data.daily_trend.filter((d) => d.cases > 0).length
                )
              : 0
          }
          subtitle="Active days only"
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily trend */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">Daily Output</h2>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={data.daily_trend} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="personGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => v.slice(5)} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip labelFormatter={(l) => `Date: ${l}`} formatter={(v, n) => [v, n === 'cases' ? 'Cases' : 'Weighted Min']} />
              <Area type="monotone" dataKey="cases" stroke="#3b82f6" fill="url(#personGrad)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Category pie */}
        {data.category_breakdown.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">By Category</h2>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={data.category_breakdown}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="45%"
                  outerRadius={75}
                  label={false}
                >
                  {data.category_breakdown.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v, n) => [v, n]} />
                <Legend
                  iconSize={10}
                  formatter={(v) => (
                    <span style={{ fontSize: 11 }}>{v}</span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Recent events */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800">
            Recent Events (last 50)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 uppercase text-xs tracking-wide">
              <tr>
                <th className="text-left px-6 py-3">Completed At</th>
                <th className="text-left px-6 py-3">Case Ref</th>
                <th className="text-left px-6 py-3">Category</th>
                <th className="text-left px-6 py-3">Workstream</th>
                <th className="text-left px-6 py-3">Task</th>
                <th className="text-left px-6 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {data.recent_events.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-2 text-slate-500 text-xs whitespace-nowrap">
                    {new Date(ev.completed_at).toLocaleString()}
                  </td>
                  <td className="px-6 py-2 font-mono text-xs text-slate-600">{ev.case_ref ?? '—'}</td>
                  <td className="px-6 py-2 text-slate-600">{ev.category ?? '—'}</td>
                  <td className="px-6 py-2 text-slate-500">{ev.workstream ?? '—'}</td>
                  <td className="px-6 py-2 text-slate-500 text-xs max-w-xs truncate">{ev.task ?? '—'}</td>
                  <td className="px-6 py-2">
                    {ev.status ? (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">
                        {ev.status}
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
