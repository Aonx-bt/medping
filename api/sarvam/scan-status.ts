import { HttpError, queryParam, route, sendJson } from '../../server/http.js';
import { getPrescriptionScan } from '../../server/sarvamVision.js';

export default route('GET', async (req, res) => {
  const id = queryParam(req, 'id');
  if (!id) throw new HttpError(400, 'id is required');
  sendJson(res, 200, await getPrescriptionScan(id));
});
