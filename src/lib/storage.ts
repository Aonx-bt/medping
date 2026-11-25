import type { CallLogEntry, DoseRecord, Medicine, Patient } from '../types';
import { dateKey } from './time';
import { DEMO_VERSION, sampleCalls, samplePatient, upgradeDemo } from './demo';

export const STORAGE_KEYS = {
  patients: 'medping_patients',
  calls: 'medping_call_history',
  demoVersion: 'medping_demo_version',
} as const;

const MAX_CALL_LOG = 20;
const MAX_HISTORY = 400;

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode): the app keeps working in memory.
  }
}

export function loadPatients(): Patient[] {
  const stored = read<Patient[]>(STORAGE_KEYS.patients);
  let patients: Patient[];
  if (Array.isArray(stored)) {
    // The sample patient used to be "John Doe".
    patients = stored.map((p) => (p.name === 'John Doe' ? { ...p, name: 'Sadhna' } : p));
    if (read<string>(STORAGE_KEYS.demoVersion) !== DEMO_VERSION) {
      const up = upgradeDemo(patients, loadCallHistory());
      patients = up.patients;
      write(STORAGE_KEYS.calls, up.calls);
    }
  } else {
    const demo = samplePatient();
    patients = [demo];
    if (!loadCallHistory().length) write(STORAGE_KEYS.calls, sampleCalls(demo));
  }
  write(STORAGE_KEYS.demoVersion, DEMO_VERSION);
  const today = dateKey();
  return patients.map((p) => rolloverPatient(p, today));
}

export const savePatients = (patients: Patient[]) => write(STORAGE_KEYS.patients, patients);

export function loadCallHistory(): CallLogEntry[] {
  const stored = read<CallLogEntry[]>(STORAGE_KEYS.calls);
  return Array.isArray(stored) ? stored : [];
}

export const saveCallHistory = (log: CallLogEntry[]) => write(STORAGE_KEYS.calls, log.slice(0, MAX_CALL_LOG));

/**
 * Statuses describe a single day. When the day changes, archive the previous
 * day's outcome (a dose never confirmed counts as missed) and reset the
 * medicine for today. Returns the same object when nothing changed.
 */
export function rolloverPatient(patient: Patient, today: string): Patient {
  if (patient.medicines.every((m) => m.statusDate === today)) return patient;

  const archived: DoseRecord[] = [];
  const medicines = patient.medicines.map((m): Medicine => {
    if (m.statusDate === today) return m;
    if (m.statusDate) {
      archived.push({
        date: m.statusDate,
        medicineId: m.id,
        medicineName: m.name,
        dosage: m.dosage,
        status: m.status === 'Taken' ? 'Taken' : 'Missed',
        takenAt: m.status === 'Taken' ? m.lastTaken : undefined,
      });
    }
    return {
      ...m,
      status: 'Pending',
      statusDate: today,
      remindersSent: 0,
      lastReminderSent: undefined,
      activeCallId: null,
      startDate: m.startDate ?? today,
    };
  });

  return {
    ...patient,
    medicines,
    history: [...(patient.history ?? []), ...archived].slice(-MAX_HISTORY),
  };
}
