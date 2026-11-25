export type Timing = 'Morning' | 'Afternoon' | 'Night';
export type MedicineStatus = 'Pending' | 'Taken' | 'Missed';

export interface Medicine {
  id: string;
  name: string;
  dosage: string;
  timing: Timing;
  /** `HH:mm`, 24-hour, in the device's local time */
  timeSlot: string;
  frequency: string;
  /** `"Ongoing"` or `"For X days"` */
  duration: string;
  status: MedicineStatus;
  /** ISO timestamp */
  lastTaken?: string;

  // Automation metadata
  lastReminderSent?: number;
  remindersSent?: number;
  activeCallId?: string | null;

  /** Local date (`YYYY-MM-DD`) the medicine was added; used for limited courses */
  startDate?: string;
  /** Local date (`YYYY-MM-DD`) that `status` refers to; statuses reset each day */
  statusDate?: string;
}

/** One day's outcome for one medicine, archived when the day rolls over. */
export interface DoseRecord {
  date: string;
  medicineId: string;
  medicineName: string;
  dosage: string;
  status: 'Taken' | 'Missed';
  takenAt?: string;
}

export interface Patient {
  id: string;
  name: string;
  phone: string;
  medicines: Medicine[];
  lastUnverifiedPhone?: string | null;
  history?: DoseRecord[];
}

export type ActiveView = 'PROFILES' | 'DASHBOARD' | 'SCHEDULER' | 'COMPLIANCE' | 'VOICE_HUB';

export interface CallLogEntry {
  id: string;
  callId: string | null;
  mode: 'phone' | 'browser';
  trigger: 'auto' | 'manual';
  patientId: string;
  patientName: string;
  medicineId?: string;
  medicineName: string;
  phone?: string;
  status: string;
  confirmed?: boolean;
  summary?: string | null;
  error?: string;
  /** Wellbeing reported on a Vaidya (Sarvam) conversation */
  wellbeing?: Wellbeing;
  createdAt: number;
}

export interface Wellbeing {
  feeling: string;
  sideEffects: string[];
  discomfort: number | null;
  language: string;
  followUpNeeded: boolean;
}

export interface CallStatus {
  status: string;
  completed: boolean;
  confirmed: boolean;
  summary: string | null;
  raw: unknown;
}

export interface ParsedMedicine {
  name: string;
  dosage: string;
  timing: Timing;
  frequency: string;
  duration: string;
}
