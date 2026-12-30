// @vitest-environment jsdom
import '../helpers/dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  engine: {
    attachVideo: vi.fn(),
    detachVideo: vi.fn(),
    beginTemporaryDoubleSpeed: vi.fn(),
    endTemporaryDoubleSpeed: vi.fn(),
    beginVideoScrubbing: vi.fn(),
    scrubVideoTo: vi.fn(),
    endVideoScrubbing: vi.fn(async () => {}),
    seekBy: vi.fn(),
    seekTo: vi.fn(),
    togglePlayPause: vi.fn(async () => {}),
    setRate: vi.fn(),
  },
}));

vi.mock('../../src/playback/engine', () => ({ playbackEngine: mocks.engine }));

import { VideoFullscreen } from '../../src/ui/VideoFullscreen';
import { usePlaybackStore } from '../../src/stores/playbackStore';
import { useUiStore } from '../../src/stores/uiStore';
import { makeItem } from '../helpers/media';

const video = makeItem({ id: 'Video/clip.mp4', title: '동영상 제목', duration: 90, mediaKind: 'video' });

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function controlsVisible() {
  return screen.queryByRole('button', { name: '전체화면 닫기' }) !== null;
}

let view: ReturnType<typeof render>;

beforeEach(() => {
  vi.useFakeTimers();
  Object.values(mocks.engine).forEach((fn) => fn.mockClear());
  mocks.engine.beginTemporaryDoubleSpeed.mockImplementation(() => {
    usePlaybackStore.getState().patch({ tempDoubleSpeed: true });
  });
  mocks.engine.endTemporaryDoubleSpeed.mockImplementation(() => {
    usePlaybackStore.getState().patch({ tempDoubleSpeed: false });
  });
  mocks.engine.beginVideoScrubbing.mockImplementation(() => {
    usePlaybackStore.getState().patch({ scrubbing: true });
  });
  mocks.engine.endVideoScrubbing.mockImplementation(async () => {
    usePlaybackStore.getState().patch({ scrubbing: false });
  });
  usePlaybackStore.getState().reset();
  usePlaybackStore.getState().patch({
    currentItem: video,
    isPlaying: true,
    duration: 90,
    currentTime: 10,
    rate: 1.5,
  });
  useUiStore.setState({ nowPlayingOpen: false, equalizerOpen: false, fullscreenOpen: true, folderHint: null });
});

afterEach(() => {
  if (view) cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

function mount() {
  view = render(<VideoFullscreen />);
  const gesture = view.container.querySelector('.fs-gesture') as HTMLElement;
  const slider = screen.getByLabelText('동영상 탐색') as HTMLInputElement;
  return { gesture, slider, container: view.container };
}

describe('VideoFullscreen — host & auto-hide (R24W)', () => {
  it('hosts the shared video element and returns it on unmount', () => {
    const { container } = mount();
    const host = container.querySelector('.fs-video') as HTMLElement;
    expect(screen.getByRole('dialog', { name: '전체화면 동영상' })).toBeTruthy();
    expect(screen.getByText('동영상 제목')).toBeTruthy();
    expect(mocks.engine.attachVideo).toHaveBeenCalledWith(host);
    expect(mocks.engine.detachVideo).not.toHaveBeenCalled();

    cleanup();
    view = undefined as unknown as ReturnType<typeof render>;
    expect(mocks.engine.detachVideo).toHaveBeenCalledWith(host);
  });

  it('hides controls 3 s after mount, and a tap shows them again and restarts the timer without hiding', () => {
    const { gesture } = mount();
    expect(controlsVisible()).toBe(true);

    advance(2999);
    expect(controlsVisible()).toBe(true);
    advance(1);
    expect(controlsVisible()).toBe(false);
    expect(screen.queryByRole('button', { name: '재생 속도 1.5×' })).toBeNull();

    // Tap after hidden: controls appear, then stay for another 3 s.
    fireEvent.pointerDown(gesture, { pointerId: 1, button: 0 });
    fireEvent.pointerUp(gesture, { pointerId: 1, button: 0 });
    expect(controlsVisible()).toBe(true);
    advance(2000);
    expect(controlsVisible()).toBe(true);

    // A second tap while visible does not toggle them off; it resets the 3 s timer.
    fireEvent.pointerDown(gesture, { pointerId: 1, button: 0 });
    fireEvent.pointerUp(gesture, { pointerId: 1, button: 0 });
    expect(controlsVisible()).toBe(true);
    advance(2000);
    expect(controlsVisible()).toBe(true); // 4 s since the first tap, but only 2 s since the last
    advance(1000);
    expect(controlsVisible()).toBe(false);
  });

  it('treats controls interactions (buttons, speed, play/pause) as activity that resets auto-hide', () => {
    const { gesture } = mount();
    advance(2500);

    // Opening the speed menu resets the hide timer (no hide at the original 3 s mark).
    fireEvent.click(screen.getByRole('button', { name: '재생 속도 1.5×' }));
    expect(screen.getByRole('menu', { name: '재생 속도' })).toBeTruthy();
    advance(1000);
    expect(controlsVisible()).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: '재생 속도' })).toBeNull();
    expect(controlsVisible()).toBe(true);

    // Play/pause changes (e.g. from the engine) also bump the timer.
    act(() => usePlaybackStore.getState().patch({ isPlaying: false }));
    advance(2500);
    expect(controlsVisible()).toBe(true);
    advance(500);
    expect(controlsVisible()).toBe(false);

    // Tapping the hidden layer brings controls back.
    fireEvent.pointerDown(gesture, { pointerId: 1, button: 0 });
    fireEvent.pointerUp(gesture, { pointerId: 1, button: 0 });
    expect(controlsVisible()).toBe(true);
  });

  it('close button asks the UI store to leave fullscreen; seek buttons call the engine and bump', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '30초 뒤로' }));
    expect(mocks.engine.seekBy).toHaveBeenCalledWith(-30);
    fireEvent.click(screen.getByRole('button', { name: '10초 앞으로' }));
    expect(mocks.engine.seekBy).toHaveBeenCalledWith(10);
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(mocks.engine.togglePlayPause).toHaveBeenCalledTimes(1);

    advance(2500);
    fireEvent.click(screen.getByRole('button', { name: '전체화면 닫기' }));
    expect(useUiStore.getState().fullscreenOpen).toBe(false);
  });
});

