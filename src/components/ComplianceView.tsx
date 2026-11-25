import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CallLogEntry, Patient } from '../types';
import { weeklyCommentary } from '../lib/insights';
import { addDays, dateKey, formatTime, shortDay } from '../lib/time';
import { ChartIcon } from './Icons';
import { Callout, PageHeader, Properties, Property, SectionTitle, Tag, type TagColor } from './ui';

// Notion tag colours: green = every dose, blue = most, orange = needs attention.
const barColor = (score: number) => (score === 100 ? '#448361' : score > 70 ? '#337ea9' : '#d9730d');
const scoreTag = (score: number): TagColor => (score === 100 ? 'green' : score > 70 ? 'blue' : 'orange');
const STATUS: Record<'Taken' | 'Missed' | 'Pending', { color: TagColor; emoji: string }> = {
  Taken: { color: 'green', emoji: '✅' },
  Missed: { color: 'red', emoji: '❌' },
  Pending: { color: 'orange', emoji: '⏳' },
};

interface DayScore {
  date: string;
  day: string;
  score: number;
  taken: number;
  total: number;
}

export default function ComplianceView({ patient, callHistory }: { patient: Patient; callHistory: CallLogEntry[] }) {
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
  const commentary = weeklyCommentary(patient, days, callHistory);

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
    <div>
      <PageHeader icon="📊" title="Weekly stats" subtitle={`${patient.name} · last 7 days`} />

      <Properties>
        <Property icon={<ChartIcon size={17} />} label="Weekly score">
          {weekScore === null ? <span className="text-ink-3">No data yet</span> : <Tag color={scoreTag(weekScore)}>{weekScore}% adherence</Tag>}
        </Property>
      </Properties>

      {commentary && (
        <Callout icon="📝" color="blue" className="mt-5">
          {commentary}
        </Callout>
      )}

      <SectionTitle>Adherence score (%)</SectionTitle>
      <div className="rounded-md border border-line p-3 pt-4">
        <div
          className="h-60"
          role="img"
          aria-label={`Adherence over the last 7 days: ${days.map((d) => `${d.day} ${d.total ? d.score + '%' : 'no data'}`).join(', ')}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={days} margin={{ top: 8, right: 4, bottom: 0, left: -20 }}>
              <CartesianGrid vertical={false} stroke="#e9e9e7" />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#787774', fontSize: 13 }} />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} tick={{ fill: '#9b9a97', fontSize: 12 }} />
              <Tooltip
                cursor={{ fill: '#f7f6f3' }}
                content={({ active, payload }) => {
                  const d = active && (payload?.[0]?.payload as DayScore | undefined);
                  if (!d) return null;
                  return (
                    <div className="rounded-md border border-line bg-white px-3 py-2 text-[14px] text-ink shadow-lg">
                      {d.day}: {d.total ? `${d.score}% (${d.taken}/${d.total})` : d.date === today ? 'No doses due yet' : 'No doses scheduled'}
                    </div>
                  );
                }}
              />
              <Bar dataKey="score" radius={[4, 4, 0, 0]} maxBarSize={34} minPointSize={6} animationDuration={450}>
                {days.map((d) => (
                  <Cell key={d.date} fill={d.total ? barColor(d.score) : '#e9e9e7'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Tag color="green">100%</Tag>
          <Tag color="blue">Over 70%</Tag>
          <Tag color="orange">70% or less</Tag>
        </div>
      </div>

      <SectionTitle>Logs</SectionTitle>
      {log.length === 0 ? (
        <p className="elderly-text text-ink-2">No doses recorded yet.</p>
      ) : (
        <ul className="border-t border-line">
          {log.map((item) => (
            <li key={item.key} className="flex items-center gap-3 border-b border-line px-2 py-3">
              <span className="w-7 shrink-0 text-center text-[18px]" aria-hidden="true">
                {STATUS[item.status].emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[18px] font-semibold text-ink">
                  {item.name} <span className="font-normal text-ink-2">{item.dosage}</span>
                </p>
                <p className="text-[15px] text-ink-2">{item.detail}</p>
              </div>
              <Tag color={STATUS[item.status].color}>{item.status}</Tag>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
