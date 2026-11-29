import { describe, expect, it } from 'bun:test';
import { instanceName } from './instance.ts';

describe('instanceName', () => {
  it('uses a cleaned INSTANCE_NAME', () => {
    expect(instanceName({ INSTANCE_NAME: ' Raspberry Pi <x> ' })).toBe('Raspberry Pi x');
  });
  it('has a default', () => {
    expect(instanceName({})).toBe('search-mcp');
  });
});
