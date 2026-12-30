import { beforeEach, describe, expect, it } from 'vitest';
import {
  addRecentFolder,
  makeInitialLibraryData,
  MAX_RECENT_FOLDERS,
  sanitizeLibraryPersisted,
  useLibraryStore,
  type RecentFolder,
} from '../src/stores/libraryStore';
import { usePlaybackStore, initialPlaybackSnapshot } from '../src/stores/playbackStore';
import { usePositionsStore } from '../src/stores/positionsStore';
import { useUiStore } from '../src/stores/uiStore';
import { makeItem } from './helpers/media';

const items = [
  makeItem({ id: 'Music/b.mp3', title: 'Beta', fileSizeBytes: 200, modifiedAt: 100 }),
  makeItem({ id: 'Music/a.mp3', title: 'Alpha', fileSizeBytes: 100, modifiedAt: 300 }),
  makeItem({ id: 'Music/c.mp3', title: 'Gamma', fileSizeBytes: 300, modifiedAt: 200 }),
];

function resetLibrary() {
  localStorage.clear();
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
}

beforeEach(() => {
  resetLibrary();
  usePositionsStore.setState({ positions: {}, lastPlayedId: null });
  usePlaybackStore.getState().reset();
  useUiStore.setState({
    nowPlayingOpen: false,
    equalizerOpen: false,
    fullscreenOpen: false,
    folderHint: null,
  });
});

describe('library store — recent folders (R2)', () => {
  it('records folders newest first, dedupes by moving to the front and caps at 5', () => {
    let recent: RecentFolder[] = [];
    for (let i = 1; i <= 6; i += 1) recent = addRecentFolder(recent, `folder-${i}`, `Folder ${i}`, i);
    expect(recent).toHaveLength(MAX_RECENT_FOLDERS);
    expect(recent.map((entry) => entry.key)).toEqual(['folder-6', 'folder-5', 'folder-4', 'folder-3', 'folder-2']);
    recent = addRecentFolder(recent, 'folder-4', 'Folder 4 renamed', 7);
    expect(recent.map((entry) => entry.key)).toEqual(['folder-4', 'folder-6', 'folder-5', 'folder-3', 'folder-2']);
    expect(recent[0]).toEqual({ key: 'folder-4', name: 'Folder 4 renamed', lastOpenedAt: 7 });
  });

  it('recordRecentFolder stores the recent folders in the persisted state', () => {
    useLibraryStore.getState().recordRecentFolder('Jazz', 'Jazz');
    useLibraryStore.getState().recordRecentFolder('Rock', 'Rock');
    expect(useLibraryStore.getState().recentFolders.map((entry) => entry.key)).toEqual(['Rock', 'Jazz']);
    const raw = JSON.parse(localStorage.getItem('webplayer.library.v1')!) as {
      state: { recentFolders: RecentFolder[] };
    };
    expect(raw.state.recentFolders[0].key).toBe('Rock');
  });
});

