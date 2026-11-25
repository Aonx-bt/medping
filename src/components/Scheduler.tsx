import { useRef, useState } from 'react';
import type { Medicine, ParsedMedicine, Timing } from '../types';
import { scanPrescription } from '../services/prescriptionService';
import { fileToInlineImage, toDataUrl, type InlineImage } from '../lib/image';
import { DEFAULT_TIMES, TIMING_EMOJI, timingFromTime } from '../lib/time';
import PrescriptionEditor from './PrescriptionEditor';
import { CameraIcon, CheckIcon, ChevronLeftIcon, EditIcon, PlusIcon, SparklesIcon, TrashIcon } from './Icons';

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

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        {mode !== 'menu' && !editing && (
          <button onClick={() => setMode('menu')} aria-label="Back" className="rounded-2xl bg-white p-3 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100">
            <ChevronLeftIcon size={22} />
          </button>
        )}
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-blue-600">{editing ? 'Edit medicine' : 'Add medicine'}</p>
          <h1 className="elderly-title text-slate-900">
            {mode === 'menu' ? 'How would you like to add it?' : mode === 'scan' ? 'Scan Prescription' : editing ? editing.name : 'Manual Entry'}
          </h1>
        </div>
      </div>

      {mode === 'menu' && (
        <div className="grid gap-4">
          <button
            onClick={() => setMode('scan')}
            className="group relative overflow-hidden rounded-[32px] bg-gradient-to-br from-blue-600 to-indigo-700 p-6 text-left text-white shadow-xl shadow-blue-600/20 transition active:scale-[0.99]"
          >
            <SparklesIcon size={120} className="pointer-events-none absolute -right-6 -top-6 text-white/10" />
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20">
              <CameraIcon size={28} />
            </span>
            <span className="mt-4 block text-2xl font-black">Scan Prescription Full</span>
            <span className="mt-1 block text-base font-medium text-blue-100">
              Take a photo – Sarvam Vision reads every medicine, dose and timing for you.
            </span>
          </button>
          <button
            onClick={() => setMode('manual')}
            className="rounded-[32px] bg-white p-6 text-left shadow-sm ring-1 ring-slate-200 transition hover:shadow-md active:scale-[0.99]"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
              <EditIcon size={26} />
            </span>
            <span className="mt-4 block text-2xl font-black text-slate-900">Manual Entry</span>
            <span className="mt-1 block text-base font-medium text-slate-500">Type in a medicine name, dose and time.</span>
          </button>
        </div>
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
      const meds = await scanPrescription(img);
      setResults(meds);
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
    <div className="space-y-5">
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
          className="flex w-full flex-col items-center gap-3 rounded-[32px] border-2 border-dashed border-blue-300 bg-blue-50/60 px-6 py-12 text-blue-700 transition hover:bg-blue-50"
        >
          <CameraIcon size={44} />
          <span className="text-xl font-black">Upload or take a photo</span>
          <span className="text-base font-medium text-blue-600/80">Make sure the whole prescription is visible</span>
        </button>
      ) : (
        <div className="overflow-hidden rounded-[32px] bg-white shadow-sm ring-1 ring-slate-200">
          <div className="relative bg-slate-100">
            <img src={toDataUrl(image)} alt="Uploaded prescription" className="max-h-80 w-full object-contain" />
            {busy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/75 backdrop-blur-sm">
                <span className="h-10 w-10 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
                <span className="text-base font-bold text-blue-700">Reading prescription…</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 p-4">
            <button
              onClick={() => setEditorOpen(true)}
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-indigo-50 px-4 py-3 text-base font-black text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              <SparklesIcon size={18} /> Enhance photo
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-100 px-4 py-3 text-base font-black text-slate-700 hover:bg-slate-200 disabled:opacity-50"
            >
              <CameraIcon size={18} /> New photo
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-3xl bg-rose-50 p-4 text-base font-semibold text-rose-700 ring-1 ring-rose-200">
          {error}
          {image && (
            <button onClick={() => void scan(image)} className="ml-2 underline">
              Try again
            </button>
          )}
        </div>
      )}

      {results && (
        <section className="space-y-3">
          <h2 className="px-1 text-xl font-black text-slate-900">
            {results.length ? `Found ${results.length} ${results.length === 1 ? 'medicine' : 'medicines'}` : 'No medicines found'}
          </h2>
          {results.length === 0 && (
            <p className="px-1 text-base font-medium text-slate-500">
              Try a clearer photo, use “Enhance photo”, or add the medicine manually.
            </p>
          )}
          {results.map((m, i) => {
            const done = added.has(i);
            return (
              <div key={i} className="flex items-center gap-3 rounded-[28px] bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <span className="text-3xl">{TIMING_EMOJI[m.timing] ?? '💊'}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-black text-slate-900">{m.name}</p>
                  <p className="text-sm font-semibold text-slate-500">
                    {m.dosage} · {m.timing} ({DEFAULT_TIMES[m.timing] ?? '08:00'}) · {m.frequency} · {m.duration}
                  </p>
                </div>
                <button
                  onClick={() => add(m, i)}
                  disabled={done}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-3 text-base font-black transition ${
                    done ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {done ? <CheckIcon size={18} /> : <PlusIcon size={18} />}
                  {done ? 'Added' : 'Add'}
                </button>
              </div>
            );
          })}
          {added.size > 0 && (
            <button onClick={onDone} className="w-full rounded-2xl bg-slate-900 py-4 text-lg font-black text-white hover:bg-slate-800">
              Done – view schedule
            </button>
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

  const field = 'w-full rounded-2xl border border-slate-200 bg-white px-4 py-4 text-lg font-semibold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100';
  const label = 'mb-2 block text-base font-bold text-slate-700';

  return (
    <form onSubmit={submit} className="space-y-5 rounded-[32px] bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div>
        <label htmlFor="med-name" className={label}>Medicine Name</label>
        <input id="med-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Metformin" maxLength={80} className={field} />
      </div>
      <div>
        <label htmlFor="med-dose" className={label}>Dosage</label>
        <input id="med-dose" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 500mg or 1 tablet" maxLength={40} className={field} />
      </div>

      <div>
        <span className={label}>When</span>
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
              className={`flex flex-col items-center rounded-2xl py-3 text-sm font-black transition ${
                timing === t ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span className="text-2xl">{TIMING_EMOJI[t]}</span>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="med-time" className={label}>Exact Time</label>
        <input
          id="med-time"
          type="time"
          value={timeSlot}
          onChange={(e) => {
            setTimeSlot(e.target.value);
            if (e.target.value) setTiming(timingFromTime(e.target.value));
          }}
          className={field}
        />
      </div>

      <div>
        <span className={label}>Consumption Period</span>
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
          {[
            { v: false, l: 'Ongoing' },
            { v: true, l: 'Limited Days' },
          ].map((o) => (
            <button
              key={o.l}
              type="button"
              onClick={() => setLimited(o.v)}
              className={`rounded-xl py-3 text-base font-black transition ${limited === o.v ? 'bg-white text-blue-700 shadow' : 'text-slate-500'}`}
            >
              {o.l}
            </button>
          ))}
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
              className={`${field} w-28 text-center`}
            />
            <span className="text-lg font-bold text-slate-600">days</span>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={!valid}
        className="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-700 py-4 text-xl font-black text-white shadow-lg shadow-blue-600/20 transition disabled:opacity-40"
      >
        {editing ? 'Save Changes' : 'Add to Schedule'}
      </button>
      {editing && (
        <div className="flex gap-3">
          <button type="button" onClick={onDone} className="flex-1 rounded-2xl bg-slate-100 py-3 text-base font-black text-slate-600 hover:bg-slate-200">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Remove ${editing.name} from the schedule?`)) onDelete(editing.id);
            }}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-50 py-3 text-base font-black text-rose-600 hover:bg-rose-100"
          >
            <TrashIcon size={18} /> Delete
          </button>
        </div>
      )}
    </form>
  );
}
