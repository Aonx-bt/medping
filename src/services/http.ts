export class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
    public status?: number,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json', ...init?.headers } : init?.headers,
    });
  } catch {
    throw new ApiError('Network error – please check your connection and try again.');
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      body.code === 'MISSING_CONFIG'
        ? `Server setup problem: ${typeof body.error === 'string' ? body.error.replace(' on the server', '') : 'an API key is missing'}. Check the Environment Variables in Vercel, then redeploy.`
        : typeof body.error === 'string'
          ? body.error
          : `Request failed (${res.status})`;
    throw new ApiError(message, typeof body.code === 'string' ? body.code : undefined, res.status);
  }
  return body as T;
}