describe('library store — favorites, filter, sort and custom order (R9/R19)', () => {
  it('toggles favorites on and off, persisting them', () => {
    useLibraryStore.getState().toggleFavorite('Music/a.mp3');
    useLibraryStore.getState().toggleFavorite('Music/b.mp3');
    expect(useLibraryStore.getState().favorites).toEqual(['Music/a.mp3', 'Music/b.mp3']);
    useLibraryStore.getState().toggleFavorite('Music/a.mp3');
    expect(useLibraryStore.getState().favorites).toEqual(['Music/b.mp3']);
    const raw = JSON.parse(localStorage.getItem('webplayer.library.v1')!) as { state: { favorites: string[] } };
    expect(raw.state.favorites).toEqual(['Music/b.mp3']);
  });

  it('starts custom-order editing with a draft containing all items and blocks it while filtered to favorites', () => {
    useLibraryStore.setState({ items, sortOption: 'custom', favoritesOnly: false });
    useLibraryStore.getState().startOrderEdit();
    let state = useLibraryStore.getState();
    expect(state.editingOrder).toBe(true);
    expect(state.draftOrder).toEqual(['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3']); // appended in name order

    useLibraryStore.getState().setFavoritesOnly(true);
    state = useLibraryStore.getState();
    expect(state.favoritesOnly).toBe(true);
    expect(state.editingOrder).toBe(false);
    expect(state.draftOrder).toBeNull();

    useLibraryStore.getState().startOrderEdit();
    state = useLibraryStore.getState();
    expect(state.editingOrder).toBe(false);
    expect(state.draftOrder).toBeNull();

    useLibraryStore.getState().setFavoritesOnly(false);
    useLibraryStore.getState().startOrderEdit();
    expect(useLibraryStore.getState().editingOrder).toBe(true);
  });

  it('does not start editing when there are no items', () => {
    useLibraryStore.setState({ sortOption: 'custom', items: [] });
    useLibraryStore.getState().startOrderEdit();
    expect(useLibraryStore.getState().editingOrder).toBe(false);
    expect(useLibraryStore.getState().draftOrder).toBeNull();
  });

  it('moves draft items, commits the new custom order and clears the draft', () => {
    useLibraryStore.setState({ items, sortOption: 'custom' });
    useLibraryStore.getState().startOrderEdit();
    useLibraryStore.getState().moveDraftItem('Music/a.mp3', 2);
    expect(useLibraryStore.getState().draftOrder).toEqual(['Music/b.mp3', 'Music/c.mp3', 'Music/a.mp3']);
    useLibraryStore.getState().moveDraftItem('Music/a.mp3', 0);
    expect(useLibraryStore.getState().draftOrder).toEqual(['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3']);

    useLibraryStore.getState().moveDraftItem('Music/c.mp3', 0);
    useLibraryStore.getState().commitOrderEdit();
    const state = useLibraryStore.getState();
    expect(state.customOrder).toEqual(['Music/c.mp3', 'Music/a.mp3', 'Music/b.mp3']);
    expect(state.editingOrder).toBe(false);
    expect(state.draftOrder).toBeNull();
    expect(state.sortOption).toBe('custom');
  });

  it('cancelOrderEdit discards the draft without touching customOrder', () => {
    useLibraryStore.setState({ items, sortOption: 'custom', customOrder: ['Music/b.mp3', 'Music/a.mp3', 'Music/c.mp3'] });
    useLibraryStore.getState().startOrderEdit();
    expect(useLibraryStore.getState().draftOrder).toEqual(['Music/b.mp3', 'Music/a.mp3', 'Music/c.mp3']);
    useLibraryStore.getState().moveDraftItem('Music/c.mp3', 0);
    useLibraryStore.getState().cancelOrderEdit();
    const state = useLibraryStore.getState();
    expect(state.editingOrder).toBe(false);
    expect(state.draftOrder).toBeNull();
    expect(state.customOrder).toEqual(['Music/b.mp3', 'Music/a.mp3', 'Music/c.mp3']);
  });

  it('drops removed ids when committing and filters custom order to current items', () => {
    useLibraryStore.setState({ items, sortOption: 'custom', editingOrder: true, draftOrder: ['gone.mp3', ...items.map((i) => i.id)] });
    useLibraryStore.getState().commitOrderEdit();
    expect(useLibraryStore.getState().customOrder).toEqual(items.map((i) => i.id));
  });

  it('changing sort option away from custom cancels editing; selecting custom keeps the stored order', () => {
    useLibraryStore.setState({ items, sortOption: 'custom' });
    useLibraryStore.getState().startOrderEdit();
    useLibraryStore.getState().setSortOption('name');
    expect(useLibraryStore.getState().sortOption).toBe('name');
    expect(useLibraryStore.getState().editingOrder).toBe(false);
    expect(useLibraryStore.getState().draftOrder).toBeNull();
    useLibraryStore.getState().setSortOption('custom');
    expect(useLibraryStore.getState().sortOption).toBe('custom');
  });

  it('applyScanResult merges custom order: keeps existing, drops missing and appends new items by name', () => {
    useLibraryStore.getState().setCustomOrder(['Music/c.mp3', 'Music/gone.mp3', 'Music/b.mp3']);
    useLibraryStore.getState().applyScanResult(items, 'Music', 'Music');
    const state = useLibraryStore.getState();
    expect(state.customOrder).toEqual(['Music/c.mp3', 'Music/b.mp3', 'Music/a.mp3']);
    expect(state.filesAvailable).toBe(true);
    expect(state.scanning).toBe(false);
    expect(state.scanError).toBeNull();
  });
});

describe('library store — exclusions and item removal (R10 web)', () => {
  it('addExcluded remembers the id and removes it from favorites and custom order', () => {
    useLibraryStore.setState({ favorites: ['Music/a.mp3', 'Music/b.mp3'], customOrder: ['Music/a.mp3', 'Music/c.mp3'] });
    useLibraryStore.getState().addExcluded('Music/a.mp3');
    let state = useLibraryStore.getState();
    expect(state.excludedIds).toEqual(['Music/a.mp3']);
    expect(state.favorites).toEqual(['Music/b.mp3']);
    expect(state.customOrder).toEqual(['Music/c.mp3']);
    useLibraryStore.getState().addExcluded('Music/a.mp3');
    state = useLibraryStore.getState();
    expect(state.excludedIds).toEqual(['Music/a.mp3']); // no duplicates
  });

  it('removeItem drops the item from the list, favorites, custom order and draft', () => {
    useLibraryStore.setState({
      items,
      favorites: ['Music/a.mp3'],
      customOrder: ['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3'],
      draftOrder: ['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3'],
    });
    useLibraryStore.getState().removeItem('Music/a.mp3');
    const state = useLibraryStore.getState();
    expect(state.items.map((item) => item.id)).toEqual(['Music/b.mp3', 'Music/c.mp3']);
    expect(state.favorites).toEqual([]);
    expect(state.customOrder).toEqual(['Music/b.mp3', 'Music/c.mp3']);
    expect(state.draftOrder).toEqual(['Music/b.mp3', 'Music/c.mp3']);
  });
});

