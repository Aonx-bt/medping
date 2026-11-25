import { useEffect } from 'react';
import { ChevronRightIcon, XIcon } from './Icons';
import { Callout } from './ui';

export type HelpTarget = 'PROFILES' | 'DASHBOARD' | 'AGENT' | 'SCHEDULER' | 'COMPLIANCE' | 'VOICE_HUB';

const STEPS: { icon: string; title: string; text: string; where: string; target: HelpTarget }[] = [
  {
    icon: '👩‍⚕️',
    title: 'Talk to Nurse Vidya',
    text: 'Vidya asks whether the medicine was taken, how you feel, any side effects and your discomfort – in English, Hindi or 9 more Indian languages – then marks the dose as taken.',
    where: 'Home → green card',
    target: 'AGENT',
  },
  {
    icon: '🩺',
    title: "Today's schedule",
    text: 'Every medicine for today with its status: Taken, Pending or Missed. Tap a medicine to change its time or delete it.',
    where: 'Home',
    target: 'DASHBOARD',
  },
  {
    icon: '➕',
    title: 'Add a medicine',
    text: 'Snap a photo of the prescription and Sarvam Vision reads every medicine, dose and timing – or type it in yourself.',
    where: 'Add Med (bottom bar)',
    target: 'SCHEDULER',
  },
  {
    icon: '📊',
    title: 'Weekly stats',
    text: 'A one-line summary of progress, the 7-day adherence chart, and logs of every dose taken or missed.',
    where: 'Stats (bottom bar)',
    target: 'COMPLIANCE',
  },
  {
    icon: '📞',
    title: 'Call history',
    text: "Every call with Nurse Vidya, with the outcome and how the patient was feeling. Tap a call to see the details.",
    where: 'Home → Calls',
    target: 'VOICE_HUB',
  },
  {
    icon: '👥',
    title: 'Patients',
    text: 'Care for more than one person. Add a new patient or switch between them.',
    where: 'Switch (top right)',
    target: 'PROFILES',
  },
];

export default function HelpGuide({ onClose, onGo }: { onClose: () => void; onGo: (t: HelpTarget) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={onClose}>
      <div
        className="animate-slide-up flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="help-title" className="text-[19px] font-semibold text-ink">
            ❓ How to use MedPing
          </h2>
          <button onClick={onClose} aria-label="Close help" className="rounded-md p-2 text-ink-3 hover:bg-hover">
            <XIcon size={20} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          <p className="elderly-text text-ink-2">MedPing is an AI nurse for elders. Here's where everything is:</p>
          <ol className="mt-3 border-t border-line">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-b border-line">
                <div className="flex gap-3 px-1 py-3.5">
                  <span className="w-8 shrink-0 text-center text-[24px]" aria-hidden="true">
                    {s.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-semibold text-ink">
                      {i + 1}. {s.title}
                    </p>
                    <p className="mt-0.5 text-[16px] leading-6 text-ink-2">{s.text}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="rounded-[4px] bg-n-gray-bg px-2 py-0.5 text-[14px] text-n-gray">📍 {s.where}</span>
                      <button
                        onClick={() => onGo(s.target)}
                        className="inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 text-[15px] font-medium text-accent hover:bg-n-blue-bg"
                      >
                        Show me <ChevronRightIcon size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <Callout icon="🔒" className="mt-4">
            <span className="text-[16px]">Everything you enter is saved only in this browser.</span>
          </Callout>
        </div>
      </div>
    </div>
  );
}
