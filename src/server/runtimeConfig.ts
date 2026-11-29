/**
 * Browser settings read when the server runs, so Cloud Run variables work without rebuilding.
 * The Firebase web key is public by design (restrict it in Google Cloud). Never add real secrets here.
 */
export function buildRuntimeConfigScript(env: Record<string, string | undefined>): string {
  const firebaseApiKey = env.VITE_FIREBASE_API_KEY?.trim() || env.FIREBASE_API_KEY?.trim() || '';
  const json = JSON.stringify({ firebaseApiKey }).replace(/</g, '\\u003c');
  return `window.__RUNTIME_CONFIG__ = ${json};\n`;
}
