import { HttpError, jsonBody, route, sendJson } from '../../server/http.js';
import { parsePrescription } from '../../server/gemini.js';

export default route('POST', async (req, res) => {
  const { image, mimeType } = jsonBody<{ image?: string; mimeType?: string }>(req);
  if (!image) throw new HttpError(400, 'image is required');
  sendJson(res, 200, { medicines: await parsePrescription(image, mimeType ?? 'image/jpeg') });
});
