import { useEffect, useRef, useState } from 'react';
import type { Medicine, Patient } from '../types';
import { formatTime } from '../lib/time';
import { blobToBase64, recordUtterance, supportedRecordingType, type RecordingHandle } from '../lib/recorder';
import {
  AGENT_LANGUAGES,
  languageName,
  VaidyaAgentService,
  type AgentContext,
  type AgentMessage,
  type CallOutcome,
} from '../services/vaidyaAgentService';
import { AlertIcon, CheckIcon, MicIcon, PhoneIcon, PhoneOffIcon, PillIcon, XIcon } from './Icons';

interface Props {
  patient: Patient;
  initialMedicine: Medicine;
  onClose: () => void;
  onResult: (medicine: Medicine, outcome: CallOutcome) => void;
}

type Phase = 'setup' | 'connecting' | 'speaking' | 'listening' | 'thinking' | 'summarizing' | 'done' | 'error';

interface Line {
  who: 'agent' | 'patient' | 'event';
  text: string;
  lang?: string | null;
}

const NO_RESPONSE = '(The patient did not respond.)';
const UNCLEAR = '(The patient said something, but it could not be heard clearly.)';

export default function VoiceAgent({ patient, initialMedicine, onClose, onResult }: Props) {
  const [medId, setMedId] = useState(initialMedicine.id);
  const [language, setLanguage] = useState('en-IN');
  const [phase, setPhase] = useState<Phase>('setup');
  const [lines, setLines] = useState<Line[]>([]);
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);

  const medicine = patient.medicines.find((m) => m.id === medId) ?? initialMedicine;

  // Live call resources, kept in refs so End call can tear everything down from anywhere.
  const session = useRef<{ cancelled: boolean } | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recording = useRef<RecordingHandle | null>(null);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const typedAnswer = useRef<((text: string) => void) | null>(null);
  const history = useRef<AgentMessage[]>([]);
  const transcriptEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines, phase]);
  useEffect(() => () => teardown(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function teardown() {
    if (session.current) session.current.cancelled = true;
    recording.current?.cancel();
    try {
      playing.current?.stop();
    } catch {
      /* already stopped */
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    void audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    stream.current = null;
  }

  const context = (): AgentContext => ({
    patient_name: patient.name.split(' ')[0],
    medicine_name: medicine.name,
    dosage: medicine.dosage,
    timing: `${medicine.timing.toLowerCase()} dose, ${formatTime(medicine.timeSlot)}`,
  });

  async function play(base64: string, ctx: AudioContext) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const buffer = await ctx.decodeAudioData(bytes.buffer);
    await new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = () => resolve();
      playing.current = src;
      src.start();
    });
    playing.current = null;
  }

  /** Waits for the patient's answer: a recording, typed text, or null for silence. */
  function patientInput(ctx: AudioContext, useText: boolean): Promise<{ audio?: Blob; mimeType?: string; text?: string } | null> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (v: { audio?: Blob; mimeType?: string; text?: string } | null) => {
        if (settled) return;
        settled = true;
        typedAnswer.current = null;
        recording.current = null;
        resolve(v);
      };
      typedAnswer.current = (text) => {
        recording.current?.cancel();
        done({ text });
      };
      if (useText || !stream.current) return; // wait for typing
      setHeard(false);
      const rec = recordUtterance(stream.current, ctx, { onLevel: setLevel, onSpeechStart: () => setHeard(true) });
      recording.current = rec;
      rec.result.then((u) => done(u ? { audio: u.blob, mimeType: u.mimeType } : null));
    });
  }

  async function start() {
    setError(null);
    setNote(null);
    setLines([]);
    history.current = [];
    const self = { cancelled: false };
    session.current = self;
    setPhase('connecting');

    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    audioCtx.current = ctx;
    await ctx.resume().catch(() => {});

    let useText = textMode;
    if (!useText) {
      if (!navigator.mediaDevices?.getUserMedia || supportedRecordingType() === null) {
        useText = true;
        setNote('This browser cannot record audio – type your answers instead.');
      } else {
        try {
          stream.current = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
        } catch {
          useText = true;
          setNote('Microphone access was blocked – type your answers instead.');
        }
      }
      setTextMode(useText);
    }

    const ctxVars = context();
    let lastLanguage: string | null = null;
    let silences = 0;

    try {
      let res = await VaidyaAgentService.turn({ context: ctxVars, history: [], startLanguage: language, lastLanguage });
      while (!self.cancelled) {
        if (res.reply) {
          history.current.push({ role: 'assistant', content: res.reply });
          setLines((l) => [...l, { who: 'agent', text: res.reply!, lang: res.replyLanguage }]);
        }
        if (res.audio) {
          setPhase('speaking');
          await play(res.audio, ctx);
        }
        if (self.cancelled || res.end) break;

        setPhase('listening');
        const input = await patientInput(ctx, useText);
        if (self.cancelled) break;
        setPhase('thinking');

        if (input?.audio) {
          res = await VaidyaAgentService.turn({
            context: ctxVars,
            history: history.current,
            startLanguage: language,
            lastLanguage,
            audio: { data: await blobToBase64(input.audio), mimeType: input.mimeType ?? 'audio/webm' },
          });
          if (!res.reply) {
            // Speech was too unclear to transcribe: tell the agent, so it can ask again.
            res = await VaidyaAgentService.turn({ context: ctxVars, history: history.current, startLanguage: language, lastLanguage, text: UNCLEAR });
            history.current.push({ role: 'user', content: UNCLEAR });
            setLines((l) => [...l, { who: 'event', text: "Vaidya couldn't hear that clearly" }]);
            continue;
          }
          silences = 0;
        } else {
          const text = input?.text ?? NO_RESPONSE;
          if (!input) silences++;
          res = await VaidyaAgentService.turn({ context: ctxVars, history: history.current, startLanguage: language, lastLanguage, text });
          if (!input) setLines((l) => [...l, { who: 'event', text: silences > 1 ? 'No answer again' : 'No answer' }]);
        }

        const said = res.transcript ?? input?.text ?? NO_RESPONSE;
        history.current.push({ role: 'user', content: said });
        lastLanguage = res.userLanguage ?? lastLanguage;
        if (input && said !== NO_RESPONSE) setLines((l) => [...l, { who: 'patient', text: said, lang: input.audio ? res.userLanguage : null }]);
      }
    } catch (e) {
      if (self.cancelled) return;
      teardown();
      setError(e instanceof Error ? e.message : 'The call was interrupted.');
      setPhase('error');
      return;
    }

    if (self.cancelled) return;
    await finish();
  }

  async function finish() {
    teardown();
    const convo = history.current;
    if (!convo.some((m) => m.role === 'user')) {
      onClose();
      return;
    }
    setPhase('summarizing');
    let result: CallOutcome;
    try {
      result = await VaidyaAgentService.outcome(context(), convo);
    } catch {
      result = {
        took_medicine: 'unclear',
        feeling: '',
        side_effects: [],
        discomfort_score: null,
        language: '',
        follow_up_needed: true,
        summary: 'The conversation ended, but the outcome could not be summarised.',
      };
    }
    setOutcome(result);
    setPhase('done');
    onResult(medicine, result);
  }

  const inCall = ['connecting', 'speaking', 'listening', 'thinking'].includes(phase);
  const status: Record<Phase, string> = {
    setup: '',
    connecting: 'Connecting…',
    speaking: 'Vaidya is speaking',
    listening: textMode ? 'Your turn – type your answer' : heard ? 'Listening…' : 'Your turn – please speak',
    thinking: 'Vaidya is thinking…',
    summarizing: 'Writing up the call…',
    done: 'Call ended',
    error: 'Call failed',
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-slate-950/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Vaidya voice agent">
      <div className="animate-slide-up flex h-full w-full max-w-lg flex-col bg-gradient-to-b from-slate-900 to-slate-950 text-white">
        {/* Header */}
        <div className="flex flex-col items-center px-6 pt-10 text-center">
          <div className="relative">
            {(phase === 'speaking' || phase === 'connecting') && <span className="animate-ring absolute inset-0 rounded-full bg-blue-500" />}
            <span
              className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 shadow-xl shadow-blue-600/40 transition-transform duration-75"
              style={{ transform: phase === 'listening' ? `scale(${1 + level * 0.25})` : undefined }}
            >
              <PillIcon size={44} />
            </span>
          </div>
          <p className="mt-4 text-2xl font-black">Vaidya</p>
          <p className="text-sm font-semibold text-slate-400">Multilingual medicine reminder · Sarvam AI</p>
          {phase !== 'setup' && (
            <p className="mt-2 text-base font-bold text-blue-300" aria-live="polite">
              {status[phase]}
            </p>
          )}
        </div>

        {/* Setup */}
        {phase === 'setup' && (
          <div className="mt-8 flex-1 space-y-5 overflow-y-auto px-6">
            <p className="text-center text-base font-medium text-slate-300">
              Vaidya will talk with you about your medicine, just like a phone call. Answer out loud in English, Hindi or another Indian language –
              Vaidya replies in the language you speak.
            </p>
            <div>
              <label htmlFor="agent-med" className="mb-2 block text-sm font-bold uppercase tracking-wider text-slate-400">
                Medicine
              </label>
              <select
                id="agent-med"
                value={medId}
                onChange={(e) => setMedId(e.target.value)}
                className="w-full rounded-2xl bg-white/10 px-4 py-4 text-lg font-bold text-white outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-blue-400"
              >
                {patient.medicines.map((m) => (
                  <option key={m.id} value={m.id} className="text-slate-900">
                    {m.name} {m.dosage} – {formatTime(m.timeSlot)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="agent-lang" className="mb-2 block text-sm font-bold uppercase tracking-wider text-slate-400">
                Vaidya starts in
              </label>
              <select
                id="agent-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-2xl bg-white/10 px-4 py-4 text-lg font-bold text-white outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-blue-400"
              >
                {AGENT_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="text-slate-900">
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-3 text-base font-semibold text-slate-300">
              <input type="checkbox" checked={textMode} onChange={(e) => setTextMode(e.target.checked)} className="h-5 w-5 accent-blue-500" />
              I can't use a microphone – let me type
            </label>
          </div>
        )}

        {/* Transcript */}
        {phase !== 'setup' && phase !== 'done' && (
          <div className="mt-6 flex-1 space-y-3 overflow-y-auto px-6" aria-live="polite">
            {lines.map((l, i) =>
              l.who === 'event' ? (
                <p key={i} className="text-center text-sm font-semibold italic text-slate-500">
                  {l.text}
                </p>
              ) : (
                <div key={i} className={`flex flex-col ${l.who === 'patient' ? 'items-end' : 'items-start'}`}>
                  <p
                    className={`max-w-[85%] rounded-3xl px-4 py-3 text-lg font-semibold leading-snug ${
                      l.who === 'agent' ? 'rounded-bl-md bg-white/10' : 'rounded-br-md bg-blue-600'
                    }`}
                  >
                    {l.text}
                  </p>
                  {l.lang && l.lang !== 'en-IN' && <span className="mt-1 px-2 text-xs font-bold text-slate-500">{languageName(l.lang)}</span>}
                </div>
              ),
            )}
            {(phase === 'thinking' || phase === 'connecting' || phase === 'summarizing') && (
              <div className="flex gap-1.5 px-2 py-3" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2.5 w-2.5 animate-bounce rounded-full bg-slate-500" style={{ animationDelay: `${i * 150}ms` }} />
                ))}
              </div>
            )}
            {note && <p className="text-center text-sm font-semibold text-amber-300">{note}</p>}
            <div ref={transcriptEnd} />
          </div>
        )}

        {/* Outcome */}
        {phase === 'done' && outcome && <OutcomeView outcome={outcome} medicine={medicine} />}

        {phase === 'error' && (
          <div className="mx-6 mt-4 rounded-3xl bg-rose-500/15 p-4 text-base font-semibold text-rose-200 ring-1 ring-rose-400/30">
            <AlertIcon size={20} className="mb-1 inline" /> {error}
          </div>
        )}

        {/* Controls */}
        <div className="space-y-3 px-6 pb-8 pt-4" style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}>
          {phase === 'listening' && !textMode && (
            <button
              onClick={() => recording.current?.finish()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/15 py-4 text-lg font-black hover:bg-white/25"
            >
              <MicIcon size={22} className={heard ? 'animate-pulse text-emerald-300' : ''} /> I'm done speaking
            </button>
          )}
          {phase === 'listening' && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!typed.trim()) return;
                typedAnswer.current?.(typed.trim());
                setTyped('');
              }}
            >
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={textMode ? 'Type your answer…' : 'Or type your answer…'}
                autoFocus={textMode}
                maxLength={300}
                className="min-w-0 flex-1 rounded-2xl bg-white/10 px-4 py-3.5 text-base font-semibold text-white outline-none ring-1 ring-white/15 placeholder:text-slate-500 focus:ring-2 focus:ring-blue-400"
              />
              <button type="submit" disabled={!typed.trim()} className="rounded-2xl bg-blue-600 px-5 font-black disabled:opacity-40">
                Send
              </button>
            </form>
          )}

          {phase === 'setup' && (
            <div className="flex gap-3">
              <button onClick={onClose} className="rounded-2xl bg-white/10 px-5 text-slate-300 hover:bg-white/15" aria-label="Close">
                <XIcon size={22} />
              </button>
              <button
                onClick={() => void start()}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-4 text-xl font-black shadow-lg shadow-emerald-500/30 hover:bg-emerald-600"
              >
                <PhoneIcon size={24} /> Start conversation
              </button>
            </div>
          )}
          {inCall && (
            <button
              onClick={() => void finish()}
              className="mx-auto flex items-center justify-center gap-2 rounded-full bg-rose-500 px-8 py-4 text-lg font-black hover:bg-rose-600"
            >
              <PhoneOffIcon size={22} /> End call
            </button>
          )}
          {(phase === 'done' || phase === 'error') && (
            <div className="flex gap-3">
              {phase === 'error' && (
                <button onClick={() => setPhase('setup')} className="flex-1 rounded-2xl bg-white/10 py-4 text-lg font-black hover:bg-white/15">
                  Try again
                </button>
              )}
              <button onClick={onClose} className="flex-1 rounded-2xl bg-white py-4 text-lg font-black text-slate-900 hover:bg-slate-200">
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function OutcomeView({ outcome, medicine }: { outcome: CallOutcome; medicine: Medicine }) {
  const taken = outcome.took_medicine === 'yes';
  return (
    <div className="mt-6 flex-1 space-y-4 overflow-y-auto px-6">
      <div className={`flex items-center gap-3 rounded-3xl p-4 ${taken ? 'bg-emerald-500/15 ring-1 ring-emerald-400/30' : 'bg-amber-500/15 ring-1 ring-amber-400/30'}`}>
        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${taken ? 'bg-emerald-500' : 'bg-amber-500'}`}>
          {taken ? <CheckIcon size={26} /> : <AlertIcon size={24} />}
        </span>
        <div>
          <p className="text-lg font-black">{taken ? `${medicine.name} marked as taken` : `${medicine.name} not confirmed`}</p>
          {!taken && <p className="text-sm font-semibold text-amber-200">Vaidya will check in again in about 10 minutes.</p>}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Feeling</dt>
          <dd className="mt-1 text-lg font-black capitalize">{outcome.feeling || '—'}</dd>
        </div>
        <div className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Discomfort</dt>
          <dd className="mt-1 text-lg font-black">{outcome.discomfort_score === null ? '—' : `${outcome.discomfort_score} / 10`}</dd>
          {outcome.discomfort_score !== null && (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full ${outcome.discomfort_score >= 7 ? 'bg-rose-500' : outcome.discomfort_score >= 4 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                style={{ width: `${outcome.discomfort_score * 10}%` }}
              />
            </div>
          )}
        </div>
      </dl>

      <div className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Side effects</p>
        {outcome.side_effects.length ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {outcome.side_effects.map((s) => (
              <span key={s} className="rounded-full bg-rose-500/20 px-3 py-1 text-sm font-bold text-rose-200">
                {s}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-lg font-black">None reported</p>
        )}
      </div>

      {outcome.summary && (
        <div className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Summary{outcome.language ? ` · spoke ${outcome.language}` : ''}
          </p>
          <p className="mt-1 text-base font-medium text-slate-200">{outcome.summary}</p>
        </div>
      )}
    </div>
  );
}
