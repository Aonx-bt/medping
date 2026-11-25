/**
 * Records one spoken answer from the microphone, stopping automatically once
 * the speaker pauses (simple energy-based voice activity detection).
 */
export interface Utterance {
  blob: Blob;
  mimeType: string;
}

export interface RecordingHandle {
  /** Resolves with the recording, or null if nobody spoke. */
  result: Promise<Utterance | null>;
  /** Stop now and keep what was recorded ("I'm done speaking"). */
  finish(): void;
  /** Stop and discard. */
  cancel(): void;
}

interface Options {
  onLevel?: (level: number) => void;
  onSpeechStart?: () => void;
  silenceMs?: number;
  noSpeechMs?: number;
  maxMs?: number;
}

const CANDIDATE_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

export function supportedRecordingType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return CANDIDATE_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

export function recordUtterance(stream: MediaStream, ctx: AudioContext, opts: Options = {}): RecordingHandle {
  const { silenceMs = 1400, noSpeechMs = 9000, maxMs = 25_000 } = opts;
  const mimeType = supportedRecordingType() ?? '';
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  const started = performance.now();
  let noiseFloor = 0;
  let calibrationFrames = 0;
  let speaking = false;
  let lastVoice = 0;
  let keep = true;
  let timer = 0;

  let resolveResult!: (u: Utterance | null) => void;
  const result = new Promise<Utterance | null>((r) => (resolveResult = r));

  const stop = (keepAudio: boolean) => {
    if (recorder.state === 'inactive') return;
    keep = keepAudio;
    window.clearInterval(timer);
    recorder.stop();
  };

  recorder.onstop = () => {
    source.disconnect();
    opts.onLevel?.(0);
    const type = recorder.mimeType || mimeType || 'audio/webm';
    resolveResult(keep && chunks.length ? { blob: new Blob(chunks, { type }), mimeType: type } : null);
  };

  timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const v of samples) sum += v * v;
    const rms = Math.sqrt(sum / samples.length);
    const now = performance.now();
    opts.onLevel?.(Math.min(1, rms * 12));

    // Learn the background noise level during the first ~300 ms.
    if (calibrationFrames < 6) {
      noiseFloor = (noiseFloor * calibrationFrames + rms) / (calibrationFrames + 1);
      calibrationFrames++;
      return;
    }
    const threshold = Math.max(0.015, noiseFloor * 3);
    if (rms > threshold) {
      if (!speaking) opts.onSpeechStart?.();
      speaking = true;
      lastVoice = now;
    }
    if (speaking && now - lastVoice > silenceMs) stop(true);
    else if (!speaking && now - started > noSpeechMs) stop(false);
    else if (now - started > maxMs) stop(true);
  }, 50);

  recorder.start(250);
  return {
    result,
    finish: () => stop(true),
    cancel: () => stop(false),
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
