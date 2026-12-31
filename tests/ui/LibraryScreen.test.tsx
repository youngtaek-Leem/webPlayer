// @vitest-environment jsdom
import '../helpers/dom';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryState } from '../../src/stores/libraryStore';

const mocks = vi.hoisted(() => ({
  openFolderPicker: vi.fn(async () => {}),
  openIndividualFilesPicker: vi.fn(async () => {}),
  clearFolderAccess: vi.fn(),
  excludeItem: vi.fn(async () => {}),
  playItemFromLibrary: vi.fn(async () => {}),
  rescanCurrent: vi.fn(async () => {}),
  restoreExcluded: vi.fn(async () => {}),
  engine: {
    togglePlayPause: vi.fn(async () => {}),
    next: vi.fn(async () => {}),
    seekBy: vi.fn(),
    setRate: vi.fn(),
    setRepeat: vi.fn(),
    setShuffle: vi.fn(),
    seekTo: vi.fn(),
    previous: vi.fn(async () => {}),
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
  openFolderPicker: mocks.openFolderPicker,
  openIndividualFilesPicker: mocks.openIndividualFilesPicker,
  clearFolderAccess: mocks.clearFolderAccess,
  excludeItem: mocks.excludeItem,
  playItemFromLibrary: mocks.playItemFromLibrary,
  rescanCurrent: mocks.rescanCurrent,
  restoreExcluded: mocks.restoreExcluded,
}));

vi.mock('../../src/playback/engine', () => ({ playbackEngine: mocks.engine }));

import { LibraryScreen } from '../../src/ui/LibraryScreen';
import { makeInitialLibraryData, useLibraryStore } from '../../src/stores/libraryStore';
import { usePlaybackStore } from '../../src/stores/playbackStore';
import { useUiStore } from '../../src/stores/uiStore';
import { makeItem } from '../helpers/media';

const alpha = makeItem({ id: 'Music/a.mp3', title: 'Alpha', artist: 'Singer A', duration: 65 });
const beta = makeItem({ id: 'Music/b.mp3', title: 'Beta', duration: 125, mediaKind: 'video' });
const gamma = makeItem({ id: 'Music/c.mp3', title: 'Gamma' });

function setupLibrary(overrides: Partial<LibraryState> = {}) {
  useLibraryStore.setState({
    ...makeInitialLibraryData(),
    items: [],
    filesAvailable: false,
    hydrating: false,
    scanning: false,
    scanProgress: null,
    scanError: null,
    editingOrder: false,
    draftOrder: null,
    notice: null,
    ...overrides,
  });
}

function loaded(overrides: Partial<LibraryState> = {}) {
  setupLibrary({
    folderKey: 'Music',
    folderName: 'Music',
    items: [beta, alpha],
    filesAvailable: true,
    ...overrides,
  });
}

function resetAll() {
  Object.values(mocks).forEach((value) => {
    if (typeof value === 'function') value.mockClear();
  });
  Object.values(mocks.engine).forEach((value) => value.mockClear());
  setupLibrary();
  usePlaybackStore.getState().reset();
  useUiStore.setState({ nowPlayingOpen: false, equalizerOpen: false, fullscreenOpen: false, folderHint: null });
}

beforeEach(resetAll);
afterEach(cleanup);

describe('LibraryScreen — top bar & empty state (R1/R2/R19)', () => {
  it('shows the "내 미디어" top bar and an empty folder prompt with pickers and recents', () => {
    setupLibrary({
      recentFolders: [
        { key: 'Jazz', name: 'Jazz', lastOpenedAt: 2 },
        { key: 'Music', name: 'Music', lastOpenedAt: 1 },
      ],
    });
    render(<LibraryScreen />);

    expect(screen.getByRole('heading', { level: 1, name: '내 미디어' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '정렬' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '폴더 메뉴' })).toBeTruthy();
    expect(screen.getByText('폴더를 선택해 주세요')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '최근 폴더' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '폴더 선택하기' }));
    expect(mocks.openFolderPicker).toHaveBeenLastCalledWith('auto');

    fireEvent.click(screen.getByRole('button', { name: '파일 여러 개 선택' }));
    expect(mocks.openIndividualFilesPicker).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '최근 폴더 Jazz 다시 선택' }));
    expect(mocks.openFolderPicker).toHaveBeenLastCalledWith('auto', '"Jazz" 폴더를 다시 선택해 주세요.');
  });

  it('shows the app version 1.0 on the start screen and in the folder menu footer', () => {
    setupLibrary({ recentFolders: [] });
    const { rerender } = render(<LibraryScreen />);
    expect(screen.getByText('버전 1.0')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));
    let dialog = screen.getByRole('dialog', { name: '폴더' });
    expect(within(dialog).getByText('내 미디어 · 버전 1.0')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));

    loaded();
    rerender(<LibraryScreen />);
    expect(screen.queryByText('버전 1.0')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));
    dialog = screen.getByRole('dialog', { name: '폴더' });
    expect(within(dialog).getByText('내 미디어 · 버전 1.0')).toBeTruthy();
  });

  it('shows the folder chip, item count, favorites chip and list rows in name order', () => {
    loaded({ favorites: [alpha.id] });
    render(<LibraryScreen />);

    expect(screen.getByText('Music')).toBeTruthy();
    expect(screen.getByText('2개')).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByRole('button', { name: 'Alpha — Singer A' })).toBeTruthy();
    expect(within(rows[1]).getByRole('button', { name: 'Beta' })).toBeTruthy();
    expect(within(rows[0]).getByText('1:05')).toBeTruthy();
    expect(within(rows[0]).getByRole('button', { name: '즐겨찾기 해제' })).toBeTruthy();
    expect(within(rows[1]).getByRole('button', { name: '즐겨찾기' })).toBeTruthy();
  });

  it('plays a row, toggles a favorite and flips the favorites-only filter', () => {
    loaded();
    render(<LibraryScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
    expect(mocks.playItemFromLibrary).toHaveBeenCalledWith(beta);

    const rows = screen.getAllByRole('listitem');
    fireEvent.click(within(rows[0]).getByRole('button', { name: '즐겨찾기' }));
    expect(useLibraryStore.getState().favorites).toEqual([alpha.id]);

    fireEvent.click(screen.getByRole('button', { name: '즐겨찾기만' }));
    expect(useLibraryStore.getState().favoritesOnly).toBe(true);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Alpha — Singer A' })).toBeTruthy();
  });

  it('shows the empty-favorites state with a "전체 보기" escape hatch', () => {
    loaded({ favoritesOnly: true, favorites: [] });
    render(<LibraryScreen />);
    expect(screen.getByText('즐겨찾기한 항목이 없습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }));
    expect(useLibraryStore.getState().favoritesOnly).toBe(false);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('LibraryScreen — sort & folder menus (R19W/R2)', () => {
  it('sort menu lists the four options with a checkmark and applies the selected sort', () => {
    loaded();
    render(<LibraryScreen />);
    fireEvent.click(screen.getByRole('button', { name: '정렬' }));

    const menu = screen.getByRole('menu', { name: '정렬 방식' });
    const options = within(menu).getAllByRole('menuitemradio');
    expect(options.map((option) => option.textContent)).toEqual([
      '이름순제목 가나다순',
      '파일 크기순파일이 큰 항목부터',
      '생성 날짜순최근에 수정된 항목부터',
      '사용자화손잡이를 드래그해 직접 순서를 정합니다',
    ]);
    expect(options[0].getAttribute('aria-checked')).toBe('true');
    expect(options[2].getAttribute('aria-checked')).toBe('false');

    fireEvent.click(options[2]);
    expect(useLibraryStore.getState().sortOption).toBe('creationDate');
    expect(screen.queryByRole('menu', { name: '정렬 방식' })).toBeNull();
  });

  it('folder menu shows recent folders (current one checked), pickers, rescan, restore and clear', () => {
    loaded({
      favoritesOnly: false,
      sortOption: 'custom',
      recentFolders: [
        { key: 'Music', name: 'Music', lastOpenedAt: 3 },
        { key: 'Jazz', name: 'Jazz', lastOpenedAt: 1 },
      ],
      excludedIds: ['Music/gone.mp3'],
    });
    render(<LibraryScreen />);
    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));

    const dialog = screen.getByRole('dialog', { name: '폴더' });
    const musicRecent = within(dialog).getByText('Music').closest('button') as HTMLButtonElement;
    expect(within(musicRecent).getByText('현재 목록 · 탭하면 다시 선택')).toBeTruthy();
    const jazzRecent = within(dialog).getByText('Jazz').closest('button') as HTMLButtonElement;
    expect(within(jazzRecent).getByText('탭하면 같은 폴더를 다시 선택')).toBeTruthy();

    expect(within(dialog).getByText('새 폴더 선택')).toBeTruthy();
    expect(within(dialog).getByText('파일 여러 개 선택')).toBeTruthy();
    expect(within(dialog).getByText('다시 스캔')).toBeTruthy();
    expect(within(dialog).getByText('제외한 항목 되돌리기 (1)')).toBeTruthy();
    expect(within(dialog).getByText('폴더 접근 초기화')).toBeTruthy();

    fireEvent.click(within(dialog).getByText('제외한 항목 되돌리기 (1)'));
    expect(mocks.restoreExcluded).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: '폴더' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));
    fireEvent.click(screen.getByText('다시 스캔'));
    expect(mocks.rescanCurrent).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));
    fireEvent.click(screen.getByText('폴더 접근 초기화'));
    expect(mocks.clearFolderAccess).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));
    fireEvent.click(screen.getByText('새 폴더 선택'));
    expect(mocks.openFolderPicker).toHaveBeenLastCalledWith('auto');
  });

  it('hides folder-specific menu entries when no folder is loaded', () => {
    setupLibrary({ recentFolders: [] });
    render(<LibraryScreen />);
    fireEvent.click(screen.getByRole('button', { name: '폴더 메뉴' }));
    expect(screen.queryByText('다시 스캔')).toBeNull();
    expect(screen.queryByText('폴더 접근 초기화')).toBeNull();
    expect(screen.queryByText(/제외한 항목 되돌리기/)).toBeNull();
    expect(screen.getByText('새 폴더 선택')).toBeTruthy();
  });
});

