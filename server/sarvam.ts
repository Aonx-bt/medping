import { HttpError, requireEnv } from './http.js';
import { fillPrompt, type CallContext } from './vaidyaPrompt.js';

const BASE = 'https://api.sarvam.ai';
const CHAT_MODEL = 'sarvam-105b-conversations'; // Sarvam's variant for real-time voice agents (no reasoning output)
const STT_MODEL = 'saaras:v4';
const TTS_MODEL = 'bulbul:v4-flash';
const FALLBACK_TTS_MODEL = 'bulbul:v3';

/** Vaidya's voice: a calm, medical-style persona (one voice across languages). */
function speakerFor(language: string): string {
  if (process.env.SARVAM_TTS_SPEAKER) return process.env.SARVAM_TTS_SPEAKER;
  return language === 'en-IN' ? 'ritu_en_medical' : 'ritu_hi_medical';
}
export const END_TOKEN = '[END_CALL]';

/** Languages Bulbul can speak. Speech-to-text understands more; replies are kept to these. */
export const VOICE_LANGUAGES: Record<string, string> = {
  'en-IN': 'English',
  'hi-IN': 'Hindi',
  'bn-IN': 'Bengali',
  'ta-IN': 'Tamil',
  'te-IN': 'Telugu',
  'kn-IN': 'Kannada',
  'ml-IN': 'Malayalam',
  'mr-IN': 'Marathi',
  'gu-IN': 'Gujarati',
  'pa-IN': 'Punjabi',
  'od-IN': 'Odia',
};

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const headers = () => ({ 'api-subscription-key': requireEnv('SARVAM_API_KEY') });

async function sarvamError(res: Response, what: string): Promise<HttpError> {
  const text = await res.text().catch(() => '');
  let detail = text;
  try {
    const j = JSON.parse(text);
    detail = j?.error?.message ?? j?.message ?? j?.detail ?? text;
  } catch {
    /* keep raw text */
  }
  if (res.status === 401 || res.status === 403) return new HttpError(502, `Sarvam rejected the API key (${what})`);
  if (res.status === 429) return new HttpError(429, 'Sarvam rate limit reached – please wait a moment and try again');
  return new HttpError(502, `Sarvam ${what} failed: ${String(detail).slice(0, 200) || res.status}`);
}

/* ------------------------------ Speech-to-text ------------------------------ */

const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };

export async function transcribe(audio: Buffer, mimeType: string): Promise<{ transcript: string; language: string | null }> {
  const type = mimeType.split(';')[0].trim() || 'audio/webm';
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audio)], { type }), `speech.${EXT[type] ?? 'webm'}`);
  form.append('model', STT_MODEL);
  form.append('mode', 'transcribe');
  form.append('language_code', 'unknown'); // auto-detect

  const res = await fetch(`${BASE}/speech-to-text`, { method: 'POST', headers: headers(), body: form });
  if (!res.ok) throw await sarvamError(res, 'speech-to-text');
  const body = (await res.json()) as { transcript?: string; language_code?: string | null };
  return { transcript: (body.transcript ?? '').trim(), language: body.language_code ?? null };
}

/* ---------------------------------- Chat ---------------------------------- */

function systemPrompt(ctx: CallContext, startLanguage: string, turns: number): string {
  const languages = Object.values(VOICE_LANGUAGES).join(', ');
  return `${fillPrompt(ctx)}

SECTION 6: VOICE APP RULES (follow these in addition to everything above)
- This is a live voice conversation. Your words are spoken aloud by a text-to-speech voice, so write plain spoken sentences only: no markdown, lists, emojis, or stage directions.
- Say at most two or three short sentences per turn, and ask one question at a time.
- You are a woman: a gentle, caring nurse. When you refer to yourself in Hindi, Marathi or any language with gendered verbs, use feminine forms (for example "कर रही हूँ", "समझती हूँ", "करूँगी").
- Multilingual: open the call in ${VOICE_LANGUAGES[startLanguage] ?? 'English'}. After that, always reply in the language the patient used in their most recent message, whichever of these it is: ${languages}. Write Indian languages in their native script. If the patient uses a language not in that list, reply in Hindi or English.
- Messages in parentheses describe what happened on the call, not words the patient said. If the patient does not respond twice in a row, use the unresponsive closing and end the call.
- When you say your final goodbye, put ${END_TOKEN} at the very end of that message. Never use ${END_TOKEN} otherwise.${
    turns >= 8 ? `\n- The call has gone on long enough: thank the patient warmly, close the call now, and end with ${END_TOKEN}.` : ''
  }`;
}

async function chat(body: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${BASE}/v1/chat/completions`, {
    method: 'POST',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: CHAT_MODEL, ...body }),
  });
  if (!res.ok) throw await sarvamError(res, 'chat');
  const json = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  // Defensive: drop any reasoning that leaks into the content.
  return (json.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

export async function agentReply(
  ctx: CallContext,
  history: ChatMessage[],
  startLanguage: string,
): Promise<{ reply: string; end: boolean }> {
  const patientTurns = history.filter((m) => m.role === 'user').length;
  const messages = [
    { role: 'system', content: systemPrompt(ctx, startLanguage, patientTurns) },
    // The API expects the conversation to start with a user turn.
    { role: 'user', content: '(The patient has picked up the call.)' },
    ...history,
  ];
  const raw = await chat({ messages, temperature: 0.5, max_tokens: 300 });
  const end = raw.includes(END_TOKEN);
  const reply = raw
    .replaceAll(END_TOKEN, '')
    .replace(/[*_#`]/g, '')
    .trim();
  if (!reply) throw new HttpError(502, 'Sarvam returned an empty reply');
  return { reply, end };
}

