import { describe, expect, it } from 'bun:test';
import { buildRuntimeConfigScript } from './runtimeConfig.ts';

describe('buildRuntimeConfigScript', () => {
  it('passes the Cloud Run key to the browser', () => {
    expect(buildRuntimeConfigScript({ VITE_FIREBASE_API_KEY: ' abc ' })).toContain(
      '"firebaseApiKey":"abc"'
    );
  });

  it('stays empty without a key and never exposes other variables', () => {
    const script = buildRuntimeConfigScript({ ACCESS_PASSWORD: 'hidden' });
    expect(script).toContain('"firebaseApiKey":""');
    expect(script).not.toContain('hidden');
  });
});
