import { describe, expect, it } from 'vitest';
import {
  extensionOf,
  fingerprintOf,
  FILES_FOLDER_KEY,
  FILES_FOLDER_NAME,
  folderKeyFor,
  folderNameFor,
  isSupportedMedia,
  mediaKindFor,
  normalizeRelativePath,
  relativePathOf,
  titleFromFileName,
  AUDIO_EXTENSIONS,
  VIDEO_EXTENSIONS,
} from '../src/library/media';
import {
  applyCustomOrder,
  compareByName,
  isSortOption,
  mergeCustomOrder,
  moveInOrder,
  SORT_LABELS,
  SORT_OPTIONS,
  sortByName,
  sortItems,
  type SortOption,
} from '../src/library/sort';
import { computeDisplayedItems, reconcileCustomOrder } from '../src/library/view';
import {
  baseItemFromDescriptor,
  describeFile,
  describeFiles,
  planScan,
} from '../src/library/scanPlan';
import { makeItem, makeMediaFile, makeWavBytes } from './helpers/media';

describe('media classification', () => {
  it('supports the documented audio and video extensions', () => {
    expect([...AUDIO_EXTENSIONS]).toEqual(['mp3', 'm4a', 'wav', 'flac', 'aac']);
    expect([...VIDEO_EXTENSIONS]).toEqual(['mp4', 'm4v', 'mov']);
    for (const ext of [...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS]) {
      expect(isSupportedMedia(`song.${ext}`)).toBe(true);
    }
    expect(isSupportedMedia('song.MP3')).toBe(true);
    expect(isSupportedMedia('cover.jpg')).toBe(false);
    expect(isSupportedMedia('notes.txt')).toBe(false);
    expect(isSupportedMedia('noext')).toBe(false);
  });

  it('classifies mp4/m4v/mov as video even when they are audio-only', () => {
    expect(mediaKindFor('clip.mp4')).toBe('video');
    expect(mediaKindFor('clip.m4v')).toBe('video');
    expect(mediaKindFor('clip.MOV')).toBe('video');
    expect(mediaKindFor('track.m4a')).toBe('audio');
    expect(mediaKindFor('track.flac')).toBe('audio');
  });

  it('extracts extensions and titles from file names', () => {
    expect(extensionOf('a.b.MP3')).toBe('mp3');
    expect(extensionOf('no-dot')).toBe('');
    expect(extensionOf('trailing.')).toBe('');
    expect(titleFromFileName('01 - Hello World.mp3')).toBe('01 - Hello World');
    expect(titleFromFileName('noext')).toBe('noext');
  });
});

describe('relative paths, folder keys and fingerprints', () => {
  it('normalizes slashes, leading ./ or /, duplicate slashes and Unicode (NFC)', () => {
    expect(normalizeRelativePath('Music\\Album\\song.mp3')).toBe('Music/Album/song.mp3');
    expect(normalizeRelativePath('./Music//Album/song.mp3')).toBe('Music/Album/song.mp3');
    expect(normalizeRelativePath('/Music/song.mp3')).toBe('Music/song.mp3');
    expect(normalizeRelativePath('Cafe\u0301/song.mp3')).toBe('Caf\u00e9/song.mp3');
  });

  it('uses webkitRelativePath for folder picks and the plain name for individual files', () => {
    const folderFile = Object.assign(new File([new Uint8Array(0)], 'song.mp3'), {
      webkitRelativePath: 'MyMusic/Sub/song.mp3',
    });
    expect(relativePathOf(folderFile)).toBe('MyMusic/Sub/song.mp3');
    expect(relativePathOf({ name: 'song.mp3' })).toBe('song.mp3');
    expect(relativePathOf({ name: 'song.mp3', webkitRelativePath: '' })).toBe('song.mp3');
  });

  it('derives the folder key from the top-level picked folder, or __files__ for loose files', () => {
    expect(folderKeyFor('MyMusic/Album/a.mp3')).toBe('MyMusic');
    expect(folderKeyFor('MyMusic/a.mp3')).toBe('MyMusic');
    expect(folderKeyFor('a.mp3')).toBe(FILES_FOLDER_KEY);
    expect(folderKeyFor(FILES_FOLDER_KEY)).toBe(FILES_FOLDER_KEY);
    expect(folderNameFor('MyMusic')).toBe('MyMusic');
    expect(folderNameFor(FILES_FOLDER_KEY)).toBe(FILES_FOLDER_NAME);
    expect(FILES_FOLDER_NAME).toBe('선택한 파일');
  });

  it('builds the cache fingerprint from size and modification time', () => {
    expect(fingerprintOf({ size: 1234, lastModified: 1700000000000 })).toBe('1234:1700000000000');
  });
});