describe('VideoFullscreen — hold for 2× (R26W)', () => {
  it('holding for 250 ms while playing engages temporary 2× with a "2배속" badge and restores on release', () => {
    const { gesture } = mount();
    fireEvent.pointerDown(gesture, { pointerId: 3, button: 0 });
    advance(249);
    expect(mocks.engine.beginTemporaryDoubleSpeed).not.toHaveBeenCalled();
    expect(screen.queryByText('2배속')).toBeNull();

    advance(1);
    expect(mocks.engine.beginTemporaryDoubleSpeed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toBe('2배속');
    expect(usePlaybackStore.getState().tempDoubleSpeed).toBe(true);

    // Still holding past the auto-hide threshold: the badge stays, begin is called only once,
    // while the controls themselves hide on schedule.
    advance(4000);
    expect(screen.getByText('2배속')).toBeTruthy();
    expect(mocks.engine.beginTemporaryDoubleSpeed).toHaveBeenCalledTimes(1);
    expect(controlsVisible()).toBe(false);

    // Releasing a hold is not a tap: 2× ends, controls stay hidden until the next tap.
    fireEvent.pointerUp(gesture, { pointerId: 3, button: 0 });
    expect(mocks.engine.endTemporaryDoubleSpeed).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('2배속')).toBeNull();
    expect(controlsVisible()).toBe(false);

    fireEvent.pointerDown(gesture, { pointerId: 3, button: 0 });
    fireEvent.pointerUp(gesture, { pointerId: 3, button: 0 });
    expect(controlsVisible()).toBe(true);
    advance(2999);
    expect(controlsVisible()).toBe(true);
    advance(1);
    expect(controlsVisible()).toBe(false);
  });

  it('does nothing when held while paused, including on release; a short tap still shows controls', () => {
    usePlaybackStore.getState().patch({ isPlaying: false });
    const { gesture } = mount();
    advance(3000);
    expect(controlsVisible()).toBe(false);

    fireEvent.pointerDown(gesture, { pointerId: 4, button: 0 });
    advance(400);
    expect(mocks.engine.beginTemporaryDoubleSpeed).not.toHaveBeenCalled();
    expect(screen.queryByText('2배속')).toBeNull();

    // Releasing a long hold is not a tap: controls stay hidden (R26W no-op).
    fireEvent.pointerUp(gesture, { pointerId: 4, button: 0 });
    expect(mocks.engine.endTemporaryDoubleSpeed).not.toHaveBeenCalled();
    expect(controlsVisible()).toBe(false);

    // A short tap while paused is still a tap.
    fireEvent.pointerDown(gesture, { pointerId: 4, button: 0 });
    advance(100);
    fireEvent.pointerUp(gesture, { pointerId: 4, button: 0 });
    expect(mocks.engine.beginTemporaryDoubleSpeed).not.toHaveBeenCalled();
    expect(controlsVisible()).toBe(true);
    advance(3000);
    expect(controlsVisible()).toBe(false);
  });

  it('a short tap while playing never triggers 2× and does not toggle controls off', () => {
    const { gesture } = mount();
    advance(3000);
    expect(controlsVisible()).toBe(false);

    fireEvent.pointerDown(gesture, { pointerId: 5, button: 0 });
    advance(100);
    fireEvent.pointerUp(gesture, { pointerId: 5, button: 0 });
    expect(mocks.engine.beginTemporaryDoubleSpeed).not.toHaveBeenCalled();
    expect(controlsVisible()).toBe(true);

    fireEvent.pointerDown(gesture, { pointerId: 5, button: 0 });
    advance(50);
    fireEvent.pointerUp(gesture, { pointerId: 5, button: 0 });
    expect(controlsVisible()).toBe(true);
  });

  it('leaving fullscreen while holding releases temporary 2× and pending scrubbing', () => {
    const { gesture } = mount();
    fireEvent.pointerDown(gesture, { pointerId: 6, button: 0 });
    advance(300);
    expect(usePlaybackStore.getState().tempDoubleSpeed).toBe(true);

    // Unmounting while still holding cleans up the temporary speed and scrubbing state.
    cleanup();
    view = undefined as unknown as ReturnType<typeof render>;
    expect(mocks.engine.endTemporaryDoubleSpeed).toHaveBeenCalled();
    expect(mocks.engine.endVideoScrubbing).toHaveBeenCalledTimes(1);
  });
});

