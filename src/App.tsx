import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveView, CallLogEntry, CallStatus, Medicine, Patient } from './types';
import { loadCallHistory, loadPatients, rolloverPatient, saveCallHistory, savePatients, uid } from './lib/storage';
import { dateKey, minutesOf } from './lib/time';
import { VoiceAgentService } from './services/voiceAgentService';
import { ApiError } from './services/http';
import ProfilePicker from './components/ProfilePicker';
import Dashboard from './components/Dashboard';
import Scheduler, { type MedicineDraft } from './components/Scheduler';
import VoiceHub from './components/VoiceHub';
import VoiceAgent from './components/VoiceAgent';
import type { CallOutcome } from './services/vaidyaAgentService';
import { ChartIcon, HomeIcon, PillIcon, PlusIcon } from './components/Icons';

// Recharts is large; load the Stats view only when it's opened.
const ComplianceView = lazy(() => import('./components/ComplianceView'));

const ENGINE_INTERVAL_MS = 60_000;
const POLLER_INTERVAL_MS = 15_000;
const RETRY_INTERVAL_MS = 600_000; // 10 minutes between reminder calls
const MAX_RETRIES = 3; // after the first call
/** The engine ticks once a minute; allow a small window so a delayed tick never skips a dose. */
const FIRST_CALL_WINDOW_MIN = 5;

type MedUpdate = Partial<Medicine> | ((m: Medicine) => Medicine);

