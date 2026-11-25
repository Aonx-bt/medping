import { useState } from 'react';
import { enhanceImage, toDataUrl, type Enhancement, type InlineImage } from '../lib/image';
import { XIcon } from './Icons';
import { Button } from './ui';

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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="editor-title">
      <div className="animate-slide-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="editor-title" className="text-[19px] font-semibold text-ink">
            ✨ Photo enhancer
          </h2>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-2 text-ink-3 hover:bg-hover">
            <XIcon size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="relative overflow-hidden rounded-md border border-line bg-wash">
            <img src={toDataUrl(current)} alt="Prescription being enhanced" className="max-h-[48vh] w-full object-contain" />
            {busy && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/60">
                <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-line border-t-accent" />
              </div>
            )}
          </div>

          <p className="mt-4 text-[15px] text-ink-2">Tap a fix – you can combine them. Then scan again.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Button key={p.kind} variant="secondary" size="sm" disabled={busy} onClick={() => void run(p)}>
                {p.label}
              </Button>
            ))}
            {applied.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setCurrent(image);
                  setApplied([]);
                }}
              >
                Reset
              </Button>
            )}
          </div>
          {applied.length > 0 && <p className="mt-3 text-[15px] text-ink-2">Applied: {applied.join(' → ')}</p>}
          {error && <p className="mt-3 rounded-md bg-n-red-bg p-3 text-[15px] text-n-red">{error}</p>}
        </div>

        <div className="flex gap-2 border-t border-line px-5 py-3">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" disabled={!applied.length || busy} onClick={() => onApply(current)}>
            Use &amp; scan again
          </Button>
        </div>
      </div>
    </div>
  );
}