describe('library store — persisted sanitization', () => {
  it('sanitizes malformed persisted values and caps recent folders at 5', () => {
    const sanitized = sanitizeLibraryPersisted({
      folderKey: '',
      folderName: 123,
      favorites: ['a', 'a', '', 5, 'b'],
      excludedIds: 'nope',
      customOrder: ['x', null, 'x'],
      sortOption: 'bogus',
      favoritesOnly: 'yes',
      recentFolders: [
        { key: 'one', name: 'One', lastOpenedAt: 10 },
        { key: 'one', name: 'Dup', lastOpenedAt: 11 },
        { key: '', name: 'Bad' },
        { key: 'two', name: 7, lastOpenedAt: 'x' },
        { key: 'three', name: 'Three', lastOpenedAt: 12 },
        { key: 'four', name: 'Four', lastOpenedAt: 13 },
        { key: 'five', name: 'Five', lastOpenedAt: 14 },
        { key: 'six', name: 'Six', lastOpenedAt: 15 },
      ],
    });
    expect(sanitized.folderKey).toBeNull();
    expect(sanitized.folderName).toBeNull();
    expect(sanitized.favorites).toEqual(['a', 'b']);
    expect(sanitized.excludedIds).toEqual([]);
    expect(sanitized.customOrder).toEqual(['x']);
    expect(sanitized.sortOption).toBe('name');
    expect(sanitized.favoritesOnly).toBe(false);
    expect(sanitized.recentFolders.map((entry) => entry.key)).toEqual(['one', 'two', 'three', 'four', 'five']);
    expect(sanitized.recentFolders[1]).toEqual({ key: 'two', name: 'two', lastOpenedAt: 0 });
    expect(sanitizeLibraryPersisted(null)).toEqual(makeInitialLibraryData());
  });
});

describe('positions store (R14)', () => {
  it('stores positions rounded to 0.1 s and clears below 1 second', () => {
    usePositionsStore.getState().setPosition('a', 12.34);
    expect(usePositionsStore.getState().positions.a).toBe(12.3);
    usePositionsStore.getState().setPosition('a', 0.9);
    expect('a' in usePositionsStore.getState().positions).toBe(false);
    usePositionsStore.getState().setPosition('b', -5);
    usePositionsStore.getState().setPosition('c', Number.NaN);
    expect(usePositionsStore.getState().positions).toEqual({});
  });

  it('clears one position and tracks/removes lastPlayedId', () => {
    usePositionsStore.getState().setPosition('a', 5);
    usePositionsStore.getState().setPosition('b', 6);
    usePositionsStore.getState().setLastPlayed('a');
    usePositionsStore.getState().clearPosition('missing');
    usePositionsStore.getState().clearPosition('b');
    expect(usePositionsStore.getState().positions).toEqual({ a: 5 });
    usePositionsStore.getState().removeItem('a');
    const state = usePositionsStore.getState();
    expect(state.positions).toEqual({});
    expect(state.lastPlayedId).toBeNull();
    usePositionsStore.getState().setLastPlayed('z');
    usePositionsStore.getState().removeItem('other');
    expect(usePositionsStore.getState().lastPlayedId).toBe('z');
  });

  it('persists positions and lastPlayedId under webplayer.positions.v1', () => {
    usePositionsStore.getState().setPosition('a', 9.99);
    usePositionsStore.getState().setLastPlayed('a');
    const raw = JSON.parse(localStorage.getItem('webplayer.positions.v1')!) as {
      state: { positions: Record<string, number>; lastPlayedId: string };
    };
    expect(raw.state).toEqual({ positions: { a: 10 }, lastPlayedId: 'a' });
  });
});

describe('playback and UI stores', () => {
  it('playback patch updates fields and reset restores defaults', () => {
    usePlaybackStore.getState().patch({ isPlaying: true, rate: 1.5, autoplayBlocked: true });
    expect(usePlaybackStore.getState()).toMatchObject({ isPlaying: true, rate: 1.5, autoplayBlocked: true });
    usePlaybackStore.getState().reset();
    expect(usePlaybackStore.getState()).toMatchObject(initialPlaybackSnapshot);
  });

  it('ui store toggles overlays and folder hint independently', () => {
    const ui = useUiStore.getState();
    ui.setNowPlayingOpen(true);
    ui.setEqualizerOpen(true);
    ui.setFullscreenOpen(true);
    ui.setFolderHint('hint');
    expect(useUiStore.getState()).toMatchObject({
      nowPlayingOpen: true,
      equalizerOpen: true,
      fullscreenOpen: true,
      folderHint: 'hint',
    });
    ui.setFullscreenOpen(false);
    ui.setFolderHint(null);
    expect(useUiStore.getState()).toMatchObject({ fullscreenOpen: false, folderHint: null, nowPlayingOpen: true });
  });
});
