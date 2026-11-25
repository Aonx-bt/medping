import { useEffect, useRef, useState } from 'react';
import type { Medicine, Patient } from '../types';
import { GeminiService, playPcm } from '../services/geminiService';
import { classifyReply } from '../lib/intent';
import { MicIcon, PhoneOffIcon, PillIcon } from './Icons';

/* Minimal Web Speech API typings (not in TypeScript's DOM lib). */
interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;
const SpeechRecognitionImpl: RecognitionCtor | undefined =
  typeof window !== 'undefined'
    ? ((window as unknown as Record<string, RecognitionCtor | undefined>).SpeechRecognition ??
      (window as unknown as Record<string, RecognitionCtor | undefined>).webkitSpeechRecognition)
    : undefined;

export interface BrowserCallResult {
  confirmed: boolean;
  summary: string;
}

interface Props {
  patient: Patient;
  medicine: Medicine;
  onClose: () => void;
  onResult: (result: BrowserCallResult) => void;
}

type Phase = 'ringing' | 'speaking' | 'listening' | 'ended';
interface Line {
  who: 'agent' | 'patient';
  text: string;
}

const LISTEN_TIMEOUT_MS = 9000;

export default function BrowserCall({ patient, medicine, onClose, onResult }: Props) {
  const [phase, setPhase] = useState<Phase>('ringing');
  const [lines, setLines] = useState<Line[]>([]);
  const [interim, setInterim] = useState('');
  const [micNote, setMicNote] = useState<string | null>(SpeechRecognitionImpl ? null : 'Voice input is not supported in this browser – tap an answer below.');
  const [seconds, setSeconds] = useState(0);

  const audioCtx = useRef<AudioContext | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const answer = useRef<((text: string) => void) | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const firstName = patient.name.split(' ')[0];
  const medLabel = `${medicine.name}${medicine.dosage ? ` ${medicine.dosage}` : ''}`;

  useEffect(() => {
    if (phase === 'ringing' || phase === 'ended') return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    const self = { cancelled: false };
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx.current = AC ? new AC() : null;

    const say = async (text: string) => {
      if (self.cancelled) return;
      setPhase('speaking');
      setLines((l) => [...l, { who: 'agent', text }]);
      try {
        if (!audioCtx.current) throw new Error('no audio');
        const pcm = await GeminiService.generateReminderAudio(text);
        if (self.cancelled) return;
        await playPcm(pcm, audioCtx.current);
      } catch {
        await speakWithBrowser(text);
      }
    };

    const speakWithBrowser = (text: string) =>
      new Promise<void>((resolve) => {
        if (!('speechSynthesis' in window) || self.cancelled) return resolve();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.92;
        u.onend = () => resolve();
        u.onerror = () => resolve();
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        setTimeout(resolve, Math.max(4000, text.length * 90)); // safety net if onend never fires
      });

    const listen = () =>
      new Promise<string>((resolve) => {
        if (self.cancelled) return resolve('');
        setPhase('listening');
        setInterim('');
        let settled = false;
        const finish = (text: string) => {
          if (settled) return;
          settled = true;
          answer.current = null;
          clearTimeout(timer);
          recognition.current?.abort();
          recognition.current = null;
          setInterim('');
          resolve(text);
        };
        answer.current = finish;
        const timer = setTimeout(() => finish(''), LISTEN_TIMEOUT_MS + (SpeechRecognitionImpl ? 0 : 20_000));

        if (!SpeechRecognitionImpl) return;
        const rec = new SpeechRecognitionImpl();
        rec.lang = navigator.language || 'en-US';
        rec.interimResults = true;
        rec.continuous = false;
        let heard = '';
        rec.onresult = (e) => {
          let text = '';
          for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
          heard = text;
          setInterim(text);
          const last = e.results[e.results.length - 1];
          if (last?.isFinal) finish(text);
        };
        rec.onerror = (e) => {
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
            setMicNote('Microphone access was blocked – tap an answer below instead.');
          }
        };
        rec.onend = () => {
          if (heard) finish(heard);
        };
        recognition.current = rec;
        try {
          rec.start();
        } catch {
          /* already started */
        }
      });

    const run = async () => {
      await new Promise((r) => setTimeout(r, 1400)); // ring
      await say(`Hello ${firstName}, this is MedPing, your medicine reminder. It's time for your ${medLabel}. Have you taken it?`);

      let reply = await listen();
      let intent = classifyReply(reply);
      if (reply) setLines((l) => [...l, { who: 'patient', text: reply }]);

      if (intent === 'unclear' && !self.cancelled) {
        await say(`Sorry, I didn't catch that. Have you taken your ${medicine.name}? Please say yes or no.`);
        reply = await listen();
        intent = classifyReply(reply);
        if (reply) setLines((l) => [...l, { who: 'patient', text: reply }]);
      }
      if (self.cancelled) return;

      const confirmed = intent === 'yes';
      await say(
        confirmed
          ? `Wonderful, thank you ${firstName}. I've marked your ${medicine.name} as taken. Have a lovely day!`
          : `That's alright. Please take your ${medLabel} now, with a glass of water. I'll check in again a little later. Take care!`,
      );
      if (self.cancelled) return;
      setPhase('ended');
      onResultRef.current({
        confirmed,
        summary: confirmed
          ? `${patient.name} confirmed they took ${medLabel} (browser call).`
          : intent === 'no'
            ? `${patient.name} said they have not taken ${medLabel} yet and was asked to take it now (browser call).`
            : `No clear answer from ${patient.name} about ${medLabel}; dose left pending (browser call).`,
      });
    };
    void run();

    return () => {
      self.cancelled = true;
      answer.current?.('');
      recognition.current?.abort();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      void audioCtx.current?.close();
    };
    // Runs once per opened call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusText =
    phase === 'ringing' ? 'Calling…' : phase === 'speaking' ? 'MedPing is speaking' : phase === 'listening' ? 'Listening – please answer' : 'Call ended';
  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-slate-950/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Browser reminder call">
      <div className="animate-slide-up flex h-full w-full max-w-lg flex-col bg-gradient-to-b from-slate-900 to-slate-950 px-6 pb-8 pt-12 text-white">
        <div className="flex flex-col items-center text-center">
          <div className="relative">
            {phase !== 'ended' && <span className="animate-ring absolute inset-0 rounded-full bg-blue-500" />}
            <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 shadow-xl shadow-blue-600/40">
              <PillIcon size={44} />
            </span>
          </div>
          <p className="mt-5 text-2xl font-black">MedPing Assistant</p>
          <p className="mt-1 text-base font-semibold text-slate-400" aria-live="polite">
            {statusText}
            {phase !== 'ringing' && ` · ${mmss}`}
          </p>
          <p className="mt-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-300">Browser demo call</p>
        </div>

        <div className="mt-8 flex-1 space-y-3 overflow-y-auto" aria-live="polite">
          {lines.map((l, i) => (
            <div key={i} className={`flex ${l.who === 'patient' ? 'justify-end' : 'justify-start'}`}>
              <p
                className={`max-w-[85%] rounded-3xl px-4 py-3 text-lg font-semibold leading-snug ${
                  l.who === 'agent' ? 'rounded-bl-md bg-white/10' : 'rounded-br-md bg-blue-600'
                }`}
              >
                {l.text}
              </p>
            </div>
          ))}
          {interim && (
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-3xl rounded-br-md bg-blue-600/50 px-4 py-3 text-lg font-semibold italic">{interim}</p>
            </div>
          )}
        </div>

        {phase === 'listening' && (
          <div className="mt-4 space-y-3">
            {SpeechRecognitionImpl && !micNote && (
              <p className="flex items-center justify-center gap-2 text-base font-bold text-blue-300">
                <MicIcon size={20} className="animate-pulse" /> Say “Yes, I took it” or “Not yet”
              </p>
            )}
            {micNote && <p className="text-center text-sm font-semibold text-amber-300">{micNote}</p>}
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => answer.current?.('Yes, I took it')}
                className="rounded-2xl bg-emerald-500 py-4 text-lg font-black hover:bg-emerald-600"
              >
                Yes, I took it
              </button>
              <button onClick={() => answer.current?.('Not yet')} className="rounded-2xl bg-white/15 py-4 text-lg font-black hover:bg-white/25">
                Not yet
              </button>
            </div>
          </div>
        )}

        <button
          onClick={onClose}
          className={`mx-auto mt-6 flex items-center justify-center gap-2 rounded-full px-8 py-4 text-lg font-black transition ${
            phase === 'ended' ? 'bg-white text-slate-900 hover:bg-slate-200' : 'bg-rose-500 hover:bg-rose-600'
          }`}
        >
          {phase === 'ended' ? 'Close' : <><PhoneOffIcon size={22} /> End call</>}
        </button>
      </div>
    </div>
  );
}
