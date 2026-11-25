import type { Medicine, Patient } from '../types';
import { daysLeft, formatTime, TIMING_EMOJI } from '../lib/time';
import { AlertIcon, ChevronRightIcon, EditIcon, ExternalIcon, MicIcon, PhoneIcon, PlusIcon, UsersIcon } from './Icons';

interface Props {
  patient: Patient;
  onSwitch: () => void;
  onEdit: (medId: string) => void;
  onAddMed: () => void;
  onOpenVoiceHub: () => void;
  onOpenAgent: () => void;
  onDismissWarning: () => void;
}

const STATUS_STYLE: Record<Medicine['status'], string> = {
  Taken: 'bg-emerald-100 text-emerald-700',
  Pending: 'bg-amber-100 text-amber-700',
  Missed: 'bg-rose-100 text-rose-700',
};

export default function Dashboard({ patient, onSwitch, onEdit, onAddMed, onOpenVoiceHub, onOpenAgent, onDismissWarning }: Props) {
  const meds = [...patient.medicines].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  const taken = meds.filter((m) => m.status === 'Taken').length;
  const remaining = meds.filter((m) => m.status === 'Pending').length;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[40px] bg-gradient-to-br from-blue-600 to-indigo-700 p-6 text-white shadow-xl shadow-blue-600/20">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-16 -left-8 h-40 w-40 rounded-full bg-white/5" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="elderly-title break-words">{patient.name}'s Health</h1>
            <p className="mt-1 text-base font-semibold text-blue-100">{today}</p>
          </div>
          <button
            onClick={onSwitch}
            className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-white/15 px-4 py-2.5 text-sm font-bold backdrop-blur transition hover:bg-white/25"
          >
            <UsersIcon size={16} /> Switch
          </button>
        </div>
        <div className="relative mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-3xl bg-white/15 p-4 backdrop-blur">
            <p className="text-sm font-bold uppercase tracking-wider text-blue-100">Taken</p>
            <p className="text-4xl font-black">{taken}</p>
          </div>
          <div className="rounded-3xl bg-white/15 p-4 backdrop-blur">
            <p className="text-sm font-bold uppercase tracking-wider text-blue-100">Remaining</p>
            <p className="text-4xl font-black">{remaining}</p>
          </div>
        </div>
      </section>

      {/* Bolna trial verification warning */}
      {patient.lastUnverifiedPhone && (
        <section role="alert" className="rounded-[32px] border border-amber-200 bg-amber-50 p-5">
          <div className="flex gap-3">
            <AlertIcon size={26} className="shrink-0 text-amber-500" />
            <div className="min-w-0 space-y-2">
              <p className="text-lg font-black text-amber-900">Phone number not verified</p>
              <p className="text-base font-medium text-amber-800">
                Reminder calls to <strong className="whitespace-nowrap">{patient.lastUnverifiedPhone}</strong> were blocked.
                The voice agent runs on a Bolna trial account, which can only call whitelisted numbers.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href="https://platform.bolna.ai/verified-phone-numbers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500 px-4 py-2.5 text-sm font-black text-white hover:bg-amber-600"
                >
                  Whitelist on Bolna <ExternalIcon size={16} />
                </a>
                <button
                  onClick={onDismissWarning}
                  className="rounded-2xl px-4 py-2.5 text-sm font-bold text-amber-800 hover:bg-amber-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Schedule */}
      <section>
        <div className="mb-3 flex items-end justify-between px-1">
          <h2 className="text-2xl font-black text-slate-900">Today's Schedule</h2>
          <span className="text-sm font-bold text-slate-400">{meds.length} total</span>
        </div>

        {meds.length === 0 ? (
          <div className="rounded-[32px] bg-white p-8 text-center ring-1 ring-slate-200">
            <p className="text-5xl">💊</p>
            <p className="mt-3 elderly-text text-slate-600">No medicines yet.</p>
            <button
              onClick={onAddMed}
              className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-6 py-4 text-lg font-black text-white hover:bg-blue-700"
            >
              <PlusIcon size={20} /> Add a medicine
            </button>
          </div>
        ) : (
          <ul className="space-y-3">
            {meds.map((m) => {
              const left = daysLeft(m.duration, m.startDate);
              return (
                <li key={m.id} className="flex items-center gap-4 rounded-[32px] bg-white p-4 shadow-sm ring-1 ring-slate-200">
                  <span
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-3xl"
                    title={m.timing}
                  >
                    {TIMING_EMOJI[m.timing]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xl font-black text-slate-900">{m.name}</p>
                    <p className="text-base font-semibold text-slate-500">
                      {m.dosage} · {formatTime(m.timeSlot)}
                      {left !== null && <span className="text-slate-400"> · {left}d left</span>}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-3 py-0.5 text-sm font-bold ${STATUS_STYLE[m.status]}`}>{m.status}</span>
                      {m.activeCallId && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-0.5 text-sm font-bold text-blue-700">
                          <span className="relative flex h-2.5 w-2.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-600" />
                          </span>
                          Calling...
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => onEdit(m.id)}
                    aria-label={`Edit ${m.name}`}
                    className="shrink-0 rounded-2xl p-3 text-slate-400 transition hover:bg-slate-100 hover:text-blue-600"
                  >
                    <EditIcon size={22} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Browser voice agent */}
      {meds.length > 0 && (
        <button
          onClick={onOpenAgent}
          className="relative flex w-full items-center gap-4 overflow-hidden rounded-[32px] bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-left text-white shadow-lg shadow-emerald-600/20 transition active:scale-[0.99]"
        >
          <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20">
            <span className="animate-ring absolute inset-0 rounded-2xl bg-white/30" />
            <MicIcon size={26} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-black">Talk to Vaidya</span>
            <span className="block text-base font-medium text-emerald-50">Demo voice agent · speaks English, हिन्दी & more</span>
          </span>
          <ChevronRightIcon size={26} className="shrink-0 text-white/70" />
        </button>
      )}

      {/* Voice hub entry */}
      <button
        onClick={onOpenVoiceHub}
        className="flex w-full items-center gap-4 rounded-[32px] bg-slate-900 p-5 text-left text-white shadow-lg transition hover:bg-slate-800 active:scale-[0.99]"
      >
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-600">
          <PhoneIcon size={26} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-black">Schedule a Reminder</span>
          <span className="block text-base font-medium text-slate-300">Get a voice call about your medicine</span>
        </span>
        <ChevronRightIcon size={26} className="shrink-0 text-slate-400" />
      </button>
    </div>
  );
}
