import { HttpError, requireEnv } from './http.js';

const BOLNA_BASE = 'https://api.bolna.ai';

export interface ReminderCallInput {
  phone: string;
  patientName: string;
  medicine: { name: string; dosage: string; timing: string; timeSlot: string };
}

export interface CallStatus {
  status: string;
  completed: boolean;
  confirmed: boolean;
  summary: string | null;
  raw: unknown;
}

/** Normalises a phone number to E.164 (`+<digits>`). */
export function formatPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits ? `+${digits}` : '';
}

function authHeaders() {
  return {
    Authorization: `Bearer ${requireEnv('BOLNA_API_KEY')}`,
    'Content-Type': 'application/json',
  };
}

async function readBody(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return { message: text };
  }
}

function errorText(body: Record<string, unknown>): string {
  const candidates = [body.message, body.detail, body.error];
  for (const c of candidates) {
    if (typeof c === 'string') return c;
    if (c) return JSON.stringify(c);
  }
  return '';
}

export async function triggerReminderCall(input: ReminderCallInput): Promise<{ callId: string; status: string }> {
  const recipient = formatPhoneNumber(input.phone);
  if (recipient.length < 8) throw new HttpError(400, 'Please enter a valid phone number with country code');

  const res = await fetch(`${BOLNA_BASE}/call`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      agent_id: requireEnv('BOLNA_AGENT_ID'),
      recipient_phone_number: recipient,
      user_data: {
        medicine_name: input.medicine.name,
        dosage: input.medicine.dosage,
        timing: input.medicine.timing,
        time_slot: input.medicine.timeSlot,
        patient_name: input.patientName,
      },
    }),
  });
  const body = await readBody(res);

  if (!res.ok) {
    const msg = errorText(body);
    if (res.status === 403 || /verified phone number/i.test(msg)) {
      throw new HttpError(
        403,
        msg || 'This number is not verified on the Bolna trial account.',
        'UNVERIFIED_NUMBER',
      );
    }
    throw new HttpError(res.status >= 500 ? 502 : res.status, msg || `Bolna returned ${res.status}`);
  }

  const callId = (body.execution_id ?? body.call_id ?? body.id) as string | undefined;
  if (!callId) throw new HttpError(502, 'Bolna did not return a call id');
  return { callId, status: String(body.status ?? 'queued') };
}

/** Bolna statuses after which the call will not change any more. */
const TERMINAL = new Set([
  'completed',
  'call-disconnected',
  'no-answer',
  'busy',
  'failed',
  'canceled',
  'cancelled',
  'balance-low',
  'error',
  'stopped',
]);

const CONFIRM = /\b(took|taken|confirmed|yes|agreed|done)\b/i;
const DENY = /\b(not taken|hasn'?t taken|haven'?t taken|didn'?t take|did not take|not yet|missed|forgot|refused)\b/i;

/** Only the patient's lines count; the agent itself says "have you taken…". */
function patientLines(transcript: string): string {
  const lines = transcript.split('\n');
  const tagged = lines.filter((l) => /^\s*(user|human|customer|patient)\s*:/i.test(l));
  return tagged.length ? tagged.join('\n') : transcript;
}

export function isConfirmed(status: string, summary: string | null, transcript: string | null): boolean {
  if (status !== 'completed') return false;
  if (summary) return CONFIRM.test(summary) && !DENY.test(summary);
  if (transcript) {
    const said = patientLines(transcript);
    return CONFIRM.test(said) && !DENY.test(said);
  }
  return false;
}

async function fetchExecution(callId: string): Promise<Record<string, unknown>> {
  const id = encodeURIComponent(callId);
  // `/call/{id}` first as specified; Bolna documents executions at `/executions/{id}`, so fall back to it.
  for (const path of [`/call/${id}`, `/executions/${id}`]) {
    const res = await fetch(`${BOLNA_BASE}${path}`, { headers: authHeaders() });
    if (res.status === 404 || res.status === 405) continue;
    const body = await readBody(res);
    if (!res.ok) throw new HttpError(502, errorText(body) || `Bolna returned ${res.status}`);
    return body;
  }
  throw new HttpError(404, 'Call not found on Bolna');
}

export async function getCallStatus(callId: string): Promise<CallStatus> {
  const raw = await fetchExecution(callId);
  const status = String(raw.status ?? 'unknown').toLowerCase();
  const summary = typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary : null;
  const transcript = typeof raw.transcript === 'string' ? raw.transcript : null;
  return {
    status,
    completed: TERMINAL.has(status),
    confirmed: isConfirmed(status, summary, transcript),
    summary,
    raw,
  };
}
