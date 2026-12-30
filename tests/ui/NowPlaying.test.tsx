// @vitest-environment jsdom
import '../helpers/dom';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  excludeItem: vi.fn(async () => {}),
  engine: {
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
  },
}));

vi.mock('../../src/playback/engine', () => ({ playbackEngine: mocks.engine }));
vi.mock('../../src/library/libraryController', () => ({ excludeItem: mocks.excludeItem }));

import { NowPlayingScreen } from '../../src/ui/NowPlaying';
import { makeDefaultEffectsData } from '../../src/audio/effectsMath';
import { useEffectsStore } from '../../src/stores/effectsStore';
import { useLibraryStore } from '../../src/stores/libraryStore';
import { usePlaybackStore } from '../../src/stores/playbackStore';
import { useUiStore } from '../../src/stores/uiStore';
import { makeItem } from '../helpers/media';

const audio = makeItem({
  id: 'Music/song.mp3',
  title: '노래 제목',
  artist: '가수',
  duration: 200,
  sampleRate: 44100,
  channelCount: 2,
  bitDepth: 16,
  bitrateKbps: 320,
});
const video = makeItem({ id: 'Video/clip.mp4', title: '동영상 제목', duration: 90, mediaKind: 'video' });

function reset() {
  // Reuse the module-level mock functions, clearing every call between tests.
  mocks.excludeItem.mockClear();
  Object.values(mocks.engine).forEach((fn) => fn.mockClear());
  usePlaybackStore.getState().reset();
  usePlaybackStore.getState().patch({ duration: 200, currentTime: 30 });
  useLibraryStore.setState({ favorites: [], items: [audio, video] });
  useEffectsStore.setState(makeDefaultEffectsData());
  useUiStore.setState({ nowPlayingOpen: true, equalizerOpen: false, fullscreenOpen: false, folderHint: null });
}

beforeEach(reset);
afterEach(cleanup);

describe('NowPlayingScreen — audio (R11/R16/R17/R18/R25)', () => {
  beforeEach(() => {
    usePlaybackStore.getState().patch({ currentItem: audio, isPlaying: true, rate: 1, shuffle: false, repeat: 'off' });
  });

  it('shows artwork area, title, artist, audio info, EQ status line and times', () => {
    render(<NowPlayingScreen />);
    const dialog = screen.getByRole('dialog', { name: '재생 중' });
    expect(within(dialog).getByRole('heading', { name: '노래 제목' })).toBeTruthy();
    expect(within(dialog).getByText('가수')).toBeTruthy();
    expect(within(dialog).getByText('44.1 kHz · 스테레오 · 16-bit · 320 kbps')).toBeTruthy();
    expect(within(dialog).getByText('EQ: Flat · 컴프레션 꺼짐')).toBeTruthy();
    expect(within(dialog).getByText('0:30')).toBeTruthy();
    expect(within(dialog).getByText('3:20')).toBeTruthy();
    expect(within(dialog).queryByText('동영상 · 마스터 게인 0 dB')).toBeNull();
    expect(within(dialog).getByRole('button', { name: '재생 속도 1×' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: '이퀄라이저' })).toBeTruthy();
  });

  it('wires transport, seek, shuffle, repeat, favorite, equalizer and close controls', () => {
    render(<NowPlayingScreen />);
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(mocks.engine.togglePlayPause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '30초 뒤로' }));
    expect(mocks.engine.seekBy).toHaveBeenCalledWith(-30);
    fireEvent.click(screen.getByRole('button', { name: '10초 앞으로' }));
    expect(mocks.engine.seekBy).toHaveBeenCalledWith(10);
    fireEvent.click(screen.getByRole('button', { name: '이전 항목' }));
    expect(mocks.engine.previous).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '다음 항목' }));
    expect(mocks.engine.next).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: '랜덤 재생: 꺼짐' }));
    expect(mocks.engine.setShuffle).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: '반복 모드: 반복 꺼짐' }));
    expect(mocks.engine.setRepeat).toHaveBeenCalledWith('all');

    fireEvent.click(screen.getByRole('button', { name: '즐겨찾기' }));
    expect(useLibraryStore.getState().favorites).toEqual([audio.id]);
    expect(screen.getByRole('button', { name: '즐겨찾기 해제' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '이퀄라이저' }));
    expect(useUiStore.getState().equalizerOpen).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '재생 화면 닫기' }));
    expect(useUiStore.getState().nowPlayingOpen).toBe(false);
  });

  it('reflects playing / paused, shuffle, repeat-one and effects state from the stores', () => {
    usePlaybackStore.getState().patch({ isPlaying: false, shuffle: true, repeat: 'one' });
    useEffectsStore.getState().selectBuiltInPreset('voiceBoost');
    const { rerender } = render(<NowPlayingScreen />);
    expect(screen.getAllByRole('button', { name: '재생' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '랜덤 재생: 켜짐' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '반복 모드: 한 곡 반복' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('EQ: 음성 강조 · 컴프레션 켜짐')).toBeTruthy();
    rerender(<NowPlayingScreen />);
  });

  it('seek slider scrubs live without committing until release', () => {
    render(<NowPlayingScreen />);
    const slider = screen.getByLabelText('재생 위치') as HTMLInputElement;
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('200');

    fireEvent.pointerDown(slider, { pointerId: 1, button: 0 });
    fireEvent.change(slider, { target: { value: '75' } });
    expect(mocks.engine.seekTo).not.toHaveBeenCalled();
    expect(screen.getByText('1:15')).toBeTruthy(); // preview time follows the drag

    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(mocks.engine.seekTo).toHaveBeenCalledTimes(1);
    expect(mocks.engine.seekTo).toHaveBeenCalledWith(75);
    // The preview clears once the drag ends; the store's currentTime (30 s) shows again.
    expect(screen.getByText('0:30')).toBeTruthy();
  });

  it('keyboard slider changes commit immediately', () => {
    render(<NowPlayingScreen />);
    const slider = screen.getByLabelText('재생 위치');
    fireEvent.change(slider, { target: { value: '120' } });
    expect(mocks.engine.seekTo).toHaveBeenCalledWith(120);
  });

  it('speed menu lists all seven iOS speeds with the current one checked, and applies a choice', () => {
    render(<NowPlayingScreen />);
    fireEvent.click(screen.getByRole('button', { name: '재생 속도 1×' }));
    const menu = screen.getByRole('menu', { name: '재생 속도' });
    const options = within(menu).getAllByRole('menuitemradio');
    expect(options.map((option) => option.textContent)).toEqual(['0.5×', '0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×']);
    expect(options[2].getAttribute('aria-checked')).toBe('true');
    expect(options[0].getAttribute('aria-checked')).toBe('false');

    fireEvent.click(options[4]);
    expect(mocks.engine.setRate).toHaveBeenCalledWith(1.5);
    expect(screen.queryByRole('menu', { name: '재생 속도' })).toBeNull();

    act(() => usePlaybackStore.getState().patch({ rate: 1.5 }));
    expect(screen.getByRole('button', { name: '재생 속도 1.5×' })).toBeTruthy();
  });

  it('shows autoplay-blocked hint and playback errors', () => {
    usePlaybackStore.getState().patch({ autoplayBlocked: true, error: '재생할 수 없는 파일입니다.' });
    render(<NowPlayingScreen />);
    expect(screen.getByText('브라우저가 자동 재생을 막았습니다. 재생 버튼을 눌러 이어서 들어보세요.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('재생할 수 없는 파일입니다.');
  });

  it('exclude asks for confirmation and excludes only after confirming', () => {
    render(<NowPlayingScreen />);
    fireEvent.click(screen.getByRole('button', { name: '목록에서 제외' }));
    const confirm = screen.getByRole('alertdialog', { name: "'노래 제목' 항목을 목록에서 제외할까요?" });
    expect(mocks.excludeItem).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole('button', { name: '취소' }));
    expect(mocks.excludeItem).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '목록에서 제외' }));
    fireEvent.click(screen.getByRole('button', { name: '제외' }));
    expect(mocks.excludeItem).toHaveBeenCalledWith(audio.id);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('closes itself when there is no current item', () => {
    usePlaybackStore.getState().patch({ currentItem: null });
    render(<NowPlayingScreen />);
    expect(useUiStore.getState().nowPlayingOpen).toBe(false);
  });
});

