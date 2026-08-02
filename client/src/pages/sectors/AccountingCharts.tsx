import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, BarChart, Bar } from 'recharts';

interface MonthlyData {
  month: string;
  revenue: number;
  expenses: number;
}

interface Props {
  data: MonthlyData[];
}

const MONTHS_AR: Record<string, string> = {
  '01': 'يناير', '02': 'فبراير', '03': 'مارس', '04': 'أبريل',
  '05': 'مايو', '06': 'يونيو', '07': 'يوليو', '08': 'أغسطس',
  '09': 'سبتمبر', '10': 'أكتوبر', '11': 'نوفمبر', '12': 'ديسمبر',
};

function formatMonth(m: string) {
  const [, month] = m.split('-');
  return MONTHS_AR[month] ?? m;
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border rounded-xl shadow-lg p-3 text-sm" dir="rtl">
      <p className="font-bold text-gray-700 mb-2">{formatMonth(label)}</p>
      {payload.map((p: any) => (
        <p key={p.name} style={{ color: p.color }} className="font-medium">
          {p.name === 'revenue' ? 'الإيرادات' : 'المصروفات'}: {Number(p.value).toLocaleString('ar-SA')} ر.س
        </p>
      ))}
      <p className="text-gray-500 mt-1 border-t pt-1">
        صافي: {((payload[0]?.value ?? 0) - (payload[1]?.value ?? 0)).toLocaleString('ar-SA')} ر.س
      </p>
    </div>
  );
};

export function RevenueExpenseChart({ data }: Props) {
  const chartData = data.map(d => ({ ...d, month: formatMonth(d.month) }));
  return (
    <div className="bg-white rounded-xl border p-4">
      <h3 className="font-bold text-gray-800 text-sm mb-4">الإيرادات مقابل المصروفات (6 أشهر)</h3>
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="colorExpenses" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#9ca3af' }} />
          <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickFormatter={v => v >= 1000 ? `${(v/1000).toFixed(0)}k` : String(v)} />
          <Tooltip content={<CustomTooltip />} />
          <Legend formatter={(v) => v === 'revenue' ? 'الإيرادات' : 'المصروفات'} />
          <Area type="monotone" dataKey="revenue" stroke="#22c55e" strokeWidth={2} fill="url(#colorRevenue)" />
          <Area type="monotone" dataKey="expenses" stroke="#ef4444" strokeWidth={2} fill="url(#colorExpenses)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetProfitChart({ data }: Props) {
  const chartData = data.map(d => ({
    month: formatMonth(d.month),
    profit: d.revenue - d.expenses,
  }));
  return (
    <div className="bg-white rounded-xl border p-4">
      <h3 className="font-bold text-gray-800 text-sm mb-4">صافي الربح الشهري</h3>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#9ca3af' }} />
          <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickFormatter={v => v >= 1000 ? `${(v/1000).toFixed(0)}k` : String(v)} />
          <Tooltip formatter={(v: number) => [`${Number(v).toLocaleString('ar-SA')} ر.س`, 'صافي الربح']} />
          <Bar dataKey="profit" fill="#3b82f6" radius={[4, 4, 0, 0]}
            label={{ position: 'top', fontSize: 9, fill: '#6b7280', formatter: (v: number) => v >= 1000 ? `${(v/1000).toFixed(0)}k` : v }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
