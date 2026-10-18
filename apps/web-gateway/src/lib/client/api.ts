export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body?.error === "string" ? body.error : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }
  return body as T;
}

/** For a form's request: null when it went through, else the message to show. Never rejects. */
export async function requestError(request: Promise<unknown>, fallback: string): Promise<string | null> {
  try {
    await request;
    return null;
  } catch (error) {
    return error instanceof ApiError ? error.message : fallback;
  }
}
