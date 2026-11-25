import type { ParsedMedicine } from '../types';
import type { InlineImage } from '../lib/image';
import { ApiError, apiFetch } from './http';

const POLL_MS = 2000;
const TIMEOUT_MS = 120_000;

/** Reads a prescription photo with Sarvam Vision (Doc AI extract). Keys stay on the server. */
export async function scanPrescription(image: InlineImage, onStatus?: (status: string) => void): Promise<ParsedMedicine[]> {
  const { jobId } = await apiFetch<{ jobId: string }>('/api/sarvam/scan', {
    method: 'POST',
    body: JSON.stringify({ image: image.data, mimeType: image.mimeType }),
  });
  const started = Date.now();
  while (Date.now() - started < TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const s = await apiFetch<{ done: boolean; status: string; medicines?: ParsedMedicine[] }>(
      `/api/sarvam/scan-status?id=${encodeURIComponent(jobId)}`,
    );
    if (s.done) return s.medicines ?? [];
    onStatus?.(s.status);
  }
  throw new ApiError('Reading the prescription is taking too long – please try again.');
}
