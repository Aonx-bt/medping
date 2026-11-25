import type { IncomingMessage, ServerResponse } from 'node:http';

/** Request shape shared by Vercel's Node runtime and the local Vite dev adapter. */
export type ApiRequest = IncomingMessage & { body?: unknown };
export type ApiHandler = (req: ApiRequest, res: ServerResponse) => unknown | Promise<unknown>;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function queryParam(req: ApiRequest, name: string): string | null {
  const url = new URL(req.url ?? '/', 'http://localhost');
  return url.searchParams.get(name);
}

/** Vercel pre-parses JSON bodies; the dev adapter does the same. Handle strings defensively. */
export function jsonBody<T = Record<string, unknown>>(req: ApiRequest): T {
  const b = req.body;
  if (typeof b === 'string') {
    try {
      return JSON.parse(b) as T;
    } catch {
      throw new HttpError(400, 'Invalid JSON body');
    }
  }
  return (b ?? {}) as T;
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new HttpError(500, `${name} is not configured on the server`, 'MISSING_CONFIG');
  return v;
}

/** Wraps a handler with method checking and uniform JSON error responses. */
export function route(method: 'GET' | 'POST', fn: ApiHandler): ApiHandler {
  return async (req, res) => {
    if (req.method !== method) {
      res.setHeader('Allow', method);
      return sendJson(res, 405, { error: `Method ${req.method} not allowed` });
    }
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) {
        return sendJson(res, err.status, { error: err.message, code: err.code });
      }
      console.error(err);
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      return sendJson(res, 500, { error: message });
    }
  };
}
