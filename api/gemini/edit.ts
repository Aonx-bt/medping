import { HttpError, jsonBody, route, sendJson } from '../../server/http.js';
import { editPrescriptionImage } from '../../server/gemini.js';

export default route('POST', async (req, res) => {
  const { image, mimeType, prompt } = jsonBody<{ image?: string; mimeType?: string; prompt?: string }>(req);
  if (!image || !prompt) throw new HttpError(400, 'image and prompt are required');
  sendJson(res, 200, await editPrescriptionImage(image, mimeType ?? 'image/jpeg', prompt.slice(0, 500)));
});
