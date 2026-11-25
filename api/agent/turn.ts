import { HttpError, jsonBody, route, sendJson } from '../../server/http.js';
import { agentReply, speechLanguageFor, synthesize, transcribe, VOICE_LANGUAGES, type ChatMessage } from '../../server/sarvam.js';
import { readContext, readHistory } from '../../server/agentInput.js';

interface TurnBody {
  context?: unknown;
  history?: unknown;
  /** base64 recording of what the patient just said */
  audio?: string;
  mimeType?: string;
  /** typed reply, or an event such as "(The patient did not respond.)" */
  text?: string;
  startLanguage?: string;
  lastLanguage?: string | null;
}

const MAX_AUDIO_BYTES = 3_000_000; // ~25 s of Opus, well under the 30 s limit of Sarvam's sync STT

/**
 * One conversational turn: patient audio/text → Sarvam STT → Vaidya (Sarvam chat) → Sarvam TTS.
 * With no audio/text and an empty history it produces the opening line.
 */
export default route('POST', async (req, res) => {
  const body = jsonBody<TurnBody>(req);
  const ctx = readContext(body.context);
  const history: ChatMessage[] = readHistory(body.history);
  const startLanguage = body.startLanguage && VOICE_LANGUAGES[body.startLanguage] ? body.startLanguage : 'en-IN';

  let transcript: string | null = null;
  let userLanguage: string | null = body.lastLanguage ?? null;

  if (body.audio) {
    const audio = Buffer.from(body.audio, 'base64');
    if (audio.length > MAX_AUDIO_BYTES) throw new HttpError(413, 'Recording too long – please keep answers short');
    const stt = await transcribe(audio, body.mimeType ?? 'audio/webm');
    transcript = stt.transcript;
    userLanguage = stt.language ?? userLanguage;
    if (!transcript) {
      // Nothing intelligible: let the client treat it like silence.
      return sendJson(res, 200, { transcript: '', userLanguage, reply: null, audio: null, end: false });
    }
    history.push({ role: 'user', content: transcript });
  } else if (body.text?.trim()) {
    transcript = body.text.trim().slice(0, 500);
    history.push({ role: 'user', content: transcript });
  } else if (history.length) {
    throw new HttpError(400, 'audio or text is required');
  }

  const { reply, end } = await agentReply(ctx, history, startLanguage);
  const replyLanguage = speechLanguageFor(reply, userLanguage);
  const speech = await synthesize(reply, replyLanguage);

  sendJson(res, 200, { transcript, userLanguage, reply, replyLanguage, audio: speech, audioMimeType: 'audio/mpeg', end });
});
