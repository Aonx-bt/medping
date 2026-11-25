import { HttpError } from './http.js';
import type { ChatMessage } from './sarvam.js';
import type { CallContext } from './vaidyaPrompt.js';

const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n);

export function readContext(v: unknown): CallContext {
  const c = (v ?? {}) as Record<string, unknown>;
  if (!c.medicine_name) throw new HttpError(400, 'context.medicine_name is required');
  return {
    patient_name: clip(c.patient_name || 'there', 60),
    medicine_name: clip(c.medicine_name, 80),
    dosage: clip(c.dosage, 40),
    timing: clip(c.timing, 60),
  };
}

/** Only user/assistant turns from the client; the system prompt is always set server-side. */
export function readHistory(v: unknown): ChatMessage[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(-30)
    .filter((m): m is ChatMessage => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }));
}
