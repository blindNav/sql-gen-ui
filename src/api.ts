// Calls of the sql-gen API (same origin: /api is proxied by the Vite server). The bearer token is the only
// credential; no cookie is sent (credentials: 'omit').
import { accessToken } from './auth';

/** Answer of POST /api/chat (api/dto/response/ChatResponse of sql-gen). */
export interface ChatResponse {
  question: string;
  sql: string | null;
  result: Array<Record<string, unknown>> | null;
  naturalLanguageResponse: string | null;
  decision: string;
  reason: string | null;
  attempts: number | null;
  timingsMs: Record<string, number> | null;
  columns: string[] | null;
  truncated: boolean;
  source: string | null;
}

/** The session is over: no token, or the API rejected a freshly renewed one (e.g. the user is inactive in meta). */
export class SessionEndedError extends Error {}

/** A rejected request; the message is the "detail" of the problem+json answer, or a generic text. */
export class ApiError extends Error {}

async function problemDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string' && body.detail) {
      return body.detail;
    }
  } catch {
    // not JSON
  }
  return `Request failed (HTTP ${response.status})`;
}

function post(path: string, token: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    credentials: 'omit',
    cache: 'no-store',
  });
}

/** POST /api/chat. A 401 is retried once with a renewed token (the access token lives only 5 minutes). */
export async function ask(question: string, execute: boolean): Promise<ChatResponse> {
  let token = await accessToken();
  if (!token) {
    throw new SessionEndedError();
  }
  let response = await post('/api/chat', token, { question, execute });
  if (response.status === 401) {
    token = await accessToken(true);
    if (!token) {
      throw new SessionEndedError();
    }
    response = await post('/api/chat', token, { question, execute });
    if (response.status === 401) {
      throw new SessionEndedError();
    }
  }
  if (!response.ok) {
    throw new ApiError(await problemDetail(response));
  }
  return (await response.json()) as ChatResponse;
}
