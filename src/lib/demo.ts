import type { CallLogEntry, DoseRecord, Medicine, Patient } from '../types';
import { addDays, dateKey } from './time';

/**
 * Sample data for the demo patient, Sadhna: three medicines, a week of dose
 * history that gets more regular towards the end, and two earlier Vidya calls
 * where her discomfort eases. Bump DEMO_VERSION when this changes so browsers
 * that already hold the demo pick up the additions.
 */
export const DEMO_VERSION = '2';
export const DEMO_NAME = 'Sadhna';

type SampleMed = Pick<Medicine, 'name' | 'dosage' | 'timing' | 'timeSlot' | 'frequency' | 'duration'> & { missed: number[] };

const SAMPLE_MEDS: SampleMed[] = [
  { name: 'Metformin', dosage: '500mg', timing: 'Morning', timeSlot: '08:00', frequency: 'Daily', duration: 'Ongoing', missed: [-6] },
  { name: 'Amlodipine', dosage: '5mg', timing: 'Afternoon', timeSlot: '14:00', frequency: 'Daily', duration: 'For 30 days', missed: [-6, -5] },
  { name: 'Atorvastatin', dosage: '10mg', timing: 'Night', timeSlot: '21:00', frequency: 'Daily', duration: 'Ongoing', missed: [-3] },
];

function rand(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function sampleMedicine(m: SampleMed, today: string): { med: Medicine; history: DoseRecord[] } {
  const med: Medicine = {
    id: rand('med'),
    name: m.name,
    dosage: m.dosage,
    timing: m.timing,
    timeSlot: m.timeSlot,
    frequency: m.frequency,
    duration: m.duration,
    status: 'Pending',
    remindersSent: 0,
    activeCallId: null,
    startDate: addDays(today, -6),
    statusDate: today,
  };
  const [h, min] = m.timeSlot.split(':').map(Number);
  const history = [-6, -5, -4, -3, -2, -1].map((offset): DoseRecord => {
    const date = addDays(today, offset);
    const missed = m.missed.includes(offset);
    const takenAt = new Date(`${date}T00:00:00`);
    takenAt.setHours(h, min + ((offset + 9) % 7) * 2);
    return { date, medicineId: med.id, medicineName: med.name, dosage: med.dosage, status: missed ? 'Missed' : 'Taken', takenAt: missed ? undefined : takenAt.toISOString() };
  });
  return { med, history };
}

export function samplePatient(): Patient {
  const today = dateKey();
  const parts = SAMPLE_MEDS.map((m) => sampleMedicine(m, today));
  return {
    id: rand('pat'),
    name: DEMO_NAME,
    phone: '',
    medicines: parts.map((p) => p.med),
    lastUnverifiedPhone: null,
    history: parts.flatMap((p) => p.history).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function sampleCalls(patient: Patient): CallLogEntry[] {
  const med = patient.medicines.find((m) => m.name === 'Atorvastatin') ?? patient.medicines[0];
  if (!med) return [];
  const at = (daysAgo: number, hh: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hh, 4, 0, 0);
    return d.getTime();
  };
  const base = { callId: null, mode: 'browser' as const, trigger: 'manual' as const, patientId: patient.id, patientName: patient.name, medicineId: med.id, medicineName: med.name, status: 'completed', confirmed: true };
  return [
    {
      ...base,
      id: rand('log'),
      createdAt: at(1, 21),
      summary: `${patient.name} confirmed she took ${med.name} ${med.dosage}. She is feeling much better, with no side effects (2/10).`,
      wellbeing: { feeling: 'much better', sideEffects: [], discomfort: 2, language: 'Hindi', followUpNeeded: false },
    },
    {
      ...base,
      id: rand('log'),
      createdAt: at(4, 21),
      summary: `${patient.name} confirmed she took ${med.name} ${med.dosage} but felt tired, with a mild headache (5/10).`,
      wellbeing: { feeling: 'tired', sideEffects: ['headache'], discomfort: 5, language: 'Hindi', followUpNeeded: false },
    },
  ];
}

/** Adds this version's sample medicines and calls to an existing demo patient, once. */
export function upgradeDemo(patients: Patient[], calls: CallLogEntry[]): { patients: Patient[]; calls: CallLogEntry[] } {
  const demo = patients.find((p) => p.name === DEMO_NAME);
  if (!demo) return { patients, calls };
  const today = dateKey();
  const have = new Set(demo.medicines.map((m) => m.name.toLowerCase()));
  const parts = SAMPLE_MEDS.filter((m) => !have.has(m.name.toLowerCase())).map((m) => sampleMedicine(m, today));
  const upgraded: Patient = {
    ...demo,
    medicines: [...demo.medicines, ...parts.map((p) => p.med)],
    history: [...(demo.history ?? []), ...parts.flatMap((p) => p.history)].sort((a, b) => a.date.localeCompare(b.date)),
  };
  const nextCalls = calls.some((c) => c.patientId === demo.id) ? calls : [...calls, ...sampleCalls(upgraded)].sort((a, b) => b.createdAt - a.createdAt);
  return { patients: patients.map((p) => (p.id === demo.id ? upgraded : p)), calls: nextCalls };
}
