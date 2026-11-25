import { HttpError, jsonBody, route, sendJson } from '../../server/http.js';
import { generateReminderAudio } from '../../server/gemini.js';

export default route('POST', async (req, res) => {
  const { text } = jsonBody<{ text?: string }>(req);
  if (!text) throw new HttpError(400, 'text is required');
  sendJson(res, 200, { audio: await generateReminderAudio(text.slice(0, 600)) });
});
