export const SOURCE_TIMEOUT_MS = 5000;

/** GET a public endpoint with the per-source timeout; throws on non-2xx. */
export async function fetchTextWithTimeout(
  url: string,
  headers: Record<string, string> = {}
): Promise<string> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }
  return response.text();
}

/** Same as fetchTextWithTimeout, parsed as JSON. */
export async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string> = {}
): Promise<unknown> {
  const text = await fetchTextWithTimeout(url, headers);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Upstream returned non-JSON response');
  }
}