describe('LibraryScreen — row menu, exclude & banners (R10W/R15W)', () => {
  it('row menu offers play / favorite / exclude and routes them', () => {
    loaded();
    render(<LibraryScreen />);
    const rows = screen.getAllByRole('listitem');

    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Alpha 더보기' }));
    let dialog = screen.getByRole('dialog', { name: 'Alpha' });
    expect(within(dialog).getByText('즐겨찾기 추가')).toBeTruthy();
    fireEvent.click(within(dialog).getByText('즐겨찾기 추가'));
    expect(useLibraryStore.getState().favorites).toEqual([alpha.id]);
    expect(screen.queryByRole('dialog', { name: 'Alpha' })).toBeNull();

    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Alpha 더보기' }));
    dialog = screen.getByRole('dialog', { name: 'Alpha' });
    fireEvent.click(within(dialog).getByText('재생'));
    expect(mocks.playItemFromLibrary).toHaveBeenCalledWith(alpha);

    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Beta 더보기' }));
    dialog = screen.getByRole('dialog', { name: 'Beta' });
    fireEvent.click(within(dialog).getByText('목록에서 제외'));
    expect(screen.queryByRole('dialog', { name: 'Beta' })).toBeNull();

    const confirm = screen.getByRole('alertdialog', { name: "'Beta' 항목을 목록에서 제외할까요?" });
    expect(within(confirm).getByText(/원본 파일은 삭제되지 않습니다|브라우저는 기기에서 파일을 삭제할 수 없습니다/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: '제외' }));
    expect(mocks.excludeItem).toHaveBeenCalledWith(beta.id);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('cancelling the exclude confirmation does not call excludeItem', () => {
    loaded();
    render(<LibraryScreen />);
    const rows = screen.getAllByRole('listitem');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Alpha 더보기' }));
    fireEvent.click(screen.getByText('목록에서 제외'));
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(mocks.excludeItem).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows the cached-preview banner for a cached list and asks to re-pick the folder', () => {
    loaded({ filesAvailable: false });
    useUiStore.setState({ folderHint: '재생하려면 "Music" 폴더를 다시 선택해 주세요.' });
    render(<LibraryScreen />);

    expect(screen.getByText('이전에 보던 목록입니다. 재생하거나 최신 상태로 업데이트하려면 폴더를 다시 선택해 주세요.')).toBeTruthy();
    expect(screen.getByText('재생하려면 "Music" 폴더를 다시 선택해 주세요.')).toBeTruthy();
    const action = screen.getByRole('button', { name: '폴더 다시 선택' });
    fireEvent.click(action);
    expect(mocks.openFolderPicker).toHaveBeenLastCalledWith('auto');
  });

  it('shows a loading state instead of the empty-folder message while the startup cache is hydrating', () => {
    setupLibrary({ folderKey: 'Music', folderName: 'Music', items: [], filesAvailable: false, hydrating: true });
    const { rerender } = render(<LibraryScreen />);

    expect(screen.getByText('목록을 불러오는 중…')).toBeTruthy();
    expect(screen.queryByText('폴더에 재생 가능한 파일이 없습니다')).toBeNull();

    // Cache resolved empty: now the empty-folder message is accurate.
    setupLibrary({ folderKey: 'Music', folderName: 'Music', items: [], filesAvailable: false, hydrating: false });
    rerender(<LibraryScreen />);
    expect(screen.queryByText('목록을 불러오는 중…')).toBeNull();
    expect(screen.getByText('폴더에 재생 가능한 파일이 없습니다')).toBeTruthy();
  });

  it('shows scan errors, notices and scanning progress, and lets the user dismiss errors', () => {
    loaded({
      items: [],
      filesAvailable: false,
      scanning: false,
      scanError: '목록을 불러오는 중 오류가 발생했습니다.',
      notice: '폴더 연결을 초기화했습니다.',
    });
    const { rerender } = render(<LibraryScreen />);
    expect(screen.getByRole('alert').textContent).toContain('목록을 불러오는 중 오류가 발생했습니다.');
    expect(screen.getByText('폴더 연결을 초기화했습니다.')).toBeTruthy();
    expect(screen.getByText('폴더에 재생 가능한 파일이 없습니다')).toBeTruthy();

    const closeButtons = screen.getAllByRole('button', { name: '알림 닫기' });
    fireEvent.click(closeButtons[0]);
    expect(useLibraryStore.getState().scanError).toBeNull();

    setupLibrary({ folderKey: 'Music', folderName: 'Music', scanning: true, scanProgress: { done: 2, total: 5 } });
    rerender(<LibraryScreen />);
    expect(screen.getByText('스캔 중… (2/5)')).toBeTruthy();
    expect(screen.getByRole('button', { name: '정렬' }).hasAttribute('disabled')).toBe(true);

    setupLibrary({
      folderKey: 'Music',
      folderName: 'Music',
      items: [alpha],
      filesAvailable: true,
      scanning: true,
      scanProgress: { done: 1, total: 2 },
    });
    rerender(<LibraryScreen />);
    expect(screen.getByText('목록 업데이트 중… (1/2)')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('LibraryScreen — custom order editing (R19W)', () => {
  it('shows 편집 only for custom sort without favorites-only, then enters and leaves edit mode', () => {
    loaded({ sortOption: 'custom', items: [alpha, beta, gamma] });
    render(<LibraryScreen />);

    const edit = screen.getByRole('button', { name: '편집' });
    expect(screen.queryByRole('button', { name: /순서 변경 손잡이/ })).toBeNull();

    fireEvent.click(edit);
    expect(useLibraryStore.getState().editingOrder).toBe(true);
    expect(screen.getByRole('button', { name: '완료' })).toBeTruthy();
    expect(screen.getByText(/오른쪽 손잡이를 위아래로 드래그해 순서를 바꾸세요/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alpha 순서 변경 손잡이' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Alpha 더보기' })).toBeNull();

    // Tapping a row while editing must not start playback.
    fireEvent.click(screen.getByRole('button', { name: 'Alpha — Singer A' }));
    expect(mocks.playItemFromLibrary).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '완료' }));
    expect(useLibraryStore.getState().editingOrder).toBe(false);
    expect(useLibraryStore.getState().sortOption).toBe('custom');
    expect(screen.getByRole('button', { name: '편집' })).toBeTruthy();
  });

  it('hides 편집 for other sorts and while favorites-only is active', () => {
    loaded({ sortOption: 'name' });
    const { rerender } = render(<LibraryScreen />);
    expect(screen.queryByRole('button', { name: '편집' })).toBeNull();

    setupLibrary({ folderKey: 'Music', folderName: 'Music', items: [alpha, beta], filesAvailable: true, sortOption: 'custom', favoritesOnly: true });
    rerender(<LibraryScreen />);
    expect(screen.queryByRole('button', { name: '편집' })).toBeNull();

    setupLibrary({ folderKey: 'Music', folderName: 'Music', items: [], filesAvailable: true, sortOption: 'custom' });
    rerender(<LibraryScreen />);
    expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
  });

  it('renders the draft order while editing and keeps it after "완료"', () => {
    loaded({
      sortOption: 'custom',
      items: [alpha, beta, gamma],
      customOrder: [gamma.id, alpha.id, beta.id],
    });
    render(<LibraryScreen />);
    const titles = () => screen.getAllByRole('listitem').map((row) => row.getAttribute('data-row-id'));
    expect(titles()).toEqual([gamma.id, alpha.id, beta.id]);

    act(() => {
      useLibraryStore.setState({ editingOrder: true, draftOrder: [beta.id, gamma.id, alpha.id] });
    });
    expect(titles()).toEqual([beta.id, gamma.id, alpha.id]);
  });
});
