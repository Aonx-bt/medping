import { useEffect, useState } from 'react';
import type { Medicine, Patient, Timing } from '../types';
import { daysLeft, formatTime, TIMING_EMOJI } from '../lib/time';
import { CalendarIcon, CheckIcon, ChevronRightIcon, ClockIcon, EditIcon, ExternalIcon, PlusIcon, XIcon } from './Icons';
import { Button, Callout, PageHeader, Properties, Property, SectionTitle, Tag, type TagColor } from './ui';

interface Props {
  patient: Patient;
  callCount: number;
  onEdit: (medId: string) => void;
  onAddMed: () => void;
  onOpenHistory: () => void;
  onOpenAgent: () => void;
  onDismissWarning: () => void;
}

export const STATUS_COLOR: Record<Medicine['status'], TagColor> = { Taken: 'green', Pending: 'orange', Missed: 'red' };
export const TIMING_COLOR: Record<Timing, TagColor> = { Morning: 'yellow', Afternoon: 'orange', Night: 'purple' };

export default function Dashboard({ patient, callCount, onEdit, onAddMed, onOpenHistory, onOpenAgent, onDismissWarning }: Props) {
  const [videoOpen, setVideoOpen] = useState(false);
  const meds = [...patient.medicines].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  const taken = meds.filter((m) => m.status === 'Taken').length;
  const remaining = meds.filter((m) => m.status === 'Pending').length;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div>
      <PageHeader icon="🩺" title={`${patient.name}'s Health`} />

      <Properties>
        <Property icon={<CalendarIcon size={17} />} label="Today">
          {today}
        </Property>
        <Property icon={<CheckIcon size={17} />} label="Taken">
          <Tag color="green">
            {taken} of {meds.length}
          </Tag>
        </Property>
        <Property icon={<ClockIcon size={17} />} label="Remaining">
          <Tag color={remaining ? 'orange' : 'gray'}>{remaining}</Tag>
        </Property>
      </Properties>

      {patient.lastUnverifiedPhone && (
        <Callout icon="⚠️" color="yellow" className="mt-6">
          <p className="font-semibold">Phone number not verified</p>
          <p className="text-ink-2">
            Reminder calls to <span className="whitespace-nowrap font-medium text-ink">{patient.lastUnverifiedPhone}</span> were blocked: the
            Bolna trial account can only call whitelisted numbers.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a
              href="https://platform.bolna.ai/verified-phone-numbers"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-[15px] font-medium text-ink hover:bg-hover"
            >
              Whitelist on Bolna <ExternalIcon size={15} />
            </a>
            <Button variant="ghost" size="sm" onClick={onDismissWarning}>
              Dismiss
            </Button>
          </div>
        </Callout>
      )}

      {/* Nurse Vidya */}
      {meds.length > 0 && (
        <div className="relative mt-7">
          <Callout icon="👩‍⚕️" color="green" onClick={onOpenAgent} className="pr-14">
            <span className="block text-[19px] font-semibold">Talk to Nurse Vidya</span>
            <span className="block text-ink-2">She checks in about today's medicine in English, हिन्दी and more.</span>
            <span className="mt-2 inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] bg-white/80 px-2 py-0.5 text-[14px] font-medium text-n-green">
              ⚡ Built on Sarvam API stack
            </span>
          </Callout>
          <InfoNudge />
        </div>
      )}

      {/* Demo video */}
      <button
        onClick={() => setVideoOpen(true)}
        className="group mt-4 block w-full overflow-hidden rounded-md border border-line text-left transition-colors hover:bg-hover"
        aria-label="Watch the demo: Nurse Vidya calls a patient's phone"
      >
        <span className="relative block aspect-video w-full bg-wash">
          <img src="/demo/vidya-call-poster.jpg" alt="" className="h-full w-full object-cover" loading="lazy" />
          <span className="absolute inset-0 flex items-center justify-center bg-ink/20 transition group-hover:bg-ink/30">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 pl-1 text-[24px] text-ink shadow-lg transition group-hover:scale-105">
              ▶
            </span>
          </span>
          <span className="absolute bottom-2 right-2 rounded-[4px] bg-ink/75 px-1.5 py-0.5 text-[13px] font-medium text-white">1:27</span>
        </span>
        <span className="block px-3 py-2.5">
          <span className="block text-[17px] font-semibold text-ink">Watch Vidya call a patient's phone</span>
          <span className="block text-[15px] text-ink-2">Real call demo · phone calls run on the Bolna AI platform</span>
        </span>
      </button>

      {/* Schedule */}
      <SectionTitle
        action={
          <Button variant="ghost" size="sm" onClick={onAddMed}>
            <PlusIcon size={16} /> Add
          </Button>
        }
      >
        Today's schedule
      </SectionTitle>

      {meds.length === 0 ? (
        <Callout icon="💊" className="mt-2">
          <p>No medicines yet.</p>
          <Button size="sm" className="mt-2" onClick={onAddMed}>
            <PlusIcon size={16} /> Add a medicine
          </Button>
        </Callout>
      ) : (
        <ul className="border-t border-line">
          {meds.map((m) => {
            const left = daysLeft(m.duration, m.startDate);
            return (
              <li key={m.id} className="border-b border-line">
                <button
                  onClick={() => onEdit(m.id)}
                  className="group flex w-full items-center gap-3 rounded-md px-2 py-3 text-left transition-colors hover:bg-hover"
                  aria-label={`Edit ${m.name}`}
                >
                  <span className="w-9 shrink-0 text-center text-[26px]" title={m.timing}>
                    {TIMING_EMOJI[m.timing]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[19px] font-semibold text-ink">{m.name}</span>
                    <span className="block text-[16px] text-ink-2">
                      {m.dosage} · {formatTime(m.timeSlot)}
                      {left !== null && ` · ${left} days left`}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Tag color={STATUS_COLOR[m.status]}>{m.status}</Tag>
                    {m.activeCallId && (
                      <Tag color="blue">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-n-blue" /> Calling…
                      </Tag>
                    )}
                  </span>
                  <EditIcon size={18} className="shrink-0 text-ink-3 opacity-60 group-hover:opacity-100" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Call history */}
      <SectionTitle>Calls</SectionTitle>
      <button
        onClick={onOpenHistory}
        className="flex w-full items-center gap-3 rounded-md border-y border-line px-2 py-3.5 text-left transition-colors hover:bg-hover"
      >
        <span className="w-9 shrink-0 text-center text-[24px]">📞</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[19px] font-semibold text-ink">Call history</span>
          <span className="block text-[16px] text-ink-2">
            {callCount ? `${callCount} past ${callCount === 1 ? 'call' : 'calls'} with outcomes and wellbeing` : 'No calls yet'}
          </span>
        </span>
        <ChevronRightIcon size={20} className="shrink-0 text-ink-3" />
      </button>

      {videoOpen && <DemoVideo onClose={() => setVideoOpen(false)} />}
    </div>
  );
}

/** The recorded demo of Nurse Vidya phoning a patient through Bolna. */
function DemoVideo({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-3" role="dialog" aria-modal="true" aria-label="Demo: Nurse Vidya calls a patient" onClick={onClose}>
      <div className="animate-slide-up w-full max-w-3xl overflow-hidden rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[16px] font-semibold text-ink">📞 Nurse Vidya calls a patient</p>
            <p className="truncate text-[14px] text-ink-2">Real phone call via the Bolna AI platform</p>
          </div>
          <button onClick={onClose} aria-label="Close video" className="rounded-md p-2 text-ink-3 hover:bg-hover">
            <XIcon size={20} />
          </button>
        </div>
        <video src="/demo/vidya-call.mp4" poster="/demo/vidya-call-poster.jpg" controls autoPlay playsInline preload="metadata" className="aspect-video w-full bg-black">
          Your browser can't play this video. <a href="/demo/vidya-call.mp4">Download it</a> instead.
        </video>
      </div>
    </div>
  );
}

const SEEN_KEY = 'medping_seen_vidya_info';

/** An (i) that pulses until opened once, explaining what Nurse Vidya does. */
function InfoNudge() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = () => {
    setOpen((o) => !o);
    if (!seen) {
      setSeen(true);
      try {
        localStorage.setItem(SEEN_KEY, '1');
      } catch {
        /* private mode */
      }
    }
  };

  return (
    <>
      <button
        onClick={toggle}
        aria-label="What is Nurse Vidya?"
        aria-expanded={open}
        className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border text-[17px] font-bold italic transition ${
          seen ? 'border-n-green/30 bg-white text-n-green' : 'animate-nudge border-accent bg-accent text-white shadow-lg shadow-accent/40'
        }`}
      >
        {!seen && <span className="absolute inset-0 animate-ping rounded-full bg-accent/60" />}
        <span className="relative font-serif">i</span>
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-20 cursor-default" aria-label="Close" onClick={() => setOpen(false)} />
          <div role="dialog" aria-label="About Nurse Vidya" className="animate-slide-up absolute right-0 top-14 z-30 w-[min(20rem,calc(100vw-3rem))] rounded-md border border-line bg-white p-4 shadow-xl">
            <span className="absolute -top-1.5 right-6 h-3 w-3 rotate-45 border-l border-t border-line bg-white" />
            <div className="flex items-start gap-2">
              <span className="text-[20px]" aria-hidden="true">📞</span>
              <p className="flex-1 text-[16px] leading-6 text-ink">
                This is the voice agent that will call you on your registered phone number when your medicine is due.
              </p>
              <button onClick={() => setOpen(false)} aria-label="Close" className="-mr-1 -mt-1 rounded-md p-1 text-ink-3 hover:bg-hover">
                <XIcon size={16} />
              </button>
            </div>
            <p className="mt-2 pl-7 text-[15px] text-ink-2">Tap the card to try the conversation right here in your browser.</p>
          </div>
        </>
      )}
    </>
  );
}
