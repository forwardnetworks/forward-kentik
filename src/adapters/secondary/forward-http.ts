// The Forward HTTP API: Basic auth, retries on transient responses, and a per-request timeout.
import { setTimeout as sleep } from "node:timers/promises";
import type { ConnectForward, ForwardApi, ForwardInventory, IntentCheck } from "../../ports/forward-api.ts";

const TRANSIENT_STATUS_CODES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

const parseResponseBody = (text: string): unknown => {
  if (text.length === 0) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const retryDelayMs = (attempt: number, retryAfter?: string | null): number => {
  if (retryAfter) {
    const parsed = Number.parseFloat(retryAfter);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed * 1000;
    }
  }
  return Math.min(250 * 2 ** attempt, 4000);
};

export const connectForward: ConnectForward = ({ baseUrl, user, password, maxRetries, timeoutMs }): ForwardApi => {
  const auth = Buffer.from(`${user}:${password}`).toString("base64");
  const root = baseUrl.replace(/\/+$/, "");

  const api = async (method: string, apiPath: string, options: { body?: unknown; headers?: Record<string, string> } = {}): Promise<any> => {
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(`${root}/api${apiPath}`, {
          method,
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: "application/json",
            "User-Agent": "forward-kentik-importer/0.1",
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers,
          },
          body: options.body ? JSON.stringify(options.body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        if (attempt < maxRetries) {
          await sleep(retryDelayMs(attempt));
          continue;
        }
        throw new Error(`${method} /api${apiPath} failed: ${(error as Error).message}`, { cause: error });
      }

      const text = await response.text();
      if (response.ok) {
        return response.status === 204 ? null : parseResponseBody(text);
      }

      if (TRANSIENT_STATUS_CODES.has(response.status) && attempt < maxRetries) {
        await sleep(retryDelayMs(attempt, response.headers.get("retry-after")));
        continue;
      }

      throw new Error(`${method} /api${apiPath} failed with ${response.status}: ${text.slice(0, 500)}`);
    }

    throw new Error(`${method} /api${apiPath} failed after retry budget was exhausted.`);
  };

  return {
    latestProcessedSnapshot: (networkId) => api("GET", `/networks/${networkId}/snapshots/latestProcessed`),
    listChecks: (snapshotId) => api("GET", `/snapshots/${snapshotId}/checks?type=Existential`),
    createChecks: (snapshotId, checks: IntentCheck[]) => api("POST", `/snapshots/${snapshotId}/checks?bulk`, { body: checks }),
    deleteCheck: (snapshotId, checkId) => api("DELETE", `/snapshots/${snapshotId}/checks/${encodeURIComponent(checkId)}`),
    lookupHost: (networkId, specifier) => api("GET", `/networks/${networkId}/hosts/${encodeURIComponent(specifier)}`),
    listDevices: (networkId) => api("GET", `/networks/${networkId}/devices`),
  };
};

// A single read of the device inventory: no retries and no timeout, as the location map template has always done.
export const forwardInventory = ({ baseUrl, user, password }: { baseUrl: string; user: string; password: string }): ForwardInventory => ({
  listDevices: async (networkId) => {
    const apiPath = `/networks/${networkId}/devices`;
    const root = baseUrl.replace(/\/+$/, "");
    const auth = Buffer.from(`${user}:${password}`).toString("base64");
    const response = await fetch(`${root}/api${apiPath}`, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: "application/json",
      },
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`GET /api${apiPath} failed with ${response.status}: ${text.slice(0, 500)}`);
    }
    return JSON.parse(text);
  },
});
