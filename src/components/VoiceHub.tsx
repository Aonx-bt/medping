import { useEffect, useRef, useState } from 'react';
import type { CallLogEntry, CallStatus, Medicine, Patient } from '../types';
import { VoiceAgentService } from '../services/voiceAgentService';
import { formatTime, relativeTime } from '../lib/time';
import { AlertIcon, CheckIcon, ExternalIcon, GlobeIcon, PhoneIcon, RefreshIcon, XIcon } from './Icons';

interface Props {
  patient: Patient;
  callHistory: CallLogEntry[];
  onGetCall: (phone: string, medicine: Medicine) => Promise<{ callId: string }>;
  onRefreshCall: (callId: string) => Promise<CallStatus>;
  onOpenAgent: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  completed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-rose-100 text-rose-700',
  'no-answer': 'bg-rose-100 text-rose-700',
  busy: 'bg-rose-100 text-rose-700',
};

interface Outcome {
  summary: string;
  confirmed: boolean;
  status: string;
  medicineName: string;
}

/** The medicine a manual call is about: the next pending dose, else the first scheduled one. */
function pickMedicine(patient: Patient): Medicine | undefined {
  const sorted = [...patient.medicines].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  return sorted.find((m) => m.status === 'Pending') ?? sorted[0];
}

export default function VoiceHub({ patient, callHistory, onGetCall, onRefreshCall, onOpenAgent }: Props) {
  const [phone, setPhone] = useState(patient.phone.replace(/^\+/, ''));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; unverified: boolean } | null>(null);
  const [watching, setWatching] = useState<{ callId: string; medicineName: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const refreshRef = useRef(onRefreshCall);
  refreshRef.current = onRefreshCall;

  const medicine = pickMedicine(patient);
  const log = callHistory.filter((c) => c.patientId === patient.id).slice(0, 5);
  const digits = phone.replace(/\D/g, '');

  // Post-call outcome: poll every 5 s while a call placed from here is active.
  useEffect(() => {
    if (!watching) return;
    let stopped = false;
    const tick = async () => {
      try {
        const s = await refreshRef.current(watching.callId);
        if (stopped || !s.completed) return;
        setOutcome({
          summary: s.summary ?? (s.status === 'completed' ? 'The call finished, but no summary was produced.' : `The call ended: ${s.status}.`),
          confirmed: s.confirmed,
          status: s.status,
          medicineName: watching.medicineName,
        });
        setWatching(null);
      } catch {
        /* transient – try again on the next tick */
      }
    };
    const id = setInterval(tick, 5000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [watching]);

  const getCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medicine || digits.length < 8 || submitting) return;
    setSubmitting(true);
    setError(null);
    setOutcome(null);
    try {
      const { callId } = await onGetCall(`+${digits}`, medicine);
      setWatching({ callId, medicineName: medicine.name });
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'The call could not be placed.',
        unverified: VoiceAgentService.isUnverifiedNumberError(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const refresh = async (callId: string) => {
    setRefreshing(callId);
    try {
      await onRefreshCall(callId);
    } catch {
      /* status stays as-is */
    } finally {
      setRefreshing(null);
    }
  };

  return (
    <div className="space-y-6 pb-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-blue-600">Voice Hub</p>
          <h1 className="elderly-title text-slate-900">Schedule a reminder</h1>
        </div>
        <span className="mt-2 inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-700 ring-1 ring-emerald-200">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          Agent active
        </span>
      </div>

      {/* Trigger card */}
      <form onSubmit={getCall} className="rounded-[40px] bg-slate-900 p-6 text-white shadow-xl">
        <label htmlFor="phone" className="block text-2xl font-black">Enter your phone number</label>
        <p className="mt-1 text-base font-medium text-slate-400">
          {medicine ? (
            <>
              MedPing will call and ask about <span className="font-bold text-white">{medicine.name} {medicine.dosage}</span> ({formatTime(medicine.timeSlot)}).
            </>
          ) : (
            'Add a medicine first so the agent knows what to remind about.'
          )}
        </p>
        <div className="mt-5 flex items-center rounded-2xl bg-white/10 ring-1 ring-white/15 focus-within:ring-2 focus-within:ring-blue-400">
          <span className="pl-5 text-2xl font-black text-slate-400">+</span>
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d\s-]/g, ''))}
            placeholder="91 98765 43210"
            className="min-w-0 flex-1 bg-transparent px-2 py-4 text-2xl font-black tracking-wide text-white outline-none placeholder:text-slate-600"
          />
        </div>
        <p className="mt-2 text-sm font-medium text-slate-500">Include the country code, e.g. 91 for India or 1 for the US.</p>
        <button
          type="submit"
          disabled={!medicine || digits.length < 8 || submitting}
          className="mt-5 flex w-full items-center justify-center gap-3 rounded-2xl bg-blue-600 py-5 text-xl font-black shadow-lg shadow-blue-600/30 transition hover:bg-blue-500 disabled:opacity-40"
        >
          {submitting ? <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-white/30 border-t-white" /> : <PhoneIcon size={24} />}
          {submitting ? 'Placing call…' : 'Get call'}
        </button>
        {watching && (
          <p className="mt-4 flex items-center justify-center gap-2 text-base font-bold text-blue-300" aria-live="polite">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-blue-400" /> Call in progress – your phone should ring shortly
          </p>
        )}
        <button
          type="button"
          onClick={onOpenAgent}
          disabled={!medicine}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-base font-bold text-slate-300 ring-1 ring-white/15 transition hover:bg-white/5 disabled:opacity-40"
        >
          <GlobeIcon size={18} /> No phone? Talk to Vaidya in your browser
        </button>
      </form>

      {/* Errors */}
      {error?.unverified ? (
        <section role="alert" className="animate-slide-up rounded-[32px] border border-amber-200 bg-amber-50 p-5">
          <div className="flex gap-3">
            <AlertIcon size={26} className="shrink-0 text-amber-500" />
            <div className="min-w-0 space-y-2">
              <p className="text-lg font-black text-amber-900">Verification Required</p>
              <p className="text-base font-medium text-amber-800">
                This demo's voice agent runs on a Bolna trial account, which can only call phone numbers whitelisted on the
                platform. <strong className="whitespace-nowrap">+{digits}</strong> isn't on that list yet.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={onOpenAgent}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-black text-white hover:bg-blue-700"
                >
                  <GlobeIcon size={16} /> Talk to Vaidya in your browser
                </button>
                <a
                  href="https://platform.bolna.ai/verified-phone-numbers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-white px-4 py-2.5 text-sm font-black text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                >
                  Verified numbers <ExternalIcon size={16} />
                </a>
              </div>
            </div>
          </div>
        </section>
      ) : (
        error && (
          <p role="alert" className="rounded-3xl bg-rose-50 p-4 text-base font-semibold text-rose-700 ring-1 ring-rose-200">
            {error.message}
          </p>
        )
      )}

      {/* Activity log */}
      <section>
        <h2 className="mb-3 px-1 text-2xl font-black text-slate-900">Local Activity Log</h2>
        {log.length === 0 ? (
          <p className="rounded-[32px] bg-white p-6 text-center text-base font-semibold text-slate-500 ring-1 ring-slate-200">
            No reminder calls yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {log.map((c) => (
              <li key={c.id} className="flex items-center gap-3 rounded-3xl bg-white p-4 ring-1 ring-slate-200">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    c.confirmed ? 'bg-emerald-100 text-emerald-600' : c.error ? 'bg-rose-100 text-rose-600' : 'bg-blue-100 text-blue-600'
                  }`}
                >
                  {c.mode === 'browser' ? <GlobeIcon size={20} /> : <PhoneIcon size={20} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-black text-slate-900">
                    {c.medicineName}
                    <span className="font-semibold text-slate-400"> · {c.mode === 'browser' ? 'Vaidya · browser' : c.phone}</span>
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-slate-500">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[c.status] ?? 'bg-slate-100 text-slate-600'}`}>
                      {c.confirmed ? 'confirmed' : c.status}
                    </span>
                    {c.trigger === 'auto' && <span>auto</span>}
                    <span>{relativeTime(c.createdAt)}</span>
                  </p>
                  {(c.summary || c.error) && <p className="mt-1 line-clamp-2 text-sm font-medium text-slate-500">{c.summary ?? c.error}</p>}
                  {c.wellbeing && (c.wellbeing.discomfort !== null || c.wellbeing.sideEffects.length > 0) && (
                    <p className="mt-1 flex flex-wrap gap-1.5 text-xs font-bold">
                      {c.wellbeing.discomfort !== null && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Discomfort {c.wellbeing.discomfort}/10</span>
                      )}
                      {c.wellbeing.sideEffects.map((s) => (
                        <span key={s} className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-600">{s}</span>
                      ))}
                    </p>
                  )}
                </div>
                {c.callId && c.mode === 'phone' && (
                  <button
                    onClick={() => void refresh(c.callId!)}
                    aria-label="Refresh call status"
                    className="shrink-0 rounded-2xl p-3 text-slate-400 transition hover:bg-slate-100 hover:text-blue-600"
                  >
                    <RefreshIcon size={20} className={refreshing === c.callId ? 'animate-spin' : ''} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Post-call outcome */}
      {outcome && (
        <div className="fixed inset-x-0 bottom-28 z-40 mx-auto w-full max-w-lg px-4">
          <section className="animate-slide-up rounded-[32px] bg-white p-5 shadow-2xl ring-1 ring-slate-200" aria-live="polite">
            <div className="flex items-start gap-3">
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  outcome.confirmed ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'
                }`}
              >
                {outcome.confirmed ? <CheckIcon size={24} /> : <AlertIcon size={24} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold uppercase tracking-widest text-slate-400">Call Outcome</p>
                <p className="text-lg font-black text-slate-900">
                  {outcome.confirmed ? `${outcome.medicineName} marked as taken` : `${outcome.medicineName} still pending`}
                </p>
                <p className="mt-1 text-base font-medium text-slate-600">{outcome.summary}</p>
              </div>
            </div>
            <button
              onClick={() => setOutcome(null)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-100 py-3 text-base font-black text-slate-600 hover:bg-slate-200"
            >
              <XIcon size={18} /> Dismiss
            </button>
          </section>
        </div>
      )}

    </div>
  );
}