describe('NowPlayingScreen — video (R17/R23/R25/R29)', () => {
  beforeEach(() => {
    usePlaybackStore.getState().patch({ currentItem: video, isPlaying: true, duration: 90, currentTime: 10, rate: 1 });
  });

  it('hosts the shared video element, shows only the master-gain status line and hides top-bar speed', () => {
    const { container } = render(<NowPlayingScreen />);
    const host = container.querySelector('.np-video') as HTMLElement;
    expect(host).toBeTruthy();
    expect(mocks.engine.attachVideo).toHaveBeenCalledTimes(1);
    expect(mocks.engine.attachVideo).toHaveBeenCalledWith(host);

    expect(screen.getByText('동영상 · 마스터 게인 0 dB')).toBeTruthy();
    expect(screen.queryByText(/EQ:/)).toBeNull();
    expect(screen.queryByText(/kHz/)).toBeNull();
    // One speed button: the overlay capsule on the video surface.
    expect(screen.getAllByRole('button', { name: /재생 속도/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: '재생 속도 1×' }).className).toContain('speed-btn-overlay');

    const tapLayer = container.querySelector('.np-video-tap') as HTMLButtonElement;
    fireEvent.click(tapLayer);
    expect(mocks.engine.togglePlayPause).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '전체화면' }));
    expect(useUiStore.getState().fullscreenOpen).toBe(true);
    // The host element is returned when fullscreen takes over.
    expect(mocks.engine.detachVideo).toHaveBeenCalledWith(host);
  });

  it('re-attaches the video host when fullscreen closes again and detaches on unmount', () => {
    useUiStore.setState({ fullscreenOpen: true });
    const { container, unmount } = render(<NowPlayingScreen />);
    const host = container.querySelector('.np-video') as HTMLElement;
    expect(mocks.engine.attachVideo).not.toHaveBeenCalled();

    act(() => useUiStore.setState({ fullscreenOpen: false }));
    expect(mocks.engine.attachVideo).toHaveBeenCalledWith(host);

    unmount();
    expect(mocks.engine.detachVideo).toHaveBeenCalledWith(host);
  });
});
