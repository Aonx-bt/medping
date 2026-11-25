import type { CallStatus, Medicine } from '../types';
import { ApiError, apiFetch } from './http';

/**
 * Client for the Bolna voice agent. All requests go through our own /api
 * routes so BOLNA_API_KEY and BOLNA_AGENT_ID stay on the server.
 */
export const VoiceAgentService = {
  /** Normalises a phone number to E.164 (`+<digits>`). */
  formatPhoneNumber(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  },

  async triggerReminderCall(
    medicine: Pick<Medicine, 'name' | 'dosage' | 'timing' | 'timeSlot'>,
    phoneNumber: string,
    patientName: string,
  ): Promise<{ callId: string; status: string }> {
    return apiFetch('/api/bolna/call', {
      method: 'POST',
      body: JSON.stringify({
        phone: VoiceAgentService.formatPhoneNumber(phoneNumber),
        patientName,
        medicine: {
          name: medicine.name,
          dosage: medicine.dosage,
          timing: medicine.timing,
          timeSlot: medicine.timeSlot,
        },
      }),
    });
  },

  async getCallStatus(callId: string): Promise<CallStatus> {
    return apiFetch(`/api/bolna/status?id=${encodeURIComponent(callId)}`);
  },

  /** True when Bolna refused the call because the trial account hasn't verified this number. */
  isUnverifiedNumberError(err: unknown): boolean {
    return (
      err instanceof ApiError &&
      (err.code === 'UNVERIFIED_NUMBER' || err.status === 403 || /verified phone number/i.test(err.message))
    );
  },
};
