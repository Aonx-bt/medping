import { HttpError, jsonBody, route, sendJson } from '../../server/http.js';
import { triggerReminderCall, type ReminderCallInput } from '../../server/bolna.js';

export default route('POST', async (req, res) => {
  const body = jsonBody<Partial<ReminderCallInput>>(req);
  const m = body.medicine;
  if (!body.phone || !m?.name) throw new HttpError(400, 'phone and medicine are required');
  const result = await triggerReminderCall({
    phone: String(body.phone),
    patientName: String(body.patientName ?? 'there').slice(0, 80),
    medicine: {
      name: String(m.name).slice(0, 120),
      dosage: String(m.dosage ?? '').slice(0, 60),
      timing: String(m.timing ?? ''),
      timeSlot: String(m.timeSlot ?? ''),
    },
  });
  sendJson(res, 200, result);
});
