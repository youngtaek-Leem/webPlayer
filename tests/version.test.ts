import { describe, expect, it } from 'vitest';
import { APP_VERSION, APP_VERSION_LABEL, shortVersion } from '../src/version';

describe('app version', () => {
  it('reads version 1.0.0 from package.json at build time', () => {
    expect(APP_VERSION).toBe('1.0.0');
    expect(APP_VERSION_LABEL).toBe('버전 1.0');
  });

  it('shortens semantic versions to major.minor and tolerates other formats', () => {
    expect(shortVersion('1.0.0')).toBe('1.0');
    expect(shortVersion('2.13.4')).toBe('2.13');
    expect(shortVersion('dev')).toBe('dev');
  });
});