describe('sorting (R19)', () => {
  const alpha = makeItem({
    id: 'Music/2 - alpha.mp3',
    title: 'alpha',
    fileSizeBytes: 100,
    modifiedAt: 300,
  });
  const beta = makeItem({
    id: 'Music/10 - Beta.mp3',
    title: 'Beta',
    fileSizeBytes: 300,
    modifiedAt: 100,
  });
  const gamma = makeItem({
    id: 'Music/1 - gamma.mp3',
    title: 'gamma',
    fileSizeBytes: 200,
    modifiedAt: 200,
  });
  const items = [gamma, alpha, beta];

  it('validates sort options and exposes Korean labels', () => {
    expect(SORT_OPTIONS).toEqual(['name', 'fileSize', 'creationDate', 'custom']);
    expect(SORT_LABELS).toEqual({
      name: '이름순',
      fileSize: '파일 크기순',
      creationDate: '생성 날짜순',
      custom: '사용자화',
    });
    expect(isSortOption('custom')).toBe(true);
    expect(isSortOption('size')).toBe(false);
    expect(isSortOption(null)).toBe(false);
  });

  it('sorts by name with Korean collation and numeric ordering', () => {
    expect(sortByName(items).map((item) => item.title)).toEqual(['alpha', 'Beta', 'gamma']);
    expect(compareByName(alpha, alpha)).toBe(0);
    const numeric = [makeItem({ id: 'track-10', title: 'track-10' }), makeItem({ id: 'track-2', title: 'track-2' })];
    expect(sortByName(numeric).map((item) => item.title)).toEqual(['track-2', 'track-10']);
  });

  it('sorts by file size descending with name tie-break', () => {
    expect(sortItems(items, 'fileSize', []).map((item) => item.title)).toEqual(['Beta', 'gamma', 'alpha']);
    const tieA = makeItem({ id: 'a', title: 'A', fileSizeBytes: 100 });
    const tieB = makeItem({ id: 'b', title: 'B', fileSizeBytes: 100 });
    expect(sortItems([tieB, tieA], 'fileSize', []).map((item) => item.title)).toEqual(['A', 'B']);
  });

  it('sorts by creation/modification date descending with name tie-break', () => {
    expect(sortItems(items, 'creationDate', []).map((item) => item.title)).toEqual(['alpha', 'gamma', 'Beta']);
  });

  it('does not mutate the input array', () => {
    const copy = [...items];
    sortItems(items, 'fileSize', []);
    expect(items).toEqual(copy);
  });

  it('applies custom order, ignores unknown/duplicate ids, appends new items by name', () => {
    const order = [gamma.id, 'Music/missing.mp3', gamma.id, beta.id];
    expect(applyCustomOrder(items, order).map((item) => item.title)).toEqual(['gamma', 'Beta', 'alpha']);
    expect(sortItems(items, 'custom', order).map((item) => item.title)).toEqual(['gamma', 'Beta', 'alpha']);
  });

  it('mergeCustomOrder keeps known ids, drops removed ones and appends new items by name', () => {
    const merged = mergeCustomOrder([gamma.id, 'gone.mp3', beta.id], items);
    expect(merged).toEqual([gamma.id, beta.id, alpha.id]);
    expect(mergeCustomOrder([], items)).toEqual([alpha.id, beta.id, gamma.id]);
  });

  it('mergeCustomOrder drops duplicate ids so the persisted order stays idempotent', () => {
    expect(mergeCustomOrder([beta.id, beta.id, gamma.id, beta.id], items)).toEqual([beta.id, gamma.id, alpha.id]);
  });

  it('moveInOrder moves an item to a clamped index without mutating the original', () => {
    const order = ['a', 'b', 'c', 'd'];
    expect(moveInOrder(order, 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveInOrder(order, 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveInOrder(order, 'b', 99)).toEqual(['a', 'c', 'd', 'b']);
    expect(moveInOrder(order, 'b', -5)).toEqual(['b', 'a', 'c', 'd']);
    expect(moveInOrder(order, 'missing', 1)).toEqual(order);
    expect(order).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('displayed list helper', () => {
  it('sorts and filters to favorites', () => {
    const a = makeItem({ id: 'a', title: 'A' });
    const b = makeItem({ id: 'b', title: 'B' });
    const c = makeItem({ id: 'c', title: 'C' });
    const base = { sortOption: 'name' as SortOption, customOrder: ['c', 'a', 'b'], favoritesOnly: false, favorites: ['c', 'a'] };
    expect(computeDisplayedItems([b, c, a], base).map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(computeDisplayedItems([b, c, a], { ...base, favoritesOnly: true }).map((item) => item.id)).toEqual([
      'a',
      'c',
    ]);
    expect(computeDisplayedItems([b, c, a], { ...base, sortOption: 'custom' }).map((item) => item.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  it('reconcileCustomOrder delegates to mergeCustomOrder', () => {
    const items = [makeItem({ id: 'b', title: 'B' }), makeItem({ id: 'a', title: 'A' })];
    expect(reconcileCustomOrder(['b'], items)).toEqual(['b', 'a']);
  });
});

describe('scan planning and file descriptors (R1/R28)', () => {
  const bytes = makeWavBytes({ durationSeconds: 0.05 });
  const fileA = makeMediaFile('a.wav', bytes, 'Music/a.wav', { lastModified: 111 });
  const fileB = makeMediaFile('b.MP3', new Uint8Array([1, 2, 3]), 'Music/Sub/b.MP3', { lastModified: 222 });
  const fileC = makeMediaFile('clip.mov', new Uint8Array([1, 2]), 'Music/clip.mov', { lastModified: 333 });
  const cover = makeMediaFile('cover.jpg', new Uint8Array([1]), 'Music/cover.jpg', { lastModified: 444 });
  const loose = makeMediaFile('loose.flac', new Uint8Array([4, 5]), undefined, { lastModified: 555 });

  it('describes a supported file with normalized id and folder key', () => {
    const descriptor = describeFile(fileB);
    expect(descriptor).toEqual({
      id: 'Music/Sub/b.MP3',
      relativePath: 'Music/Sub/b.MP3',
      folderKey: 'Music',
      fileName: 'b.MP3',
      mediaKind: 'audio',
      fileSizeBytes: 3,
      modifiedAt: 222,
      fingerprint: '3:222',
    });
    expect(describeFile(cover)).toBeNull();
    expect(describeFile(fileC)?.mediaKind).toBe('video');
    expect(describeFile(loose)?.folderKey).toBe(FILES_FOLDER_KEY);
  });

  it('describeFiles drops unsupported files, excluded ids and duplicate ids', () => {
    const duplicateA = makeMediaFile('a.wav', new Uint8Array([9]), 'Music/a.wav', { lastModified: 999 });
    const all = [fileA, cover, fileB, duplicateA, fileC, loose];
    expect(describeFiles(all, new Set()).map((d) => d.id)).toEqual([
      'Music/a.wav',
      'Music/Sub/b.MP3',
      'Music/clip.mov',
      'loose.flac',
    ]);
    expect(describeFiles(all, new Set(['Music/a.wav', 'loose.flac'])).map((d) => d.id)).toEqual([
      'Music/Sub/b.MP3',
      'Music/clip.mov',
    ]);
  });

  it('baseItemFromDescriptor starts with the file name as title and no metadata', () => {
    const base = baseItemFromDescriptor(describeFile(fileA)!);
    expect(base).toMatchObject({
      id: 'Music/a.wav',
      fileName: 'a.wav',
      title: 'a',
      mediaKind: 'audio',
      folderKey: 'Music',
      fileSizeBytes: bytes.byteLength,
      modifiedAt: 111,
      fingerprint: `${bytes.byteLength}:111`,
    });
    expect(base.artist).toBeUndefined();
    expect(base.duration).toBeUndefined();
  });

  it('planScan reuses only when the cache is enabled and fingerprint/kind/size still match', () => {
    const descriptors = describeFiles([fileA, fileB, fileC], new Set());
    const previous = descriptors.map((d) => ({ ...baseItemFromDescriptor(d), title: `Cached ${d.fileName}` }));
    // Make the second file changed on disk and the third a different media kind.
    previous[1] = { ...previous[1], fingerprint: '999:999', fileSizeBytes: 999 };
    previous[2] = { ...previous[2], mediaKind: 'audio' };

    const cached = planScan(descriptors, previous, true);
    expect(cached.total).toBe(3);
    expect(cached.reuse.map((item) => item.id)).toEqual(['Music/a.wav']);
    expect(cached.reuse[0].title).toBe('Cached a.wav');
    expect(cached.pending.map((d) => d.id)).toEqual(['Music/Sub/b.MP3', 'Music/clip.mov']);
    expect(cached.reuse[0]).toBe(previous[0]); // same object is reused

    const fresh = planScan(descriptors, previous, false);
    expect(fresh.reuse).toEqual([]);
    expect(fresh.pending.map((d) => d.id)).toEqual(descriptors.map((d) => d.id));
  });

  it('planScan returns everything pending when there is no previous item for an id', () => {
    const descriptors = describeFiles([fileA, fileB], new Set());
    const previous = [baseItemFromDescriptor(descriptors[0])];
    const plan = planScan(descriptors, previous, true);
    expect(plan.reuse.map((item) => item.id)).toEqual(['Music/a.wav']);
    expect(plan.pending.map((d) => d.id)).toEqual(['Music/Sub/b.MP3']);
  });
});
