/** Lets the app run under a path prefix (BASE_PATH at build time, e.g. "/search-mcp/"). */
export const BASE_PATH = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Public address of this app, without a trailing slash. */
export const appOrigin = (): string => `${window.location.origin}${BASE_PATH}`;

/** Adds the prefix to a root-relative path. */
export const withBase = (path: string): string => `${BASE_PATH}${path}`;

/** Sends every root-relative fetch through the prefix. */
export function installBaseFetch(): void {
  if (!BASE_PATH) return;
  const plainFetch = window.fetch.bind(window);
  window.fetch = (input, init) =>
    plainFetch(
      typeof input === 'string' && input.startsWith('/') && !input.startsWith('//')
        ? withBase(input)
        : input,
      init
    );
}