describe('VideoFullscreen — live scrubbing (R27W)', () => {
  it('drags scrub live, suppress auto-hide while scrubbing and commit on release', () => {
    const { slider } = mount();
    advance(2000);
    expect(controlsVisible()).toBe(true);

    fireEvent.pointerDown(slider, { pointerId: 1, button: 0 });
    expect(mocks.engine.beginVideoScrubbing).toHaveBeenCalledTimes(1);
    expect(usePlaybackStore.getState().scrubbing).toBe(true);

    // The pending hide timer is cancelled while the drag is active.
    advance(5000);
    expect(controlsVisible()).toBe(true);

    fireEvent.change(slider, { target: { value: '40' } });
    expect(mocks.engine.scrubVideoTo).toHaveBeenLastCalledWith(40);
    fireEvent.change(slider, { target: { value: '55' } });
    expect(mocks.engine.scrubVideoTo).toHaveBeenLastCalledWith(55);
    expect(mocks.engine.scrubVideoTo).toHaveBeenCalledTimes(2);

    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(mocks.engine.scrubVideoTo).toHaveBeenLastCalledWith(55);
    expect(mocks.engine.scrubVideoTo).toHaveBeenCalledTimes(3);
    expect(mocks.engine.endVideoScrubbing).toHaveBeenCalledTimes(1);
    expect(usePlaybackStore.getState().scrubbing).toBe(false);

    // Auto-hide resumes after the drag ends.
    advance(2999);
    expect(controlsVisible()).toBe(true);
    advance(1);
    expect(controlsVisible()).toBe(false);
  });

  it('keyboard / non-pointer slider changes seek directly without entering scrub mode', () => {
    const { slider } = mount();
    fireEvent.change(slider, { target: { value: '60' } });
    expect(mocks.engine.seekTo).toHaveBeenCalledWith(60);
    expect(mocks.engine.beginVideoScrubbing).not.toHaveBeenCalled();
    expect(mocks.engine.scrubVideoTo).not.toHaveBeenCalled();
    expect(mocks.engine.endVideoScrubbing).not.toHaveBeenCalled();
    expect(usePlaybackStore.getState().scrubbing).toBe(false);
  });

  it('shows live time labels from the playback store', () => {
    mount();
    expect(screen.getByText('0:10')).toBeTruthy();
    expect(screen.getByText('1:30')).toBeTruthy();
    act(() => usePlaybackStore.getState().patch({ currentTime: 65 }));
    expect(screen.getByText('1:05')).toBeTruthy();
  });
});
