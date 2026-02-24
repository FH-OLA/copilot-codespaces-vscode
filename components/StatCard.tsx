interface StatCardProps {
  title: string
  value: string | number
  subtitle?: string
  accent?: 'blue' | 'green' | 'purple' | 'amber'
}

const accentMap = {
  blue: 'border-blue-500 bg-blue-50',
  green: 'border-green-500 bg-green-50',
  purple: 'border-purple-500 bg-purple-50',
  amber: 'border-amber-500 bg-amber-50',
}

const valueMap = {
  blue: 'text-blue-700',
  green: 'text-green-700',
  purple: 'text-purple-700',
  amber: 'text-amber-700',
}

export default function StatCard({
  title,
  value,
  subtitle,
  accent = 'blue',
}: StatCardProps) {
  return (
    <div
      className={`rounded-xl border-l-4 p-5 shadow-sm ${accentMap[accent]}`}
    >
      <p className="text-sm font-medium text-slate-500 uppercase tracking-wide">{title}</p>
      <p className={`mt-1 text-3xl font-bold ${valueMap[accent]}`}>
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
      {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
    </div>
  )
}
