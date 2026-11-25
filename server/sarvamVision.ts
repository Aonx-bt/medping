import { HttpError, requireEnv } from './http.js';

/**
 * Prescription scanning with Sarvam Vision (Doc AI "extract" pipeline).
 * Jobs are asynchronous: start one, then poll until it reaches a terminal status.
 */
const BASE = 'https://api.sarvam.ai/doc-ai/v1/job';
const TERMINAL = new Set(['completed', 'partially_completed', 'failed', 'rejected']);
const TIMINGS = ['Morning', 'Afternoon', 'Night'] as const;
type Timing = (typeof TIMINGS)[number];

export interface ScannedMedicine {
  name: string;
  dosage: string;
  timing: Timing;
  frequency: string;
  duration: string;
}

// Doc AI rules: root is an object; every field needs a type and a non-empty description; max depth 4.
const SCHEMA = {
  type: 'object',
  properties: {
    medicines: {
      type: 'array',
      description:
        'Every medicine prescribed. If one medicine is taken at several times of day (e.g. "1-0-1" or "twice daily"), add one entry per time of day.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Medicine or brand name, e.g. "Metformin"' },
          dosage: { type: 'string', description: 'Strength or amount per dose, e.g. "500mg" or "1 tablet"' },
          timing: {
            type: 'string',
            enum: [...TIMINGS],
            description: 'Time of day for this dose: Morning (breakfast), Afternoon (lunch) or Night (dinner/bedtime)',
          },
          frequency: { type: 'string', description: 'How often, e.g. "Daily", "Alternate days", "Weekly"' },
          duration: { type: 'string', description: 'How long to take it, as "For N days", or "Ongoing" if not stated' },
        },
      },
    },
  },
};

const headers = () => ({ 'api-subscription-key': requireEnv('SARVAM_API_KEY') });

async function fail(res: Response, what: string): Promise<HttpError> {
  const text = await res.text().catch(() => '');
  let detail = text;
  try {
    const j = JSON.parse(text);
    detail = j.detail ?? j.title ?? j.error?.message ?? j.message ?? text;
  } catch {
    /* keep raw text */
  }
  if (res.status === 401 || res.status === 403) return new HttpError(502, `Sarvam rejected the API key (${what})`);
  if (res.status === 402) return new HttpError(402, 'Sarvam account is out of credits');
  if (res.status === 413) return new HttpError(413, 'Photo is too large – please try a smaller one');
  if (res.status === 429) return new HttpError(429, 'Sarvam rate limit reached – please wait a moment and try again');
  return new HttpError(502, `Sarvam Vision ${what} failed: ${String(detail).slice(0, 200) || res.status}`);
}

export async function startPrescriptionScan(image: Buffer, mimeType: string): Promise<string> {
  const type = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(image)], { type }), type === 'image/png' ? 'prescription.png' : 'prescription.jpg');
  form.append('schema', JSON.stringify(SCHEMA));
  form.append('output_format', 'json');
  form.append('mode', 'basic');

  const res = await fetch(`${BASE}/extract`, { method: 'POST', headers: headers(), body: form });
  if (!res.ok) throw await fail(res, 'scan');
  const body = (await res.json()) as { job_id?: string };
  if (!body.job_id) throw new HttpError(502, 'Sarvam Vision did not return a job id');
  return body.job_id;
}

export type ScanStatus = { done: false; status: string } | { done: true; status: string; medicines: ScannedMedicine[] };

export async function getPrescriptionScan(jobId: string): Promise<ScanStatus> {
  const id = encodeURIComponent(jobId);
  const res = await fetch(`${BASE}/${id}/status`, { headers: headers() });
  if (res.status === 404) throw new HttpError(404, 'Scan job not found');
  if (!res.ok) throw await fail(res, 'status');
  const { status } = (await res.json()) as { status: string };
  if (!TERMINAL.has(status)) return { done: false, status };
  if (status === 'failed' || status === 'rejected') {
    throw new HttpError(422, 'Sarvam Vision could not read this photo – try a clearer, well-lit picture');
  }

  const out = await fetch(`${BASE}/${id}/results?format=json`, { headers: headers() });
  if (!out.ok) throw await fail(out, 'results');
  const body = (await out.json()) as { result?: { medicines?: unknown } };
  return { done: true, status, medicines: normalize(body.result?.medicines) };
}

function toTiming(v: unknown): Timing[] {
  const s = String(v ?? '').toLowerCase();
  const found = TIMINGS.filter((t) => s.includes(t.toLowerCase()));
  if (found.length) return found;
  if (/even|dinner|bed|night/.test(s)) return ['Night'];
  if (/noon|lunch/.test(s)) return ['Afternoon'];
  return ['Morning'];
}

/** Cleans Doc AI output and splits any entry that lists several times of day. */
function normalize(raw: unknown): ScannedMedicine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m: Record<string, unknown>) => {
    const name = String(m?.name ?? '').trim();
    if (!name) return [];
    const duration = String(m.duration ?? '').trim();
    const days = /(\d+)\s*(day|d\b)/i.exec(duration)?.[1];
    return toTiming(m.timing).map((timing) => ({
      name: name.slice(0, 80),
      dosage: String(m.dosage ?? '').trim().slice(0, 40),
      timing,
      frequency: String(m.frequency ?? '').trim() || 'Daily',
      duration: days ? `For ${days} days` : 'Ongoing',
    }));
  });
}
