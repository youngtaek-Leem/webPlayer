// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackEngine } from '../src/playback/engine';
import { usePlaybackStore } from '../src/stores/playbackStore';
import type { MediaItem } from '../src/types';

class FakeContext extends EventTarget {
  state: string;
  currentTime = 0;
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });

  constructor(state: string) {
    super();
    this.state = state;
  }
}

type EngineInternals = {
  ctx: FakeContext | null;
  current: MediaItem | null;
  loadedId: string | null;
  resumeContext(): Promise<void>;
  prepareAudioContextForPlayback(): Promise<void>;
  ensureContext(): FakeContext | null;
  startPlayback(): Promise<boolean>;
};

function fakeContext(state: string): FakeContext {
  return new FakeContext(state);
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

function enableFakeAudioContext(): void {
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    value: class extends FakeContext {
      constructor() {
        super('running');
      }
    },
  });
}

const audioItem: MediaItem = {
  id: 'Music/a.mp3',
  relativePath: 'Music/a.mp3',
  folderKey: 'Music',
  fileName: 'a.mp3',
  mediaKind: 'audio',
  title: 'A',
  fileSizeBytes: 3,
  modifiedAt: 1000,
  fingerprint: '3:1000',
  duration: 100,
};

describe('PlaybackEngine audio session (R12W)', () => {
  let audioSessionDescriptor: PropertyDescriptor | undefined;
  let visibilityDescriptor: PropertyDescriptor | undefined;
  let audioContextDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    audioSessionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'audioSession');
    visibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    audioContextDescriptor = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    // jsdom has no media implementation; silence "Not implemented" noise.
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    usePlaybackStore.getState().reset();
  });

  afterEach(() => {
    if (audioSessionDescriptor) Object.defineProperty(navigator, 'audioSession', audioSessionDescriptor);
    else Reflect.deleteProperty(navigator, 'audioSession');
    if (visibilityDescriptor) Object.defineProperty(document, 'visibilityState', visibilityDescriptor);
    else Reflect.deleteProperty(document, 'visibilityState');
    if (audioContextDescriptor) Object.defineProperty(window, 'AudioContext', audioContextDescriptor);
    else Reflect.deleteProperty(window, 'AudioContext');
    document.querySelectorAll('#media-holder').forEach((node) => node.remove());
    usePlaybackStore.getState().reset();
    vi.useRealTimers();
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

  it('reconnects a running context with suspend → resume after returning from another app while paused', async () => {
    const session = { type: 'auto' };
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    const internal = engine as unknown as EngineInternals;
    const ctx = fakeContext('running');
    internal.ctx = ctx;
    internal.current = audioItem;

    // Paused in the app → switch to YouTube (hidden) → come back (visible).
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    setVisibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(ctx.suspend).not.toHaveBeenCalled();

    await internal.prepareAudioContextForPlayback();
    expect(session.type).toBe('playback');
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.suspend.mock.invocationCallOrder[0]).toBeLessThan(ctx.resume.mock.invocationCallOrder[0]);
    expect(ctx.state).toBe('running');

    // The reconnect happened once; the next play does not cycle the context again.
    await internal.prepareAudioContextForPlayback();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    engine.destroy();
  });

  it('resumes an interrupted context with resume() only, then reconnects a context stuck in running', async () => {
    enableFakeAudioContext();
    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    const internal = engine as unknown as EngineInternals;
    const ctx = internal.ensureContext()!;

    // Interruption while the state is visible: suspend() can hang while interrupted.
    ctx.state = 'interrupted';
    ctx.dispatchEvent(new Event('statechange'));
    await internal.prepareAudioContextForPlayback();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.suspend).not.toHaveBeenCalled();
    expect(ctx.state).toBe('running');

    // iOS can report `running` again while the output stays silent: the next
    // play gesture runs a full suspend → resume cycle.
    ctx.state = 'interrupted';
    ctx.dispatchEvent(new Event('statechange'));
    ctx.state = 'running';
    await internal.prepareAudioContextForPlayback();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    engine.destroy();
  });

  it('marks the context for reconnect when its clock stops advancing while visible', async () => {
    vi.useFakeTimers();
    enableFakeAudioContext();
    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    const internal = engine as unknown as EngineInternals;
    const ctx = internal.ensureContext()!;
    ctx.currentTime = 5;
    setVisibility('visible');

    vi.advanceTimersByTime(800);
    await internal.prepareAudioContextForPlayback();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    engine.destroy();
  });

  it('reconnects before el.play() when starting playback after backgrounding paused', async () => {
    const engine = new PlaybackEngine();
    engine.ensureInitialized();
    const internal = engine as unknown as EngineInternals;
    const ctx = fakeContext('running');
    internal.ctx = ctx;
    internal.current = audioItem;
    internal.loadedId = audioItem.id;
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    setVisibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));

    await internal.startPlayback();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.resume.mock.invocationCallOrder[0]).toBeLessThan(play.mock.invocationCallOrder[0]);
    expect(play).toHaveBeenCalledTimes(1);
    expect(usePlaybackStore.getState().isPlaying).toBe(true);
    engine.destroy();
  });
});
