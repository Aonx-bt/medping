import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Patient } from '../types';
import { addDays, dateKey, formatTime, shortDay } from '../lib/time';
import { CheckIcon, XIcon, ClockIcon } from './Icons';

const barColor = (score: number) => (score === 100 ? '#10b981' : score > 70 ? '#2563eb' : '#f59e0b');

interface DayScore {
  date: string;
  day: string;
  score: number;
  taken: number;
  total: number;
}

export default function ComplianceView({ patient }: { patient: Patient }) {
  const today = dateKey();
  const history = patient.history ?? [];

  const days: DayScore[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    let taken: number;
    let total: number;
    if (date === today) {
      // Doses still pending today haven't been decided yet, so they don't count against the score.
      taken = patient.medicines.filter((m) => m.status === 'Taken').length;
      total = taken + patient.medicines.filter((m) => m.status === 'Missed').length;
    } else {
      const recs = history.filter((r) => r.date === date);
      total = recs.length;
      taken = recs.filter((r) => r.status === 'Taken').length;
    }
    return { date, day: date === today ? 'Today' : shortDay(date), taken, total, score: total ? Math.round((taken / total) * 100) : 0 };
  });

  const tracked = days.filter((d) => d.total > 0);
  const weekTaken = tracked.reduce((s, d) => s + d.taken, 0);
  const weekTotal = tracked.reduce((s, d) => s + d.total, 0);
  const weekScore = weekTotal ? Math.round((weekTaken / weekTotal) * 100) : null;

  type LogItem = { key: string; name: string; dosage: string; date: string; status: 'Taken' | 'Missed' | 'Pending'; detail: string };
  const log: LogItem[] = [
    ...[...patient.medicines]
      .sort((a, b) => b.timeSlot.localeCompare(a.timeSlot))
      .map((m) => ({
        key: `today-${m.id}`,
        name: m.name,
        dosage: m.dosage,
        date: today,
        status: m.status,
        detail:
          m.status === 'Taken' && m.lastTaken
            ? `Taken today at ${new Date(m.lastTaken).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
            : m.status === 'Missed'
              ? 'Dose Missed'
              : `Due today at ${formatTime(m.timeSlot)}`,
      })),
    ...[...history]
      .reverse()
      .slice(0, 30)
      .map((r, i) => ({
        key: `h-${i}-${r.medicineId}-${r.date}`,
        name: r.medicineName,
        dosage: r.dosage,
        date: r.date,
        status: r.status,
        detail:
          r.status === 'Taken' && r.takenAt
            ? `Taken ${new Date(r.takenAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
            : `Dose Missed · ${new Date(r.date + 'T12:00').toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`,
      })),
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-bold uppercase tracking-widest text-blue-600">{patient.name}</p>
        <h1 className="elderly-title text-slate-900">Compliance Stats</h1>
      </div>

      <section className="rounded-[40px] bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="mb-4 flex items-end justify-between px-1">
          <div>
            <h2 className="text-xl font-black text-slate-900">Adherence Score (%)</h2>
            <p className="text-sm font-semibold text-slate-500">Last 7 days</p>
          </div>
          {weekScore !== null && (
            <div className="text-right">
              <p className="text-3xl font-black" style={{ color: barColor(weekScore) }}>{weekScore}%</p>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">weekly</p>
            </div>
          )}
        </div>
        <div className="h-60" role="img" aria-label={`Adherence over the last 7 days: ${days.map((d) => `${d.day} ${d.total ? d.score + '%' : 'no data'}`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={days} margin={{ top: 8, right: 4, bottom: 0, left: -20 }}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#64748b', fontSize: 12, fontWeight: 700 }} />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                content={({ active, payload }) => {
                  const d = active && payload?.[0]?.payload as DayScore | undefined;
                  if (!d) return null;
                  return (
                    <div className="rounded-2xl bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow-lg">
                      {d.day}: {d.total ? `${d.score}% (${d.taken}/${d.total})` : d.date === today ? 'No doses due yet' : 'No doses scheduled'}
                    </div>
                  );
                }}
              />
              <Bar dataKey="score" radius={[10, 10, 4, 4]} maxBarSize={36} minPointSize={6}>
                {days.map((d) => (
                  <Cell key={d.date} fill={d.total ? barColor(d.score) : '#e2e8f0'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs font-bold text-slate-500">
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-emerald-500" /> 100%</span>
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-blue-600" /> Over 70%</span>
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-amber-500" /> 70% or less</span>
        </div>
      </section>

      <section>
        <h2 className="mb-3 px-1 text-2xl font-black text-slate-900">History Log</h2>
        {log.length === 0 ? (
          <p className="rounded-[32px] bg-white p-6 text-center text-base font-semibold text-slate-500 ring-1 ring-slate-200">
            No doses recorded yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {log.map((item) => (
              <li key={item.key} className="flex items-center gap-3 rounded-3xl bg-white p-4 ring-1 ring-slate-200">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    item.status === 'Taken'
                      ? 'bg-emerald-100 text-emerald-600'
                      : item.status === 'Missed'
                        ? 'bg-rose-100 text-rose-600'
                        : 'bg-amber-100 text-amber-600'
                  }`}
                >
                  {item.status === 'Taken' ? <CheckIcon size={22} /> : item.status === 'Missed' ? <XIcon size={22} /> : <ClockIcon size={22} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-black text-slate-900">
                    {item.name} <span className="font-semibold text-slate-400">{item.dosage}</span>
                  </p>
                  <p className={`text-sm font-bold ${item.status === 'Missed' ? 'text-rose-600' : 'text-slate-500'}`}>{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
