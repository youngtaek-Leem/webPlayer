// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackEngine } from '../src/playback/engine';
import { usePlaybackStore } from '../src/stores/playbackStore';

type FakeContext = { state: string; resume: ReturnType<typeof vi.fn> };
type EngineInternals = { ctx: FakeContext | null; resumeContext(): Promise<void> };

function fakeContext(state: string): FakeContext {
  const ctx: FakeContext = {
    state,
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
  };
  return ctx;
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

describe('PlaybackEngine audio session (R12W)', () => {
  let audioSessionDescriptor: PropertyDescriptor | undefined;
  let visibilityDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    audioSessionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'audioSession');
    visibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    // jsdom has no media implementation; silence "Not implemented" noise from destroy().
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    usePlaybackStore.getState().reset();
  });

  afterEach(() => {
    if (audioSessionDescriptor) Object.defineProperty(navigator, 'audioSession', audioSessionDescriptor);
    else Reflect.deleteProperty(navigator, 'audioSession');
    if (visibilityDescriptor) Object.defineProperty(document, 'visibilityState', visibilityDescriptor);
    else Reflect.deleteProperty(document, 'visibilityState');
    document.querySelectorAll('#media-holder').forEach((node) => node.remove());
    usePlaybackStore.getState().reset();
    vi.restoreAllMocks();
  });

  it('declares the playback audio session when the engine initializes', () => {
    const session = { type: 'auto' };
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });

    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    expect(session.type).toBe('playback');
    engine.destroy();
  });

  it('resumes a suspended or interrupted context before playback', async () => {
    for (const state of ['suspended', 'interrupted']) {
      const engine = new PlaybackEngine();
      engine.ensureInitialized();
      const ctx = fakeContext(state);
      (engine as unknown as EngineInternals).ctx = ctx;
      await (engine as unknown as EngineInternals).resumeContext();
      expect(ctx.resume).toHaveBeenCalledTimes(1);
      expect(ctx.state).toBe('running');
      engine.destroy();
    }
  });

  it('retries resuming an interrupted context when the page becomes visible', async () => {
    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    const ctx = fakeContext('interrupted');
    (engine as unknown as EngineInternals).ctx = ctx;
    usePlaybackStore.getState().patch({ isPlaying: true });
    setVisibility('visible');

    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalledTimes(1));
    expect(ctx.state).toBe('running');

    // Already running: further visibility changes do not resume again.
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    engine.destroy();
  });

  it('does not resume a context when playback is idle', async () => {
    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    const ctx = fakeContext('suspended');
    (engine as unknown as EngineInternals).ctx = ctx;
    setVisibility('visible');

    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(ctx.resume).not.toHaveBeenCalled();
    engine.destroy();
  });
});
