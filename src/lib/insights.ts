import type { CallLogEntry, Patient, Timing } from '../types';

export interface DayScore {
  date: string;
  taken: number;
  total: number;
}

/**
 * One-line, plain-language read on how the patient is doing this week:
 * how regular they've been, whether that's improving, which doses slip,
 * and (from Nurse Vidya's calls) whether discomfort is easing.
 */
export function weeklyCommentary(patient: Patient, days: DayScore[], calls: CallLogEntry[]): string | null {
  const name = patient.name.split(' ')[0];
  const tracked = days.filter((d) => d.total > 0);
  const taken = tracked.reduce((s, d) => s + d.taken, 0);
  const total = tracked.reduce((s, d) => s + d.total, 0);

  const parts: string[] = [];

  if (total > 0) {
    const pct = Math.round((taken / total) * 100);
    const regular =
      pct === 100 ? 'has not missed a single dose' : pct >= 90 ? 'has been very regular' : pct >= 75 ? 'has been mostly regular' : pct >= 50 ? 'is missing quite a few doses' : 'is missing most doses';
    let line = `${name} ${regular} this week – ${taken} of ${total} doses taken (${pct}%)`;

    // Trend: compare the first and second half of the tracked days.
    if (tracked.length >= 4) {
      const half = Math.floor(tracked.length / 2);
      const rate = (ds: DayScore[]) => ds.reduce((s, d) => s + d.taken, 0) / Math.max(1, ds.reduce((s, d) => s + d.total, 0));
      const early = rate(tracked.slice(0, half));
      const late = rate(tracked.slice(-half));
      if (late - early >= 0.1) line += ', and is getting more regular each day';
      else if (early - late >= 0.1) line += ', but has been slipping in the last few days';
    }

    // Which time of day slips most.
    const timingOf = new Map(patient.medicines.map((m) => [m.id, m.timing] as const));
    const missedBy: Partial<Record<Timing, number>> = {};
    for (const r of patient.history ?? []) {
      if (r.status !== 'Missed' || !days.some((d) => d.date === r.date)) continue;
      const t = timingOf.get(r.medicineId);
      if (t) missedBy[t] = (missedBy[t] ?? 0) + 1;
    }
    const worst = (Object.entries(missedBy) as [Timing, number][]).sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] >= 2) line += `; ${worst[0].toLowerCase()} doses are missed most often`;
    parts.push(line + '.');
  }

  // Recovery, from the discomfort reported to Nurse Vidya.
  const reports = calls
    .filter((c) => c.patientId === patient.id && c.wellbeing?.discomfort != null)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((c) => c.wellbeing!.discomfort as number);
  if (reports.length >= 2) {
    const first = reports[0];
    const last = reports[reports.length - 1];
    if (last < first) parts.push(`Discomfort reported to Nurse Vidya has eased from ${first}/10 to ${last}/10 – a good sign of recovery.`);
    else if (last > first) parts.push(`Discomfort reported to Nurse Vidya has risen from ${first}/10 to ${last}/10 – worth mentioning to the doctor.`);
    else parts.push(`Reported discomfort is steady at ${last}/10.`);
  } else if (reports.length === 1) {
    parts.push(`Last reported discomfort: ${reports[0]}/10.`);
  }

  return parts.length ? parts.join(' ') : null;
}
