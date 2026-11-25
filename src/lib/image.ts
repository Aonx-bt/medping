export interface InlineImage {
  data: string; // base64, no data: prefix
  mimeType: string;
}

/**
 * Reads an image file, downsizes it (keeps uploads well under serverless body
 * limits and speeds up scanning) and returns base64 JPEG.
 */
export async function fileToInlineImage(file: File, maxDim = 1600): Promise<InlineImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('That file could not be opened as an image.'));
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported in this browser.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { data: dataUrl.split(',')[1], mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const toDataUrl = (img: InlineImage) => `data:${img.mimeType};base64,${img.data}`;

export type Enhancement = 'sharpen' | 'brighten' | 'contrast';

function loadImage(img: InlineImage): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not open the photo.'));
    el.src = toDataUrl(img);
  });
}

/**
 * Improves a prescription photo's legibility on the device (no upload):
 * brighten lifts shadows, contrast makes ink dark on white paper, sharpen
 * crisps the edges of handwriting.
 */
export async function enhanceImage(img: InlineImage, kind: Enhancement): Promise<InlineImage> {
  const el = await loadImage(img);
  const canvas = document.createElement('canvas');
  canvas.width = el.naturalWidth;
  canvas.height = el.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Image processing is not supported in this browser.');

  if (kind === 'brighten') {
    // Lift dim photos so the paper reaches near-white; leaves already-bright photos almost untouched.
    ctx.drawImage(el, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const lum: number[] = [];
    for (let i = 0; i < data.length; i += 4 * 16) lum.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    lum.sort((a, b) => a - b);
    const paper = lum[Math.floor(lum.length / 2)] || 255;
    const lift = Math.min(1.8, Math.max(1, 235 / paper));
    ctx.filter = `brightness(${lift.toFixed(2)}) contrast(1.1)`;
  }
  ctx.drawImage(el, 0, 0);
  ctx.filter = 'none';

  if (kind === 'contrast') {
    // Document-style levels: measure where the ink and the paper sit in this
    // photo, then stretch so ink becomes black and paper becomes white.
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    const hist = new Uint32Array(256);
    const gray = new Uint8ClampedArray(d.length / 4);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      hist[gray[p]]++;
    }
    const percentile = (q: number) => {
      let acc = 0;
      const target = gray.length * q;
      for (let v = 0; v < 256; v++) if ((acc += hist[v]) >= target) return v;
      return 255;
    };
    const ink = percentile(0.002); // ink is a tiny share of the pixels
    const paper = Math.max(ink + 1, percentile(0.5)); // most of a prescription is paper
    const scale = 255 / (paper - ink);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const v = (gray[p] - ink) * scale;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  }

  if (kind === 'sharpen') {
    const { width: w, height: h } = canvas;
    const src = ctx.getImageData(0, 0, w, h);
    const out = ctx.createImageData(w, h);
    const s = src.data;
    const d = out.data;
    // 3x3 unsharp kernel: 5 at the centre, -1 at the four neighbours.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const up = y > 0 ? i - w * 4 : i;
        const down = y < h - 1 ? i + w * 4 : i;
        const left = x > 0 ? i - 4 : i;
        const right = x < w - 1 ? i + 4 : i;
        for (let c = 0; c < 3; c++) {
          d[i + c] = 5 * s[i + c] - s[up + c] - s[down + c] - s[left + c] - s[right + c];
        }
        d[i + 3] = s[i + 3];
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  return { data: dataUrl.split(',')[1], mimeType: 'image/jpeg' };
}
