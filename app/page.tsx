'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
} from 'recharts'
import StatCard from '@/components/StatCard'
import DateRangePicker from '@/components/DateRangePicker'
import Link from 'next/link'

function defaultDateRange() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 29)
  return {
    from: from.toISOString().split('T')[0],
    to: to.toISOString().split('T')[0],
  }
}

interface Summary {
  total_cases: number
  total_weighted_minutes: number
  total_weighted_hours: number
  top_colleagues: Array<{ name: string; minutes: number }>
  category_breakdown: Array<{ category: string; count: number; minutes: number }>
}

interface TrendDay {
  date: string
  cases: number
  weighted_minutes: number
}

export default function HomePage() {
  const [range, setRange] = useState(defaultDateRange)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [trend, setTrend] = useState<TrendDay[]>([])
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const [summaryRes, trendRes] = await Promise.all([
        fetch(`/api/metrics/summary?from=${range.from}&to=${range.to}`),
        fetch(`/api/metrics/trend?days=30`),
      ])
      const [summaryData, trendData] = await Promise.all([
        summaryRes.json(),
        trendRes.json(),
      ])
      setSummary(summaryData)
      setTrend(trendData)
    } finally {
      setLoading(false)
    }
  }, [range.from, range.to])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const activeDays = trend.filter((d) => d.cases > 0).length
  const avgDailyCases = activeDays > 0
    ? Math.round(trend.reduce((s, d) => s + d.cases, 0) / activeDays)
    : 0

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Productivity Dashboard</h1>
          <p className="text-slate-500 mt-1">AHT-weighted output across all team members</p>
        </div>
        <DateRangePicker
          from={range.from}
          to={range.to}
          onChange={(from, to) => setRange({ from, to })}
        />
      </div>

      {/* Stats */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 bg-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : summary ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Total Cases"
            value={summary.total_cases}
            subtitle={`${range.from} to ${range.to}`}
            accent="blue"
          />
          <StatCard
            title="Weighted Hours"
            value={summary.total_weighted_hours.toLocaleString()}
            subtitle="Based on AHT targets"
            accent="green"
          />
          <StatCard
            title="Weighted Minutes"
            value={summary.total_weighted_minutes.toLocaleString()}
            accent="purple"
          />
          <StatCard
            title="Avg Daily Cases"
            value={avgDailyCases}
            subtitle="Last 30 days (active days only)"
            accent="amber"
          />
        </div>
      ) : null}

      {/* Trend chart */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Daily Case Trend (last 30 days)</h2>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={trend} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="casesGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11 }}
              tickFormatter={(v) => v.slice(5)}
              interval="preserveStartEnd"
            />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip
              formatter={(value, name) => [
                value,
                name === 'cases' ? 'Cases' : 'Weighted Minutes',
              ]}
              labelFormatter={(l) => `Date: ${l}`}
            />
            <Area
              type="monotone"
              dataKey="cases"
              stroke="#3b82f6"
              fill="url(#casesGrad)"
              strokeWidth={2}
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category breakdown */}
        {summary && summary.category_breakdown.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">By Category</h2>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={summary.category_breakdown.slice(0, 10)}
                layout="vertical"
                margin={{ left: 8, right: 16, top: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={120}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip formatter={(v) => [v, 'Weighted Minutes']} />
                <Legend />
                <Bar dataKey="minutes" name="Weighted Minutes" fill="#8b5cf6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Top colleagues */}
        {summary && summary.top_colleagues.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">Top 10 Colleagues</h2>
            <div className="space-y-2">
              {summary.top_colleagues.map((c, i) => {
                const maxMinutes = summary.top_colleagues[0].minutes
                const pct = Math.round((c.minutes / maxMinutes) * 100)
                return (
                  <div key={c.name}>
                    <div className="flex justify-between text-sm mb-0.5">
                      <Link
                        href={`/people/${encodeURIComponent(c.name)}`}
                        className="font-medium text-blue-600 hover:underline truncate max-w-[60%]"
                      >
                        {i + 1}. {c.name}
                      </Link>
                      <span className="text-slate-500 text-xs">{c.minutes.toLocaleString()} min</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {summary && summary.total_cases === 0 && !loading && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center">
          <p className="text-amber-800 font-medium">No data in this date range.</p>
          <p className="text-amber-600 text-sm mt-1">
            Upload an Excel file via{' '}
            <Link href="/admin/uploads" className="underline">
              Admin &rarr; Uploads
            </Link>{' '}
            to get started.
          </p>
        </div>
      )}
    </div>
  )
}
