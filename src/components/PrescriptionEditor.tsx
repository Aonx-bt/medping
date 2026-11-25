import { useState } from 'react';
import { enhanceImage, toDataUrl, type Enhancement, type InlineImage } from '../lib/image';
import { SparklesIcon, XIcon } from './Icons';

interface Props {
  image: InlineImage;
  onClose: () => void;
  onApply: (image: InlineImage) => void;
}

const PRESETS: { label: string; kind: Enhancement }[] = [
  { label: 'Sharpen Text', kind: 'sharpen' },
  { label: 'Brighten', kind: 'brighten' },
  { label: 'High Contrast', kind: 'contrast' },
];

/** Improves a blurry or dim prescription photo on the device before it is scanned again. */
export default function PrescriptionEditor({ image, onClose, onApply }: Props) {
  const [current, setCurrent] = useState(image);
  const [applied, setApplied] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (p: (typeof PRESETS)[number]) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setCurrent(await enhanceImage(current, p.kind));
      setApplied((a) => [...a, p.label]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enhancement failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="editor-title">
      <div className="animate-slide-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-[40px] bg-white sm:rounded-[40px]">
        <div className="flex items-center justify-between px-6 pb-3 pt-6">
          <h2 id="editor-title" className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <SparklesIcon size={24} className="text-indigo-600" /> Photo Enhancer
          </h2>
          <button onClick={onClose} aria-label="Close" className="rounded-2xl p-2 text-slate-400 hover:bg-slate-100">
            <XIcon size={24} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6">
          <div className="relative overflow-hidden rounded-3xl bg-slate-100 ring-1 ring-slate-200">
            <img src={toDataUrl(current)} alt="Prescription being enhanced" className="max-h-[48vh] w-full object-contain" />
            {busy && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-sm">
                <span className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
              </div>
            )}
          </div>

          <p className="mt-4 text-sm font-semibold text-slate-500">Tap a fix – you can combine them. Then scan again.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.kind}
                disabled={busy}
                onClick={() => void run(p)}
                className="rounded-full bg-indigo-50 px-4 py-2.5 text-base font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
            {applied.length > 0 && (
              <button
                disabled={busy}
                onClick={() => {
                  setCurrent(image);
                  setApplied([]);
                }}
                className="rounded-full px-4 py-2.5 text-base font-bold text-slate-500 hover:bg-slate-100"
              >
                Reset
              </button>
            )}
          </div>
          {applied.length > 0 && <p className="mt-3 text-sm font-semibold text-slate-500">Applied: {applied.join(' → ')}</p>}
          {error && <p className="mt-3 rounded-2xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
        </div>

        <div className="flex gap-3 p-6">
          <button onClick={onClose} className="flex-1 rounded-2xl bg-slate-100 py-4 text-lg font-black text-slate-600 hover:bg-slate-200">
            Cancel
          </button>
          <button
            disabled={!applied.length || busy}
            onClick={() => onApply(current)}
            className="flex-1 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-700 py-4 text-lg font-black text-white disabled:opacity-40"
          >
            Use &amp; scan again
          </button>
        </div>
      </div>
    </div>
  );
}
