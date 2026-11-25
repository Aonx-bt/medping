import { HttpError, jsonBody, route, sendJson } from '../../server/http.js';
import { startPrescriptionScan } from '../../server/sarvamVision.js';

/** Starts a Sarvam Vision extract job for a prescription photo; the client then polls scan-status. */
export default route('POST', async (req, res) => {
  const { image, mimeType } = jsonBody<{ image?: string; mimeType?: string }>(req);
  if (!image) throw new HttpError(400, 'image is required');
  const buf = Buffer.from(image, 'base64');
  if (buf.length > 4_000_000) throw new HttpError(413, 'Photo is too large – please try a smaller one');
  sendJson(res, 200, { jobId: await startPrescriptionScan(buf, mimeType ?? 'image/jpeg') });
});
