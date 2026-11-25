import { useState } from 'react';
import type { CallLogEntry, CallStatus, Patient } from '../types';
import { relativeTime } from '../lib/time';
import { ChevronRightIcon, RefreshIcon } from './Icons';
import { Button, Callout, PageHeader, Tag, type TagColor } from './ui';

interface Props {
  patient: Patient;
  callHistory: CallLogEntry[];
  onRefreshCall: (callId: string) => Promise<CallStatus>;
  onOpenAgent: () => void;
}

function outcome(c: CallLogEntry): { label: string; color: TagColor } {
  if (c.confirmed) return { label: 'Dose taken', color: 'green' };
  if (c.status === 'unverified') return { label: 'Number not verified', color: 'yellow' };
  if (c.error || ['failed', 'no-answer', 'busy', 'canceled', 'error'].includes(c.status)) return { label: 'Call failed', color: 'red' };
  if (c.status === 'completed') return { label: 'Not confirmed', color: 'orange' };
  return { label: 'In progress', color: 'blue' };
}

export default function CallHistory({ patient, callHistory, onRefreshCall, onOpenAgent }: Props) {
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const calls = callHistory.filter((c) => c.patientId === patient.id);

  const refresh = async (callId: string) => {
    setRefreshing(callId);
    try {
      await onRefreshCall(callId);
    } catch {
      /* keep the last known status */
    } finally {
      setRefreshing(null);
    }
  };

  return (
    <div>
      <PageHeader icon="📞" title="Call history" subtitle={`Reminder calls with ${patient.name}`} />

      {calls.length === 0 ? (
        <Callout icon="💬" className="mt-7">
          <p>No calls yet. Talk to Nurse Vidya and the conversation will appear here.</p>
          <Button size="sm" className="mt-2" onClick={onOpenAgent}>
            👩‍⚕️ Talk to Nurse Vidya
          </Button>
        </Callout>
      ) : (
        <ul className="mt-7 border-t border-line">
          {calls.map((c) => {
            const o = outcome(c);
            const w = c.wellbeing;
            const when = new Date(c.createdAt);
            return (
              <li key={c.id} className="border-b border-line">
                <details className="group">
                  <summary className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 py-3 transition-colors hover:bg-hover">
                    <ChevronRightIcon size={18} className="toggle-caret shrink-0 text-ink-3 transition-transform" />
                    <span className="w-8 shrink-0 text-center text-[22px]" aria-hidden="true">
                      {c.mode === 'browser' ? '👩‍⚕️' : '📱'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[18px] font-semibold text-ink">{c.medicineName}</span>
                      <span className="block text-[15px] text-ink-2">
                        {c.mode === 'browser' ? 'Nurse Vidya' : 'Phone'} · {relativeTime(c.createdAt)}
                        {c.trigger === 'auto' && ' · automatic'}
                      </span>
                    </span>
                    <Tag color={o.color}>{o.label}</Tag>
                  </summary>

                  <div className="space-y-3 pb-4 pl-[3.6rem] pr-1">
                    {(c.summary || c.error) && <p className="elderly-text text-ink">{c.summary ?? c.error}</p>}
                    <dl className="grid grid-cols-[7.5rem_1fr] gap-x-2 gap-y-1.5 text-[16px]">
                      <dt className="text-ink-2">When</dt>
                      <dd className="text-ink">
                        {when.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      </dd>
                      {c.phone && (
                        <>
                          <dt className="text-ink-2">Number</dt>
                          <dd className="text-ink">{c.phone}</dd>
                        </>
                      )}
                      {w && (
                        <>
                          <dt className="text-ink-2">Feeling</dt>
                          <dd className="text-ink first-letter:uppercase">{w.feeling || '—'}</dd>
                          <dt className="text-ink-2">Side effects</dt>
                          <dd className="flex flex-wrap gap-1.5">
                            {w.sideEffects.length ? w.sideEffects.map((s) => <Tag key={s} color="red">{s}</Tag>) : <span className="text-ink">None</span>}
                          </dd>
                          <dt className="text-ink-2">Discomfort</dt>
                          <dd>
                            {w.discomfort === null ? (
                              '—'
                            ) : (
                              <Tag color={w.discomfort >= 7 ? 'red' : w.discomfort >= 4 ? 'orange' : 'green'}>{w.discomfort} / 10</Tag>
                            )}
                          </dd>
                          {w.language && (
                            <>
                              <dt className="text-ink-2">Language</dt>
                              <dd className="text-ink">{w.language}</dd>
                            </>
                          )}
                          {w.followUpNeeded && (
                            <>
                              <dt className="text-ink-2">Follow-up</dt>
                              <dd>
                                <Tag color="orange">Needed</Tag>
                              </dd>
                            </>
                          )}
                        </>
                      )}
                    </dl>
                    {c.callId && c.mode === 'phone' && (
                      <Button variant="secondary" size="sm" onClick={() => void refresh(c.callId!)}>
                        <RefreshIcon size={15} className={refreshing === c.callId ? 'animate-spin' : ''} /> Refresh status
                      </Button>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
