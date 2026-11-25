import { route, jsonBody, sendJson } from '../../server/http.js';
import { summarizeCall } from '../../server/sarvam.js';
import { readContext, readHistory } from '../../server/agentInput.js';

/** Turns a finished conversation into a structured outcome for the caregiver. */
export default route('POST', async (req, res) => {
  const body = jsonBody<{ context?: unknown; history?: unknown }>(req);
  sendJson(res, 200, await summarizeCall(readContext(body.context), readHistory(body.history)));
});
