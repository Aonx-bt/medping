import { apiFetch } from './http';

/** Variables substituted into the Vaidya prompt on the server. */
export interface AgentContext {
  patient_name: string;
  medicine_name: string;
  dosage: string;
  timing: string;
}

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface TurnResult {
  transcript: string | null;
  userLanguage: string | null;
  reply: string | null;
  replyLanguage?: string;
  audio: string | null;
  audioMimeType?: string;
  end: boolean;
}

export interface CallOutcome {
  took_medicine: 'yes' | 'no' | 'unclear';
  feeling: string;
  side_effects: string[];
  discomfort_score: number | null;
  language: string;
  follow_up_needed: boolean;
  summary: string;
}

export const AGENT_LANGUAGES: { code: string; label: string }[] = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'हिन्दी · Hindi' },
  { code: 'bn-IN', label: 'বাংলা · Bengali' },
  { code: 'ta-IN', label: 'தமிழ் · Tamil' },
  { code: 'te-IN', label: 'తెలుగు · Telugu' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ · Kannada' },
  { code: 'ml-IN', label: 'മലയാളം · Malayalam' },
  { code: 'mr-IN', label: 'मराठी · Marathi' },
  { code: 'gu-IN', label: 'ગુજરાતી · Gujarati' },
  { code: 'pa-IN', label: 'ਪੰਜਾਬੀ · Punjabi' },
  { code: 'od-IN', label: 'ଓଡ଼ିଆ · Odia' },
];

export const languageName = (code: string | null | undefined) =>
  AGENT_LANGUAGES.find((l) => l.code === code)?.label.split(' · ').pop() ?? code ?? '';

/** Client for the Vaidya voice agent (Sarvam STT → chat → TTS, all server-side). */
export const VaidyaAgentService = {
  turn(input: {
    context: AgentContext;
    history: AgentMessage[];
    startLanguage: string;
    lastLanguage: string | null;
    audio?: { data: string; mimeType: string };
    text?: string;
  }): Promise<TurnResult> {
    return apiFetch('/api/agent/turn', {
      method: 'POST',
      body: JSON.stringify({
        context: input.context,
        history: input.history,
        startLanguage: input.startLanguage,
        lastLanguage: input.lastLanguage,
        audio: input.audio?.data,
        mimeType: input.audio?.mimeType,
        text: input.text,
      }),
    });
  },

  outcome(context: AgentContext, history: AgentMessage[]): Promise<CallOutcome> {
    return apiFetch('/api/agent/outcome', { method: 'POST', body: JSON.stringify({ context, history }) });
  },
};
