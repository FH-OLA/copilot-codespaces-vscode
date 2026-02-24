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

// Mirrors the /api/metrics/summary response shape
interface MetricsSummary {
  totals: {
    total_cases:            number
    unique_colleagues:      number
    total_weighted_minutes: number
    total_weighted_hours:   number
  }
  weighted_minutes_by_colleague: Array<{ id: string; name: string; weighted_minutes: number }>
  by_category: Array<{ category: string; cases: number; weighted_minutes: number }>
  unmapped_aht_count: number
  daily_trend: Array<{ date: string; cases: number; weighted_minutes: number }>
}

export default function HomePage() {
  const [range, setRange]     = useState(defaultDateRange)
  const [data, setData]       = useState<MetricsSummary | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/metrics/summary?from=${range.from}&to=${range.to}`)
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
    }
  }, [range.from, range.to])

  useEffect(() => { fetchData() }, [fetchData])

  const trend         = data?.daily_trend ?? []
  const activeDays    = trend.filter((d) => d.cases > 0).length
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

      {/* Stat cards */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 bg-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Total Cases"
            value={data.totals.total_cases}
            subtitle={`${range.from} to ${range.to}`}
            accent="blue"
          />
          <StatCard
            title="Weighted Hours"
            value={data.totals.total_weighted_hours.toLocaleString()}
            subtitle="Based on AHT targets"
            accent="green"
          />
          <StatCard
            title="Weighted Minutes"
            value={data.totals.total_weighted_minutes.toLocaleString()}
            accent="purple"
          />
          <StatCard
            title="Avg Daily Cases"
            value={avgDailyCases}
            subtitle="Active days only"
            accent="amber"
          />
        </div>
      ) : null}

      {/* AHT unmapped warning */}
      {data && data.unmapped_aht_count > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 text-sm text-amber-800 flex items-center gap-2">
          <span className="font-semibold">{data.unmapped_aht_count}</span>
          {data.unmapped_aht_count !== 1 ? ' cases' : ' case'} used the fallback AHT
          (no matching target found).{' '}
          <Link href="/admin/aht" className="underline font-medium">
            Configure AHT targets →
          </Link>
        </div>
      )}

      {/* Daily trend chart */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <h2 className="text-lg font-semibold text-slate-800 mb-4">
          Daily Case Trend ({range.from} → {range.to})
        </h2>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={trend} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="casesGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#3b82f6" stopOpacity={0.25} />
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
              formatter={(value, name) => [value, name === 'cases' ? 'Cases' : 'Weighted Min']}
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
        {data && data.by_category.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">By Category</h2>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={data.by_category.slice(0, 10)}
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
                <Tooltip
                  formatter={(v, n) => [
                    v,
                    n === 'weighted_minutes' ? 'Weighted Min' : 'Cases',
                  ]}
                />
                <Legend />
                <Bar
                  dataKey="weighted_minutes"
                  name="Weighted Min"
                  fill="#8b5cf6"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Top colleagues */}
        {data && data.weighted_minutes_by_colleague.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">Top 10 Colleagues</h2>
            <div className="space-y-2">
              {data.weighted_minutes_by_colleague.slice(0, 10).map((c, i) => {
                const max = data.weighted_minutes_by_colleague[0].weighted_minutes
                const pct = max > 0 ? Math.round((c.weighted_minutes / max) * 100) : 0
                return (
                  <div key={c.name}>
                    <div className="flex justify-between text-sm mb-0.5">
                      <Link
                        href={`/people/${c.id}`}
                        className="font-medium text-blue-600 hover:underline truncate max-w-[60%]"
                      >
                        {i + 1}. {c.name}
                      </Link>
                      <span className="text-slate-500 text-xs">
                        {c.weighted_minutes.toLocaleString()} min
                      </span>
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

      {data && data.totals.total_cases === 0 && !loading && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center">
          <p className="text-amber-800 font-medium">No data in this date range.</p>
          <p className="text-amber-600 text-sm mt-1">
            Upload an Excel file via{' '}
            <Link href="/admin/uploads" className="underline">Admin → Uploads</Link>
            {' '}to get started.
          </p>
        </div>
      )}
    </div>
  )
}
