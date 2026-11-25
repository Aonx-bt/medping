import type { ParsedMedicine } from '../types';
import { apiFetch } from './http';

export interface InlineImage {
  data: string; // base64, no data: prefix
  mimeType: string;
}

/** Client for Gemini features. Requests go through /api so GEMINI_API_KEY stays server-side. */
export const GeminiService = {
  async parsePrescription(image: InlineImage): Promise<ParsedMedicine[]> {
    const { medicines } = await apiFetch<{ medicines: ParsedMedicine[] }>('/api/gemini/parse', {
      method: 'POST',
      body: JSON.stringify({ image: image.data, mimeType: image.mimeType }),
    });
    return medicines;
  },

  async editPrescriptionImage(image: InlineImage, prompt: string): Promise<InlineImage> {
    return apiFetch<InlineImage>('/api/gemini/edit', {
      method: 'POST',
      body: JSON.stringify({ image: image.data, mimeType: image.mimeType, prompt }),
    });
  },

  /** Base64 16-bit mono PCM at 24 kHz. */
  async generateReminderAudio(text: string): Promise<string> {
    const { audio } = await apiFetch<{ audio: string }>('/api/gemini/tts', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    return audio;
  },
};

/** Decodes raw little-endian 16-bit PCM (as returned by Gemini TTS) into a Web Audio buffer. */
export function decodePcm(base64: string, ctx: AudioContext, sampleRate = 24_000, channels = 1): AudioBuffer {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const samples = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
  const frames = Math.floor(samples.length / channels);
  const buffer = ctx.createBuffer(channels, frames, sampleRate);
  for (let ch = 0; ch < channels; ch++) {
    const out = buffer.getChannelData(ch);
    for (let i = 0; i < frames; i++) out[i] = samples[i * channels + ch] / 32768;
  }
  return buffer;
}

/** Plays base64 PCM and resolves when playback ends. */
export async function playPcm(base64: string, ctx: AudioContext): Promise<void> {
  if (ctx.state === 'suspended') await ctx.resume();
  const source = ctx.createBufferSource();
  source.buffer = decodePcm(base64, ctx);
  source.connect(ctx.destination);
  await new Promise<void>((resolve) => {
    source.onended = () => resolve();
    source.start();
  });
}
