// @vitest-environment jsdom
import '../helpers/dom';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  initializeLibrary: vi.fn(async () => {}),
  openFolderPicker: vi.fn(async () => {}),
  openIndividualFilesPicker: vi.fn(async () => {}),
  clearFolderAccess: vi.fn(),
  excludeItem: vi.fn(async () => {}),
  playItemFromLibrary: vi.fn(async () => {}),
  rescanCurrent: vi.fn(async () => {}),
  restoreExcluded: vi.fn(async () => {}),
  engine: {
    ensureInitialized: vi.fn(),
    togglePlayPause: vi.fn(async () => {}),
    next: vi.fn(async () => {}),
    previous: vi.fn(async () => {}),
    seekBy: vi.fn(),
    seekTo: vi.fn(),
    setRate: vi.fn(),
    setRepeat: vi.fn(),
    setShuffle: vi.fn(),
    attachVideo: vi.fn(),
    detachVideo: vi.fn(),
    beginTemporaryDoubleSpeed: vi.fn(),
    endTemporaryDoubleSpeed: vi.fn(),
    beginVideoScrubbing: vi.fn(),
    scrubVideoTo: vi.fn(),
    endVideoScrubbing: vi.fn(async () => {}),
  },
}));

vi.mock('../../src/library/libraryController', () => ({
  initializeLibrary: mocks.initializeLibrary,
  openFolderPicker: mocks.openFolderPicker,
  openIndividualFilesPicker: mocks.openIndividualFilesPicker,
  clearFolderAccess: mocks.clearFolderAccess,
  excludeItem: mocks.excludeItem,
  playItemFromLibrary: mocks.playItemFromLibrary,
  rescanCurrent: mocks.rescanCurrent,
  restoreExcluded: mocks.restoreExcluded,
}));
vi.mock('../../src/playback/engine', () => ({ playbackEngine: mocks.engine }));

import { App } from '../../src/App';
import { makeDefaultEffectsData } from '../../src/audio/effectsMath';
import { useEffectsStore } from '../../src/stores/effectsStore';
import { makeInitialLibraryData, useLibraryStore } from '../../src/stores/libraryStore';
import { usePlaybackStore } from '../../src/stores/playbackStore';
import { useUiStore } from '../../src/stores/uiStore';
import { makeItem } from '../helpers/media';

const audio = makeItem({ id: 'Music/a.mp3', title: 'Audio Song', duration: 100 });
const video = makeItem({ id: 'Video/v.mp4', title: 'Video Clip', duration: 100, mediaKind: 'video' });

beforeEach(() => {
  mocks.initializeLibrary.mockClear();
  mocks.engine.ensureInitialized.mockClear();
  Object.values(mocks.engine).forEach((fn) => fn.mockClear());
  localStorage.clear();
  useEffectsStore.setState(makeDefaultEffectsData());
  useLibraryStore.setState({
    ...makeInitialLibraryData(),
    items: [],
    filesAvailable: false,
    scanning: false,
    scanProgress: null,
    scanError: null,
    editingOrder: false,
    draftOrder: null,
    notice: null,
  });
  usePlaybackStore.getState().reset();
  useUiStore.setState({ nowPlayingOpen: false, equalizerOpen: false, fullscreenOpen: false, folderHint: null });
});

afterEach(cleanup);

describe('App shell lifecycle', () => {
  it('initializes the engine and library once and shows the library screen', () => {
    render(<App />);
    expect(mocks.engine.ensureInitialized).toHaveBeenCalledTimes(1);
    expect(mocks.initializeLibrary).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1, name: '내 미디어' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '재생 중' })).toBeNull();
  });

  it('opens the now-playing screen for a loaded item and closes it when playback stops', () => {
    usePlaybackStore.getState().patch({ currentItem: audio, duration: 100 });
    useUiStore.setState({ nowPlayingOpen: true });
    render(<App />);
    expect(screen.getByRole('dialog', { name: '재생 중' })).toBeTruthy();

    act(() => usePlaybackStore.getState().patch({ currentItem: null }));
    expect(useUiStore.getState().nowPlayingOpen).toBe(false);
    expect(screen.queryByRole('dialog', { name: '재생 중' })).toBeNull();
  });

  it('closes fullscreen when the current item is not a video, and keeps it for video', () => {
    usePlaybackStore.getState().patch({ currentItem: audio });
    useUiStore.setState({ fullscreenOpen: true });
    render(<App />);
    expect(useUiStore.getState().fullscreenOpen).toBe(false);
    expect(screen.queryByRole('dialog', { name: '전체화면 동영상' })).toBeNull();
  });

  it('renders fullscreen video for a video item and closes it when playback switches to audio', () => {
    usePlaybackStore.getState().patch({ currentItem: video, duration: 100 });
    useUiStore.setState({ fullscreenOpen: true });
    render(<App />);
    expect(screen.getByRole('dialog', { name: '전체화면 동영상' })).toBeTruthy();
    expect(mocks.engine.attachVideo).toHaveBeenCalledTimes(1);

    act(() => usePlaybackStore.getState().patch({ currentItem: audio }));
    expect(useUiStore.getState().fullscreenOpen).toBe(false);
    expect(screen.queryByRole('dialog', { name: '전체화면 동영상' })).toBeNull();
    expect(mocks.engine.detachVideo).toHaveBeenCalledTimes(1);
  });

  it('shows the equalizer overlay independently of now playing', () => {
    usePlaybackStore.getState().patch({ currentItem: audio });
    useUiStore.setState({ equalizerOpen: true });
    render(<App />);
    expect(screen.getByRole('dialog', { name: '이퀄라이저' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '재생 중' })).toBeNull();
  });
});
