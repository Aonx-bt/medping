import type { Timing } from '../types';

export const DEFAULT_TIMES: Record<Timing, string> = {
  Morning: '08:00',
  Afternoon: '14:00',
  Night: '20:00',
};

export const TIMING_EMOJI: Record<Timing, string> = {
  Morning: '☀️',
  Afternoon: '🌤️',
  Night: '🌙',
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as `YYYY-MM-DD`. */
export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + days));
}

export function nowHHmm(d: Date = new Date()): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function timingFromTime(hhmm: string): Timing {
  const h = Math.floor(minutesOf(hhmm) / 60);
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Night';
}

/** `21:00` → `9:00 PM` */
export function formatTime(hhmm: string): string {
  const total = minutesOf(hhmm);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${pad(m)} ${suffix}`;
}

export function shortDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
}

export function daysLeft(duration: string, startDate: string | undefined, today = dateKey()): number | null {
  const match = /(\d+)/.exec(duration);
  if (!match || /ongoing/i.test(duration) || !startDate) return null;
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const [y2, m2, d2] = today.split('-').map(Number);
  const elapsed = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
  return Math.max(0, Number(match[1]) - elapsed);
}

export function relativeTime(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
