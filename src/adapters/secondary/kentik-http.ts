// The Kentik Query API over HTTP.
import type { KentikQuery, KentikQueryConnection } from "../../ports/kentik-query.ts";

type FetchImpl = typeof globalThis.fetch;

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, "");
const TRANSIENT_STATUS_CODES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_TIMEOUT_MS = 30_000;

class KentikClient implements KentikQuery {
  apiUrl: string;
  email: string;
  token: string | undefined;
  fetch: FetchImpl;
  maxRetries: number;
  timeoutMs: number;

  constructor({
    apiUrl,
    email,
    token,
    fetchImpl = globalThis.fetch,
    maxRetries = DEFAULT_MAX_RETRIES,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  }: KentikQueryConnection & { fetchImpl?: FetchImpl; maxRetries?: number; timeoutMs?: number }) {
    if (!apiUrl) {
      throw new Error("apiUrl is required");
    }
    if (!fetchImpl) {
      throw new Error("fetch is required");
    }
    this.apiUrl = trimTrailingSlash(apiUrl);
    this.email = email;
    this.token = token;
    this.fetch = fetchImpl;
    this.maxRetries = maxRetries;
    this.timeoutMs = timeoutMs;
  }

  async queryTopXData(query: unknown): Promise<unknown> {
    return this.postJson("/api/v5/query/topXdata", query);
  }

  async listDevices(): Promise<Record<string, any>[]> {
    const response = await this.getJson("/api/v5/devices");
    if (Array.isArray(response)) {
      return response;
    }
    if (Array.isArray(response?.devices)) {
      return response.devices;
    }
    return [];
  }

  async getJson(path: string): Promise<any> {
    return this.requestJson("GET", path);
  }

  async postJson(path: string, body: unknown): Promise<any> {
    return this.requestJson("POST", path, body);
  }

  async requestJson(method: string, path: string, body?: unknown): Promise<any> {
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      let response: Response;
      try {
        response = await this.fetch(`${this.apiUrl}${path}`, {
          method,
          headers: this.authHeaders(),
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        if (attempt < this.maxRetries) {
          await sleep(retryDelayMs(attempt));
          continue;
        }
        throw new Error(`Kentik API ${method} ${path} failed: ${(error as Error).message}`, { cause: error });
      }

      const text = await response.text();
      const parsed = parseJsonResponse(text);
      if (response.ok) {
        return parsed;
      }

      if (TRANSIENT_STATUS_CODES.has(response.status) && attempt < this.maxRetries) {
        await sleep(retryDelayMs(attempt, response.headers.get("retry-after")));
        continue;
      }

      const message = typeof parsed === "string" ? parsed : JSON.stringify(parsed);
      throw new Error(`Kentik API ${response.status}: ${message.slice(0, 500)}`);
    }

    throw new Error(`Kentik API ${method} ${path} failed after retry budget was exhausted.`);
  }

  authHeaders(): Record<string, string> {
    return {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "X-CH-Auth-Email": this.email,
      "X-CH-Auth-API-Token": this.token as string,
    };
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const retryDelayMs = (attempt: number, retryAfter?: string | null): number => {
  if (retryAfter) {
    const parsed = Number.parseFloat(retryAfter);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed * 1000;
    }
  }
  return Math.min(250 * 2 ** attempt, 4000);
};

const parseJsonResponse = (text: string): unknown => {
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export const kentikQueryClient = (connection: KentikQueryConnection): KentikQuery => new KentikClient(connection);
