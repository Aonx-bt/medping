import { useRef, useState } from 'react';
import type { Medicine, ParsedMedicine, Timing } from '../types';
import { scanPrescription } from '../services/prescriptionService';
import { fileToInlineImage, toDataUrl, type InlineImage } from '../lib/image';
import { DEFAULT_TIMES, formatTime, TIMING_EMOJI, timingFromTime } from '../lib/time';
import PrescriptionEditor from './PrescriptionEditor';
import { TIMING_COLOR } from './Dashboard';
import { CameraIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, SparklesIcon, TrashIcon } from './Icons';
import { Button, Callout, PageHeader, SectionTitle, Tag, fieldClass, labelClass, tagBg, tagText } from './ui';

export type MedicineDraft = Pick<Medicine, 'name' | 'dosage' | 'timing' | 'timeSlot' | 'frequency' | 'duration'>;

interface Props {
  editing?: Medicine;
  onSave: (draft: MedicineDraft, id?: string) => void;
  onQuickAdd: (draft: MedicineDraft) => void;
  onDelete: (id: string) => void;
  onDone: () => void;
}

type Mode = 'menu' | 'scan' | 'manual';
const TIMINGS: Timing[] = ['Morning', 'Afternoon', 'Night'];

export default function Scheduler({ editing, onSave, onQuickAdd, onDelete, onDone }: Props) {
  const [mode, setMode] = useState<Mode>(editing ? 'manual' : 'menu');

  const header =
    mode === 'menu' ? (
      <PageHeader icon="➕" title="Add medicine" subtitle="How would you like to add it?" />
    ) : mode === 'scan' ? (
      <PageHeader icon="📷" title="Scan prescription" subtitle="Sarvam Vision reads each medicine, dose and timing." />
    ) : (
      <PageHeader icon={editing ? TIMING_EMOJI[editing.timing] : '✏️'} title={editing ? editing.name : 'Enter manually'} subtitle={editing ? 'Edit medicine' : undefined} />
    );

  return (
    <div>
      {mode !== 'menu' && !editing && (
        <Button variant="ghost" size="sm" className="-ml-2 mb-4" onClick={() => setMode('menu')}>
          <ChevronLeftIcon size={18} /> Back
        </Button>
      )}
      {header}

      {mode === 'menu' && (
        <ul className="mt-7 border-t border-line">
          {[
            { m: 'scan' as const, icon: '📷', title: 'Scan prescription', text: 'Take a photo – Sarvam Vision fills everything in for you.' },
            { m: 'manual' as const, icon: '✏️', title: 'Enter manually', text: 'Type the medicine name, dose and time.' },
          ].map((o) => (
            <li key={o.m} className="border-b border-line">
              <button onClick={() => setMode(o.m)} className="flex w-full items-center gap-3.5 rounded-md px-2 py-4 text-left transition-colors hover:bg-hover">
                <span className="w-10 shrink-0 text-center text-[30px]">{o.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[19px] font-semibold text-ink">{o.title}</span>
                  <span className="block text-[16px] text-ink-2">{o.text}</span>
                </span>
                <ChevronRightIcon size={20} className="shrink-0 text-ink-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {mode === 'scan' && <ScanPanel onQuickAdd={onQuickAdd} onDone={onDone} />}
      {mode === 'manual' && <ManualForm editing={editing} onSave={onSave} onDelete={onDelete} onDone={onDone} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ScanPanel({ onQuickAdd, onDone }: { onQuickAdd: (d: MedicineDraft) => void; onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<InlineImage | null>(null);
  const [results, setResults] = useState<ParsedMedicine[] | null>(null);
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const scan = async (img: InlineImage) => {
    setBusy(true);
    setError(null);
    setResults(null);
    setAdded(new Set());
    try {
      setResults(await scanPrescription(img));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the prescription.');
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const img = await fileToInlineImage(file);
      setImage(img);
      await scan(img);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open that image.');
    }
  };

  const add = (m: ParsedMedicine, i: number) => {
    const timing: Timing = TIMINGS.includes(m.timing) ? m.timing : 'Morning';
    onQuickAdd({
      name: m.name,
      dosage: m.dosage,
      timing,
      timeSlot: DEFAULT_TIMES[timing],
      frequency: m.frequency || 'Daily',
      duration: m.duration || 'Ongoing',
    });
    setAdded((s) => new Set(s).add(i));
  };

  return (
    <div className="mt-7 space-y-5">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {!image ? (
        <button
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-ink-3/50 px-6 py-12 text-ink-2 transition-colors hover:bg-hover"
        >
          <CameraIcon size={36} className="text-ink-3" />
          <span className="text-[19px] font-semibold text-ink">Upload or take a photo</span>
          <span className="text-[16px]">Make sure the whole prescription is visible</span>
        </button>
      ) : (
        <div className="overflow-hidden rounded-md border border-line">
          <div className="relative bg-wash">
            <img src={toDataUrl(image)} alt="Uploaded prescription" className="max-h-80 w-full object-contain" />
            {busy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/80">
                <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-line border-t-accent" />
                <span className="text-[16px] font-medium text-ink-2">Reading prescription…</span>
              </div>
            )}
          </div>
          <div className="flex gap-2 border-t border-line p-2">
            <Button variant="ghost" size="sm" className="flex-1" onClick={() => setEditorOpen(true)} disabled={busy}>
              <SparklesIcon size={16} /> Enhance photo
            </Button>
            <Button variant="ghost" size="sm" className="flex-1" onClick={() => fileRef.current?.click()} disabled={busy}>
              <CameraIcon size={16} /> New photo
            </Button>
          </div>
        </div>
      )}

      {error && (
        <Callout icon="❗" color="red">
          {error}
          {image && (
            <button onClick={() => void scan(image)} className="ml-2 font-medium underline underline-offset-2">
              Try again
            </button>
          )}
        </Callout>
      )}

      {results && (
        <section>
          <SectionTitle>{results.length ? `Found ${results.length} ${results.length === 1 ? 'medicine' : 'medicines'}` : 'No medicines found'}</SectionTitle>
          {results.length === 0 ? (
            <p className="elderly-text text-ink-2">Try a clearer photo, use “Enhance photo”, or add the medicine manually.</p>
          ) : (
            <ul className="border-t border-line">
              {results.map((m, i) => {
                const done = added.has(i);
                return (
                  <li key={i} className="flex items-center gap-3 border-b border-line px-2 py-3">
                    <span className="w-8 shrink-0 text-center text-[24px]">{TIMING_EMOJI[m.timing] ?? '💊'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[18px] font-semibold text-ink">{m.name}</p>
                      <p className="text-[15px] text-ink-2">
                        {m.dosage} · {formatTime(DEFAULT_TIMES[m.timing] ?? '08:00')} · {m.duration}
                      </p>
                    </div>
                    {done ? (
                      <Tag color="green">
                        <CheckIcon size={14} /> Added
                      </Tag>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => add(m, i)}>
                        <PlusIcon size={15} /> Add
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {added.size > 0 && (
            <Button className="mt-5 w-full" onClick={onDone}>
              Done – view schedule
            </Button>
          )}
        </section>
      )}

      {editorOpen && image && (
        <PrescriptionEditor
          image={image}
          onClose={() => setEditorOpen(false)}
          onApply={(img) => {
            setEditorOpen(false);
            setImage(img);
            void scan(img);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ManualForm({
  editing,
  onSave,
  onDelete,
  onDone,
}: {
  editing?: Medicine;
  onSave: (d: MedicineDraft, id?: string) => void;
  onDelete: (id: string) => void;
  onDone: () => void;
}) {
  const initialDays = editing ? /(\d+)/.exec(editing.duration)?.[1] : undefined;
  const [name, setName] = useState(editing?.name ?? '');
  const [dosage, setDosage] = useState(editing?.dosage ?? '');
  const [timeSlot, setTimeSlot] = useState(editing?.timeSlot ?? DEFAULT_TIMES.Morning);
  const [timing, setTiming] = useState<Timing>(editing?.timing ?? 'Morning');
  const [limited, setLimited] = useState(Boolean(initialDays));
  const [days, setDays] = useState(initialDays ?? '7');

  const valid = name.trim() && dosage.trim() && /^\d{2}:\d{2}$/.test(timeSlot) && (!limited || Number(days) > 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSave(
      {
        name: name.trim(),
        dosage: dosage.trim(),
        timing,
        timeSlot,
        frequency: editing?.frequency ?? 'Daily',
        duration: limited ? `For ${Number(days)} days` : 'Ongoing',
      },
      editing?.id,
    );
  };

  const option = (selected: boolean, color: Parameters<typeof tagBg>[0] = 'blue') =>
    `flex h-12 items-center justify-center gap-1.5 rounded-md border text-[17px] font-medium transition-colors ${
      selected ? `border-transparent ${tagBg(color)} ${tagText(color)}` : 'border-line bg-white text-ink-2 hover:bg-hover'
    }`;

  return (
    <form onSubmit={submit} className="mt-7 space-y-6">
      <div>
        <label htmlFor="med-name" className={labelClass}>
          Medicine name
        </label>
        <input id="med-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Metformin" maxLength={80} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="med-dose" className={labelClass}>
          Dosage
        </label>
        <input id="med-dose" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 500mg or 1 tablet" maxLength={40} className={fieldClass} />
      </div>

      <div>
        <span className={labelClass}>When</span>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Time of day">
          {TIMINGS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={timing === t}
              onClick={() => {
                setTiming(t);
                setTimeSlot(DEFAULT_TIMES[t]);
              }}
              className={option(timing === t, TIMING_COLOR[t])}
            >
              <span>{TIMING_EMOJI[t]}</span>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="med-time" className={labelClass}>
          Exact time
        </label>
        <input
          id="med-time"
          type="time"
          value={timeSlot}
          onChange={(e) => {
            setTimeSlot(e.target.value);
            if (e.target.value) setTiming(timingFromTime(e.target.value));
          }}
          className={fieldClass}
        />
      </div>

      <div>
        <span className={labelClass}>Consumption period</span>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setLimited(false)} className={option(!limited)}>
            Ongoing
          </button>
          <button type="button" onClick={() => setLimited(true)} className={option(limited)}>
            Limited days
          </button>
        </div>
        {limited && (
          <div className="mt-3 flex items-center gap-3">
            <input
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              aria-label="Number of days"
              className={`${fieldClass} !w-28 text-center`}
            />
            <span className="text-[17px] text-ink-2">days</span>
          </div>
        )}
      </div>

      <div className="space-y-2 pt-2">
        <Button type="submit" size="lg" disabled={!valid} className="w-full">
          {editing ? 'Save changes' : 'Add to schedule'}
        </Button>
        {editing && (
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={onDone}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="flex-1 !text-n-red hover:!bg-n-red-bg"
              onClick={() => {
                if (window.confirm(`Remove ${editing.name} from the schedule?`)) onDelete(editing.id);
              }}
            >
              <TrashIcon size={17} /> Delete
            </Button>
          </div>
        )}
      </div>
    </form>
  );
}
