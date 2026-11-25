import { GoogleGenAI, Modality, Type } from '@google/genai';
import { HttpError, requireEnv } from './http.js';

let client: GoogleGenAI | null = null;
function ai() {
  client ??= new GoogleGenAI({ apiKey: requireEnv('GEMINI_API_KEY') });
  return client;
}

export interface ParsedMedicine {
  name: string;
  dosage: string;
  timing: 'Morning' | 'Afternoon' | 'Night';
  frequency: string;
  duration: string;
}

const prescriptionSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: 'Medicine name, e.g. "Metformin"' },
      dosage: { type: Type.STRING, description: 'Strength / amount, e.g. "500mg" or "1 tablet"' },
      timing: { type: Type.STRING, enum: ['Morning', 'Afternoon', 'Night'] },
      frequency: { type: Type.STRING, description: 'e.g. "Daily", "Twice a day"' },
      duration: { type: Type.STRING, description: '"Ongoing" or "For X days"' },
    },
    required: ['name', 'dosage', 'timing', 'frequency', 'duration'],
    propertyOrdering: ['name', 'dosage', 'timing', 'frequency', 'duration'],
  },
};

export async function parsePrescription(base64Image: string, mimeType: string): Promise<ParsedMedicine[]> {
  const res = await ai().models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: {
      parts: [
        { inlineData: { mimeType, data: base64Image } },
        {
          text:
            'Extract every medicine from this prescription. If a medicine is taken at several times of day, ' +
            'return one entry per time (Morning, Afternoon or Night). Use "Ongoing" when no duration is given, ' +
            'otherwise "For X days". Return an empty array if this is not a prescription.',
        },
      ],
    },
    config: { responseMimeType: 'application/json', responseSchema: prescriptionSchema },
  });
  try {
    const parsed = JSON.parse(res.text ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    throw new HttpError(502, 'Gemini returned an unreadable result');
  }
}

export async function editPrescriptionImage(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<{ data: string; mimeType: string }> {
  const res = await ai().models.generateContent({
    model: 'gemini-2.5-flash-image',
    contents: {
      parts: [
        { inlineData: { mimeType, data: base64Image } },
        {
          text: `${prompt}. Keep all prescription text, numbers and handwriting exactly as they are; only improve legibility.`,
        },
      ],
    },
    config: { responseModalities: [Modality.IMAGE, Modality.TEXT] },
  });
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part?.inlineData?.data) throw new HttpError(502, 'Gemini did not return an image');
  return { data: part.inlineData.data, mimeType: part.inlineData.mimeType ?? 'image/png' };
}

/** Returns base64 16-bit little-endian mono PCM at 24 kHz. */
export async function generateReminderAudio(text: string): Promise<string> {
  const res = await ai().models.generateContent({
    model: 'gemini-2.5-flash-preview-tts',
    contents: [{ parts: [{ text: `Say warmly and slowly, for an elderly listener: ${text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
    },
  });
  const data = res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!data) throw new HttpError(502, 'Gemini did not return audio');
  return data;
}
