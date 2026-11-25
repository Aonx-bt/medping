import { HttpError, queryParam, route, sendJson } from '../../server/http.js';
import { getCallStatus } from '../../server/bolna.js';

export default route('GET', async (req, res) => {
  const id = queryParam(req, 'id');
  if (!id) throw new HttpError(400, 'id is required');
  sendJson(res, 200, await getCallStatus(id));
});
