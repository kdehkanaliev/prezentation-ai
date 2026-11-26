interface FetchJsonOptions {
  timeoutMs: number;
  headers: Record<string, string>;
}

const MAX_RATE_LIMIT_RETRY_MS = 2000;

function rateLimitDelay(response: Response): number {
  const raw = response.headers?.get?.('retry-after');
  const seconds = raw ? Number(raw) : Number.NaN;

  if (Number.isFinite(seconds)) {
    return Math.min(Math.max(seconds * 1000, 0), MAX_RATE_LIMIT_RETRY_MS);
  }

  return 250;
}

export async function fetchJson<T>(
  url: string,
  options: FetchJsonOptions,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const response = await fetch(url, {
        headers: options.headers,
        signal: controller.signal,
      });

      if (response.status === 429 && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, rateLimitDelay(response)));
        continue;
      }

      if (!response.ok) {
        throw new Error(`Provider request failed with status ${response.status}`);
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('Provider request failed after rate limit retry');
}
