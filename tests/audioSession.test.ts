import { describe, expect, it } from 'vitest';
import { enableBackgroundAudio } from '../src/playback/audioSession';

describe('enableBackgroundAudio (R12W)', () => {
  it('switches the Safari audio session to playback', () => {
    const nav = { audioSession: { type: 'auto' } };
    expect(enableBackgroundAudio(nav)).toBe(true);
    expect(nav.audioSession.type).toBe('playback');
  });

  it('is idempotent when the session is already playback', () => {
    const session = { type: 'playback' };
    const nav = { audioSession: session };
    expect(enableBackgroundAudio(nav)).toBe(true);
    expect(session.type).toBe('playback');
  });

  it('silently skips browsers without the Audio Session API', () => {
    expect(enableBackgroundAudio(undefined)).toBe(false);
    expect(enableBackgroundAudio(null)).toBe(false);
    expect(enableBackgroundAudio({})).toBe(false);
    expect(enableBackgroundAudio({ audioSession: null })).toBe(false);
  });

  it('returns false when the browser rejects the session type', () => {
    const session: { type: string } = { type: 'auto' };
    Object.defineProperty(session, 'type', {
      get() {
        throw new Error('not allowed');
      },
      set() {
        throw new Error('not allowed');
      },
    });
    const nav = { audioSession: session };
    expect(() => enableBackgroundAudio(nav)).not.toThrow();
    expect(enableBackgroundAudio(nav)).toBe(false);
  });
});