export default function App() {
  const [patients, setPatients] = useState<Patient[]>(loadPatients);
  const [callHistory, setCallHistory] = useState<CallLogEntry[]>(loadCallHistory);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<ActiveView>('PROFILES');
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);

  useEffect(() => savePatients(patients), [patients]);
  useEffect(() => saveCallHistory(callHistory), [callHistory]);

  // Background loops read the latest state through refs instead of restarting every render.
  const patientsRef = useRef(patients);
  patientsRef.current = patients;
  const inFlight = useRef(new Set<string>());
  const polling = useRef(new Set<string>());

  const activePatient = patients.find((p) => p.id === activeId) ?? null;

  useEffect(() => {
    if (view !== 'PROFILES' && !activePatient) setView('PROFILES');
  }, [view, activePatient]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  /* ---------------------------- state helpers ---------------------------- */

  const updatePatient = useCallback((pid: string, patch: Partial<Patient>) => {
    setPatients((prev) => prev.map((p) => (p.id === pid ? { ...p, ...patch } : p)));
  }, []);

  const updateMedicine = useCallback((pid: string, mid: string, update: MedUpdate) => {
    setPatients((prev) =>
      prev.map((p) =>
        p.id !== pid
          ? p
          : {
              ...p,
              medicines: p.medicines.map((m) => (m.id !== mid ? m : typeof update === 'function' ? update(m) : { ...m, ...update })),
            },
      ),
    );
  }, []);

  const addLog = useCallback((entry: Omit<CallLogEntry, 'id' | 'createdAt'>) => {
    setCallHistory((prev) => [{ ...entry, id: uid('log'), createdAt: Date.now() }, ...prev].slice(0, 20));
  }, []);

  /** Applies a Bolna call status to the call log and, once the call has ended, to the medicine. */
  const applyCallOutcome = useCallback((callId: string, s: CallStatus) => {
    setCallHistory((prev) =>
      prev.map((e) => (e.callId === callId ? { ...e, status: s.status, confirmed: s.confirmed, summary: s.summary ?? e.summary } : e)),
    );
    if (!s.completed) return;
    setPatients((prev) =>
      prev.map((p) =>
        p.medicines.some((m) => m.activeCallId === callId)
          ? {
              ...p,
              medicines: p.medicines.map((m) =>
                m.activeCallId !== callId
                  ? m
                  : s.confirmed
                    ? { ...m, status: 'Taken', lastTaken: new Date().toISOString(), activeCallId: null }
                    : { ...m, activeCallId: null },
              ),
            }
          : p,
      ),
    );
  }, []);

  /** Clears a call that Bolna no longer knows about so the UI doesn't show "Calling..." forever. */
  const dropCall = useCallback((callId: string) => {
    setPatients((prev) =>
      prev.map((p) =>
        p.medicines.some((m) => m.activeCallId === callId)
          ? { ...p, medicines: p.medicines.map((m) => (m.activeCallId === callId ? { ...m, activeCallId: null } : m)) }
          : p,
      ),
    );
  }, []);

  const refreshCall = useCallback(
    async (callId: string) => {
      try {
        const s = await VoiceAgentService.getCallStatus(callId);
        applyCallOutcome(callId, s);
        return s;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) dropCall(callId);
        throw err;
      }
    },
    [applyCallOutcome, dropCall],
  );

  /** Places a Bolna reminder call for one medicine and records it everywhere. */
  const placeCall = useCallback(
    async (patient: Patient, med: Medicine, phone: string, trigger: 'auto' | 'manual') => {
      const formatted = VoiceAgentService.formatPhoneNumber(phone);
      const countAttempt = (m: Medicine): Medicine =>
        trigger === 'auto' ? { ...m, remindersSent: (m.remindersSent ?? 0) + 1, lastReminderSent: Date.now() } : m;

      inFlight.current.add(med.id);
      try {
        const { callId, status } = await VoiceAgentService.triggerReminderCall(med, formatted, patient.name);
        updateMedicine(patient.id, med.id, (m) => ({ ...countAttempt(m), activeCallId: callId }));
        updatePatient(patient.id, { phone: formatted, lastUnverifiedPhone: null });
        addLog({ callId, mode: 'phone', trigger, patientId: patient.id, patientName: patient.name, medicineId: med.id, medicineName: med.name, phone: formatted, status });
        return { callId };
      } catch (err) {
        // Count failed automatic attempts too, so a failing number is retried every 10 min, not every minute.
        updateMedicine(patient.id, med.id, countAttempt);
        const unverified = VoiceAgentService.isUnverifiedNumberError(err);
        updatePatient(patient.id, { phone: formatted, ...(unverified ? { lastUnverifiedPhone: formatted } : {}) });
        addLog({
          callId: null,
          mode: 'phone',
          trigger,
          patientId: patient.id,
          patientName: patient.name,
          medicineId: med.id,
          medicineName: med.name,
          phone: formatted,
          status: unverified ? 'unverified' : 'failed',
          error: err instanceof Error ? err.message : 'Call failed',
        });
        throw err;
      } finally {
        inFlight.current.delete(med.id);
      }
    },
    [addLog, updateMedicine, updatePatient],
  );

  /* ------------------------- automation loop ------------------------- */

  // Compliance Engine: every 60 s, call patients whose dose is due.
  useEffect(() => {
    const tick = () => {
      const today = dateKey();
      setPatients((prev) => {
        const next = prev.map((p) => rolloverPatient(p, today));
        return next.some((p, i) => p !== prev[i]) ? next : prev;
      });

      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      for (const p of patientsRef.current) {
        if (!p.phone) continue;
        for (const m of p.medicines) {
          if (m.statusDate !== today || m.status !== 'Pending' || m.activeCallId || inFlight.current.has(m.id)) continue;
          const sent = m.remindersSent ?? 0;
          const slot = minutesOf(m.timeSlot);
          const due =
            sent === 0
              ? nowMin >= slot && nowMin - slot < FIRST_CALL_WINDOW_MIN
              : sent <= MAX_RETRIES && Date.now() - (m.lastReminderSent ?? 0) >= RETRY_INTERVAL_MS;
          if (due) placeCall(p, m, p.phone, 'auto').catch(() => {});
        }
      }
    };
    tick();
    const id = setInterval(tick, ENGINE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [placeCall]);

  // Call Outcome Poller: every 15 s, check calls in progress and close the loop.
  useEffect(() => {
    const tick = () => {
      for (const p of patientsRef.current) {
        for (const m of p.medicines) {
          const callId = m.activeCallId;
          if (!callId || polling.current.has(callId)) continue;
          polling.current.add(callId);
          refreshCall(callId)
            .catch(() => {})
            .finally(() => polling.current.delete(callId));
        }
      }
    };
    const id = setInterval(tick, POLLER_INTERVAL_MS);
    return () => clearInterval(id);
  }, [refreshCall]);

  /* ---------------------------- view actions ---------------------------- */

  const addPatient = (name: string) => {
    const p: Patient = { id: uid('pat'), name, phone: '', medicines: [], lastUnverifiedPhone: null, history: [] };
    setPatients((prev) => [...prev, p]);
  };

  const deletePatient = (id: string) => {
    setPatients((prev) => prev.filter((p) => p.id !== id));
    if (activeId === id) setActiveId(null);
  };

  const newMedicine = (draft: MedicineDraft): Medicine => {
    const today = dateKey();
    return { ...draft, id: uid('med'), status: 'Pending', remindersSent: 0, activeCallId: null, startDate: today, statusDate: today };
  };

  const saveMedicine = (draft: MedicineDraft, id?: string) => {
    if (!activePatient) return;
    if (id) {
      updateMedicine(activePatient.id, id, (m) => ({
        ...m,
        ...draft,
        // A new time means today's reminders start over.
        ...(m.timeSlot !== draft.timeSlot ? { remindersSent: 0, lastReminderSent: undefined } : {}),
      }));
    } else {
      updatePatient(activePatient.id, { medicines: [...activePatient.medicines, newMedicine(draft)] });
    }
    setEditingMedId(null);
    setView('DASHBOARD');
  };

  const quickAddMedicine = (draft: MedicineDraft) => {
    if (!activePatient) return;
    const pid = activePatient.id;
    setPatients((prev) => prev.map((p) => (p.id === pid ? { ...p, medicines: [...p.medicines, newMedicine(draft)] } : p)));
  };

  const deleteMedicine = (mid: string) => {
    if (!activePatient) return;
    updatePatient(activePatient.id, { medicines: activePatient.medicines.filter((m) => m.id !== mid) });
    setEditingMedId(null);
    setView('DASHBOARD');
  };

  /** Result of a Vaidya browser conversation: confirm the dose and keep the wellbeing report. */
  const agentResult = (med: Medicine, o: CallOutcome) => {
    if (!activePatient) return;
    const confirmed = o.took_medicine === 'yes';
    if (confirmed) updateMedicine(activePatient.id, med.id, { status: 'Taken', lastTaken: new Date().toISOString() });
    addLog({
      callId: null,
      mode: 'browser',
      trigger: 'manual',
      patientId: activePatient.id,
      patientName: activePatient.name,
      medicineId: med.id,
      medicineName: med.name,
      status: 'completed',
      confirmed,
      summary: o.summary,
      wellbeing: {
        feeling: o.feeling,
        sideEffects: o.side_effects,
        discomfort: o.discomfort_score,
        language: o.language,
        followUpNeeded: o.follow_up_needed,
      },
    });
  };

  /** The dose a conversation starts with: the next pending one, else the first scheduled. */
  const agentMedicine = activePatient
    ? ([...activePatient.medicines].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot)).find((m) => m.status === 'Pending') ??
      [...activePatient.medicines].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot))[0])
    : undefined;

  const go = (v: ActiveView) => {
    if (v !== 'SCHEDULER') setEditingMedId(null);
    setView(v);
  };

  const editingMed = activePatient?.medicines.find((m) => m.id === editingMedId);

  /* ------------------------------- render ------------------------------- */

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="relative mx-auto flex min-h-screen max-w-lg flex-col border-x border-slate-200 bg-slate-50 shadow-xl">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/70 bg-white/85 px-5 py-3.5 backdrop-blur-md">
          <button onClick={() => go(activePatient ? 'DASHBOARD' : 'PROFILES')} className="flex items-center gap-2.5" aria-label="MedPing home">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-600/30">
              <PillIcon size={22} />
            </span>
            <span className="text-2xl font-black tracking-tight text-slate-900">
              Med<span className="text-blue-600">Ping</span>
            </span>
          </button>
          <button
            onClick={() => go('PROFILES')}
            className="flex items-center gap-2 rounded-2xl bg-slate-100 py-1.5 pl-1.5 pr-3 text-sm font-bold text-slate-700 transition hover:bg-slate-200"
            aria-label="Switch patient profile"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-black text-white">
              {activePatient ? activePatient.name.charAt(0).toUpperCase() : '+'}
            </span>
            <span className="max-w-[7rem] truncate">{activePatient ? activePatient.name.split(' ')[0] : 'Profiles'}</span>
          </button>
        </header>

        <main className={`flex-1 px-5 pt-6 ${activePatient ? 'pb-36' : 'pb-10'}`}>
          {view === 'PROFILES' || !activePatient ? (
            <ProfilePicker
              patients={patients}
              activeId={activeId}
              onSelect={(id) => {
                setActiveId(id);
                go('DASHBOARD');
              }}
              onAdd={addPatient}
              onDelete={deletePatient}
            />
          ) : view === 'DASHBOARD' ? (
            <Dashboard
              patient={activePatient}
              onSwitch={() => go('PROFILES')}
              onEdit={(id) => {
                setEditingMedId(id);
                setView('SCHEDULER');
              }}
              onAddMed={() => go('SCHEDULER')}
              onOpenVoiceHub={() => go('VOICE_HUB')}
              onOpenAgent={() => setAgentOpen(true)}
              onDismissWarning={() => updatePatient(activePatient.id, { lastUnverifiedPhone: null })}
            />
          ) : view === 'SCHEDULER' ? (
            <Scheduler
              key={editingMedId ?? 'new'}
              editing={editingMed}
              onSave={saveMedicine}
              onQuickAdd={quickAddMedicine}
              onDelete={deleteMedicine}
              onDone={() => go('DASHBOARD')}
            />
          ) : view === 'COMPLIANCE' ? (
            <Suspense fallback={<div className="flex justify-center py-20"><span className="h-10 w-10 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" /></div>}>
              <ComplianceView patient={activePatient} />
            </Suspense>
          ) : (
            <VoiceHub
              key={activePatient.id}
              patient={activePatient}
              callHistory={callHistory}
              onGetCall={(phone, med) => placeCall(activePatient, med, phone, 'manual')}
              onRefreshCall={refreshCall}
              onOpenAgent={() => setAgentOpen(true)}
            />
          )}
        </main>

        {agentOpen && activePatient && agentMedicine && (
          <VoiceAgent patient={activePatient} initialMedicine={agentMedicine} onClose={() => setAgentOpen(false)} onResult={agentResult} />
        )}

        {activePatient && (
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-lg border-x border-t border-slate-200 bg-white/95 px-4 pt-2 backdrop-blur-md"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <ul className="grid grid-cols-3 gap-2">
              {(
                [
                  { v: 'DASHBOARD', label: 'Home', Icon: HomeIcon },
                  { v: 'SCHEDULER', label: 'Add Med', Icon: PlusIcon },
                  { v: 'COMPLIANCE', label: 'Stats', Icon: ChartIcon },
                ] as const
              ).map(({ v, label, Icon }) => {
                const active = view === v || (v === 'DASHBOARD' && view === 'VOICE_HUB');
                return (
                  <li key={v}>
                    <button
                      onClick={() => go(v)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex w-full flex-col items-center gap-1 rounded-2xl py-2.5 text-sm font-black transition ${
                        active ? 'bg-blue-50 text-blue-600' : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      <Icon size={26} strokeWidth={active ? 2.6 : 2} />
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