/* ----------------------------- Text-to-speech ----------------------------- */

const SCRIPTS: [RegExp, string][] = [
  [/[ऀ-ॿ]/g, 'hi-IN'],
  [/[ঀ-৿]/g, 'bn-IN'],
  [/[਀-੿]/g, 'pa-IN'],
  [/[઀-૿]/g, 'gu-IN'],
  [/[଀-୿]/g, 'od-IN'],
  [/[஀-௿]/g, 'ta-IN'],
  [/[ఀ-౿]/g, 'te-IN'],
  [/[ಀ-೿]/g, 'kn-IN'],
  [/[ഀ-ൿ]/g, 'ml-IN'],
];

/** Picks the TTS language from the reply's dominant script (Marathi shares Devanagari with Hindi). */
export function speechLanguageFor(text: string, hint: string | null): string {
  let best = 'en-IN';
  let bestCount = 0;
  for (const [re, code] of SCRIPTS) {
    const n = text.match(re)?.length ?? 0;
    if (n > bestCount) {
      best = code;
      bestCount = n;
    }
  }
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (latin > bestCount) return 'en-IN';
  if (best === 'hi-IN' && hint === 'mr-IN') return 'mr-IN';
  return best;
}

export async function synthesize(text: string, language: string): Promise<string> {
  const lang = VOICE_LANGUAGES[language] ? language : 'en-IN';
  const request = (model: string, speaker: string) =>
    fetch(`${BASE}/text-to-speech`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: text.slice(0, 2400),
        language_code: lang,
        model,
        speaker,
        pace: 0.85, // unhurried, for elderly listeners
        temperature: 0.4, // steady, soothing delivery
        output_audio_codec: 'mp3',
        enable_preprocessing: true,
      }),
    });

  let res = await request(TTS_MODEL, speakerFor(lang));
  if (res.status === 400 && !process.env.SARVAM_TTS_SPEAKER) {
    // A persona may not cover every language; fall back to the same voice on Bulbul v3.
    res = await request(FALLBACK_TTS_MODEL, 'ritu');
  }
  if (!res.ok) throw await sarvamError(res, 'text-to-speech');
  const body = (await res.json()) as { audios?: string[] };
  const audio = body.audios?.[0];
  if (!audio) throw new HttpError(502, 'Sarvam returned no audio');
  return audio;
}

/* ----------------------------- Call outcome ----------------------------- */

export interface CallOutcome {
  took_medicine: 'yes' | 'no' | 'unclear';
  feeling: string;
  side_effects: string[];
  discomfort_score: number | null;
  language: string;
  follow_up_needed: boolean;
  summary: string;
}

const OUTCOME_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['took_medicine', 'feeling', 'side_effects', 'discomfort_score', 'language', 'follow_up_needed', 'summary'],
  properties: {
    took_medicine: { type: 'string', enum: ['yes', 'no', 'unclear'], description: 'Did the patient clearly say they have taken this dose?' },
    feeling: { type: 'string', description: 'How the patient says they feel, in English, a few words. Empty if not discussed.' },
    side_effects: { type: 'array', items: { type: 'string' }, description: 'Side effects mentioned, in English. Empty if none.' },
    discomfort_score: { type: ['integer', 'null'], description: 'Discomfort 0-10 as stated by the patient, or null if not given.' },
    language: { type: 'string', description: 'Main language the patient spoke, in English (e.g. Hindi).' },
    follow_up_needed: { type: 'boolean', description: 'True if the dose was not confirmed or the patient reported concerning symptoms.' },
    summary: { type: 'string', description: 'One or two sentences in English for the caregiver.' },
  },
};

export async function summarizeCall(ctx: CallContext, history: ChatMessage[]): Promise<CallOutcome> {
  const transcript = history.map((m) => `${m.role === 'assistant' ? 'Vaidya' : 'Patient'}: ${m.content}`).join('\n');
  const raw = await chat({
    temperature: 0.1,
    max_tokens: 400,
    response_format: { type: 'json_schema', json_schema: { name: 'call_outcome', schema: OUTCOME_SCHEMA, strict: true } },
    messages: [
      {
        role: 'system',
        content:
          'You review transcripts of medicine reminder calls and report the outcome for the caregiver. ' +
          'Only count the dose as taken if the patient themselves clearly said so. Answer with JSON only.',
      },
      {
        role: 'user',
        content: `Patient: ${ctx.patient_name}\nMedicine: ${ctx.medicine_name} ${ctx.dosage} (${ctx.timing})\n\nTranscript:\n${transcript || '(no conversation)'}`,
      },
    ],
  });
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new HttpError(502, 'Sarvam returned an unreadable call summary');
  const o = JSON.parse(json) as Partial<CallOutcome>;
  const score = typeof o.discomfort_score === 'number' ? Math.max(0, Math.min(10, Math.round(o.discomfort_score))) : null;
  return {
    took_medicine: o.took_medicine === 'yes' || o.took_medicine === 'no' ? o.took_medicine : 'unclear',
    feeling: String(o.feeling ?? ''),
    side_effects: Array.isArray(o.side_effects) ? o.side_effects.map(String).filter(Boolean) : [],
    discomfort_score: score,
    language: String(o.language ?? ''),
    follow_up_needed: Boolean(o.follow_up_needed ?? o.took_medicine !== 'yes'),
    summary: String(o.summary ?? ''),
  };
}
