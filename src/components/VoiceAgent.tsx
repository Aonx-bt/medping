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
import { MicIcon, PhoneIcon, PhoneOffIcon, XIcon } from './Icons';
import { Button, Callout, Tag, fieldClass, labelClass } from './ui';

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

const LANG_KEY = 'medping_agent_language';
const NO_RESPONSE = '(The patient did not respond.)';
const UNCLEAR = '(The patient said something, but it could not be heard clearly.)';

export default function VoiceAgent({ patient, initialMedicine, onClose, onResult }: Props) {
  const [medId, setMedId] = useState(initialMedicine.id);
  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      return AGENT_LANGUAGES.some((l) => l.code === saved) ? saved! : 'en-IN';
    } catch {
      return 'en-IN';
    }
  });
  const setLanguage = (code: string) => {
    setLanguageState(code);
    try {
      localStorage.setItem(LANG_KEY, code);
    } catch {
      /* private mode */
    }
  };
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
            setLines((l) => [...l, { who: 'event', text: "Vidya couldn't hear that clearly" }]);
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
    speaking: 'Vidya is speaking',
    listening: textMode ? 'Your turn – type your answer' : heard ? 'Listening…' : 'Your turn – please speak',
    thinking: 'Vidya is thinking…',
    summarizing: 'Writing up the call…',
    done: 'Call ended',
    error: 'Call failed',
  };
  const statusColor = phase === 'error' ? 'red' : phase === 'listening' ? 'green' : phase === 'done' ? 'gray' : 'blue';

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink/30" role="dialog" aria-modal="true" aria-label="Nurse Vidya voice agent">
      <div className="animate-slide-up flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <span className="text-[15px] text-ink-2">MedPing / Nurse Vidya</span>
          {!inCall && phase !== 'summarizing' && (
            <button onClick={onClose} aria-label="Close Nurse Vidya" className="rounded-md p-2 text-ink-3 hover:bg-hover">
              <XIcon size={20} />
            </button>
          )}
        </div>

        <div className="flex flex-col items-center px-6 pt-8 text-center">
          <div className="relative">
            {(phase === 'speaking' || phase === 'connecting') && <span className="animate-ring absolute inset-0 rounded-full bg-n-pink-bg" />}
            {phase === 'listening' && (
              <span className="absolute inset-0 rounded-full bg-n-green-bg transition-transform duration-75" style={{ transform: `scale(${1 + level * 0.45})` }} />
            )}
            <span className="relative flex h-24 w-24 items-center justify-center rounded-full border border-line bg-n-pink-bg text-[52px]">👩‍⚕️</span>
          </div>
          <p className="mt-4 text-[26px] font-bold tracking-tight text-ink">Nurse Vidya</p>
          <p className="text-[16px] text-ink-2">Your medicine nurse · Sarvam AI</p>
          {phase !== 'setup' && (
            <p className="mt-3" aria-live="polite">
              <Tag color={statusColor}>{status[phase]}</Tag>
            </p>
          )}
        </div>

        {/* Setup */}
        {phase === 'setup' && (
          <div className="mt-7 flex-1 space-y-5 overflow-y-auto px-6">
            <fieldset>
              <legend className="mb-2 text-[19px] font-semibold text-ink">Choose your language</legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Conversation language">
                {AGENT_LANGUAGES.map((l) => {
                  const [native, english] = l.label.includes(' · ') ? l.label.split(' · ') : [l.label, ''];
                  const selected = language === l.code;
                  return (
                    <button
                      key={l.code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setLanguage(l.code)}
                      className={`flex min-h-16 flex-col items-start justify-center rounded-md border px-3.5 py-2 text-left transition-colors ${
                        selected ? 'border-accent bg-n-blue-bg ring-1 ring-accent' : 'border-line bg-white hover:bg-hover'
                      }`}
                    >
                      <span className={`text-[20px] font-semibold leading-7 ${selected ? 'text-n-blue' : 'text-ink'}`}>{native}</span>
                      {english && <span className="text-[14px] text-ink-2">{english}</span>}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[15px] text-ink-2">Vidya will speak this language. If you answer in another one, she switches to it.</p>
            </fieldset>
            <div>
              <label htmlFor="agent-med" className={labelClass}>
                Medicine
              </label>
              <select id="agent-med" value={medId} onChange={(e) => setMedId(e.target.value)} className={fieldClass}>
                {patient.medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.dosage} – {formatTime(m.timeSlot)}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-3 text-[17px] text-ink">
              <input type="checkbox" checked={textMode} onChange={(e) => setTextMode(e.target.checked)} className="h-5 w-5 accent-accent" />
              I can't use a microphone – let me type
            </label>
          </div>
        )}

        {/* Transcript */}
        {phase !== 'setup' && phase !== 'done' && (
          <div className="mt-6 flex-1 space-y-4 overflow-y-auto px-6" aria-live="polite">
            {lines.map((l, i) =>
              l.who === 'event' ? (
                <p key={i} className="text-center text-[15px] italic text-ink-3">
                  {l.text}
                </p>
              ) : l.who === 'agent' ? (
                <div key={i} className="flex gap-2.5">
                  <span className="mt-0.5 text-[20px]" aria-hidden="true">
                    👩‍⚕️
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-ink-2">
                      Vidya{l.lang && l.lang !== 'en-IN' ? ` · ${languageName(l.lang)}` : ''}
                    </p>
                    <p className="elderly-text text-ink">{l.text}</p>
                  </div>
                </div>
              ) : (
                <div key={i} className="flex flex-col items-end">
                  <p className="max-w-[85%] rounded-lg bg-wash px-4 py-2.5 elderly-text text-ink">{l.text}</p>
                  <span className="mt-1 px-1 text-[13px] text-ink-3">You{l.lang && l.lang !== 'en-IN' ? ` · ${languageName(l.lang)}` : ''}</span>
                </div>
              ),
            )}
            {(phase === 'thinking' || phase === 'connecting' || phase === 'summarizing') && (
              <div className="flex gap-1.5 px-9 py-2" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${i * 150}ms` }} />
                ))}
              </div>
            )}
            {note && <Callout icon="ℹ️" color="yellow">{note}</Callout>}
            <div ref={transcriptEnd} />
          </div>
        )}

        {/* Outcome */}
        {phase === 'done' && outcome && <OutcomeView outcome={outcome} medicine={medicine} />}

        {phase === 'error' && (
          <div className="px-6 pt-6">
            <Callout icon="❗" color="red">
              {error}
            </Callout>
          </div>
        )}

        {/* Controls */}
        <div className="space-y-2.5 border-t border-line px-5 pt-4" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
          {phase === 'listening' && !textMode && (
            <Button variant="secondary" size="lg" className="w-full" onClick={() => recording.current?.finish()}>
              <MicIcon size={20} className={heard ? 'animate-pulse text-n-green' : 'text-ink-3'} /> I'm done speaking
            </Button>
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
                className={fieldClass}
              />
              <Button type="submit" disabled={!typed.trim()}>
                Send
              </Button>
            </form>
          )}

          {phase === 'setup' && (
            <Button size="lg" className="w-full" onClick={() => void start()}>
              <PhoneIcon size={20} /> Start in {AGENT_LANGUAGES.find((l) => l.code === language)?.label.split(' · ')[0] ?? 'English'}
            </Button>
          )}
          {inCall && (
            <Button variant="danger" size="lg" className="w-full" onClick={() => void finish()}>
              <PhoneOffIcon size={20} /> End call
            </Button>
          )}
          {(phase === 'done' || phase === 'error') && (
            <div className="flex gap-2">
              {phase === 'error' && (
                <Button variant="secondary" size="lg" className="flex-1" onClick={() => setPhase('setup')}>
                  Try again
                </Button>
              )}
              <Button size="lg" className="flex-1" onClick={onClose}>
                Close
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function OutcomeView({ outcome, medicine }: { outcome: CallOutcome; medicine: Medicine }) {
  const taken = outcome.took_medicine === 'yes';
  const d = outcome.discomfort_score;
  return (
    <div className="mt-6 flex-1 space-y-5 overflow-y-auto px-6">
      <Callout icon={taken ? '✅' : '⏳'} color={taken ? 'green' : 'orange'}>
        <p className="font-semibold">{taken ? `${medicine.name} marked as taken` : `${medicine.name} not confirmed yet`}</p>
        {!taken && <p className="text-ink-2">Vidya will check in again in about 10 minutes.</p>}
      </Callout>

      <dl className="grid grid-cols-[8.5rem_1fr] items-center gap-x-2 gap-y-3 text-[17px]">
        <dt className="text-ink-2">Feeling</dt>
        <dd className="text-ink first-letter:uppercase">{outcome.feeling || '—'}</dd>
        <dt className="text-ink-2">Side effects</dt>
        <dd className="flex flex-wrap gap-1.5">
          {outcome.side_effects.length ? outcome.side_effects.map((s) => <Tag key={s} color="red">{s}</Tag>) : <span className="text-ink">None reported</span>}
        </dd>
        <dt className="text-ink-2">Discomfort</dt>
        <dd>{d === null ? '—' : <Tag color={d >= 7 ? 'red' : d >= 4 ? 'orange' : 'green'}>{d} / 10</Tag>}</dd>
        {outcome.language && (
          <>
            <dt className="text-ink-2">Language</dt>
            <dd className="text-ink">{outcome.language}</dd>
          </>
        )}
      </dl>

      {outcome.summary && (
        <div>
          <p className="text-[15px] font-medium text-ink-2">Summary</p>
          <p className="mt-1 elderly-text text-ink">{outcome.summary}</p>
        </div>
      )}
    </div>
  );
}
