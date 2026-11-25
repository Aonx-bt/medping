import type { Medicine, Patient, Timing } from '../types';
import { daysLeft, formatTime, TIMING_EMOJI } from '../lib/time';
import { CalendarIcon, CheckIcon, ChevronRightIcon, ClockIcon, EditIcon, ExternalIcon, PlusIcon } from './Icons';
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

      {/* Vaidya */}
      {meds.length > 0 && (
        <Callout icon="👩‍⚕️" color="green" className="mt-7" onClick={onOpenAgent}>
            <span className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[19px] font-semibold">Talk to Vaidya</span>
                <span className="block text-ink-2">Your nurse checks in about today's medicine. Speaks English, हिन्दी and more.</span>
              </span>
              <ChevronRightIcon size={22} className="shrink-0 text-n-green" />
            </span>
        </Callout>
      )}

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
    </div>
  );
}
