import { useState } from 'react';
import { GeminiService, type InlineImage } from '../services/geminiService';
import { toDataUrl } from '../lib/image';
import { SparklesIcon, XIcon } from './Icons';

interface Props {
  image: InlineImage;
  onClose: () => void;
  onApply: (image: InlineImage) => void;
}

const PRESETS = [
  { label: 'Sharpen Text', prompt: 'Sharpen the handwriting and printed text so every word is crisp and readable' },
  { label: 'Brighten', prompt: 'Brighten the photo and remove shadows so the paper looks evenly lit' },
  { label: 'High Contrast', prompt: 'Increase contrast: make the paper pure white and the ink dark black' },
];

export default function PrescriptionEditor({ image, onClose, onApply }: Props) {
  const [current, setCurrent] = useState(image);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = current !== image;

  const run = async (instruction: string) => {
    if (!instruction.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setCurrent(await GeminiService.editPrescriptionImage(current, instruction.trim()));
      setPrompt('');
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
            <SparklesIcon size={24} className="text-indigo-600" /> AI Photo Enhancer
          </h2>
          <button onClick={onClose} aria-label="Close" className="rounded-2xl p-2 text-slate-400 hover:bg-slate-100">
            <XIcon size={24} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6">
          <div className="relative overflow-hidden rounded-3xl bg-slate-100 ring-1 ring-slate-200">
            <img src={toDataUrl(current)} alt="Prescription being enhanced" className="max-h-[42vh] w-full object-contain" />
            {busy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/75 backdrop-blur-sm">
                <span className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
                <span className="text-base font-bold text-indigo-700">Enhancing…</span>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                disabled={busy}
                onClick={() => run(p.prompt)}
                className="rounded-full bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
          </div>

          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(prompt);
            }}
          >
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Or describe an edit…"
              maxLength={300}
              disabled={busy}
              className="min-w-0 flex-1 rounded-2xl border border-slate-200 px-4 py-3 text-base font-semibold outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
            />
            <button
              type="submit"
              disabled={busy || !prompt.trim()}
              className="rounded-2xl bg-indigo-600 px-5 font-black text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              Apply
            </button>
          </form>
          {error && <p className="mt-3 rounded-2xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
        </div>

        <div className="flex gap-3 p-6">
          <button onClick={onClose} className="flex-1 rounded-2xl bg-slate-100 py-4 text-lg font-black text-slate-600 hover:bg-slate-200">
            Cancel
          </button>
          <button
            disabled={!changed || busy}
            onClick={() => onApply(current)}
            className="flex-1 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-700 py-4 text-lg font-black text-white disabled:opacity-40"
          >
            Use this photo
          </button>
        </div>
      </div>
    </div>
  );
}
