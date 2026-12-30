import { afterEach, describe, expect, it, vi } from 'vitest';
import { artworkToUrl, cachedToItem, toCachedMedia } from '../src/library/artwork';
import type { CachedMedia } from '../src/types';

const cached: CachedMedia = {
  id: 'Music/a.mp3',
  relativePath: 'Music/a.mp3',
  folderKey: 'Music',
  fileName: 'a.mp3',
  mediaKind: 'audio',
  title: 'Song A',
  fileSizeBytes: 10,
  modifiedAt: 20,
  fingerprint: '10:20',
  artwork: { mime: 'image/png', data: new Uint8Array([137, 80, 78, 71]).buffer },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('artwork URL conversion (R16)', () => {
  it('creates an object URL for embedded artwork', () => {
    const url = artworkToUrl(cached.artwork);
    expect(url).toMatch(/^blob:/);
    if (url) URL.revokeObjectURL(url);
  });

  it('returns undefined without artwork', () => {
    expect(artworkToUrl(undefined)).toBeUndefined();
  });

  it('returns undefined when object URLs are unavailable or throw', () => {
    const original = URL.createObjectURL;
    try {
      Object.defineProperty(URL, 'createObjectURL', { value: undefined, configurable: true, writable: true });
      expect(artworkToUrl(cached.artwork)).toBeUndefined();
    } finally {
      Object.defineProperty(URL, 'createObjectURL', { value: original, configurable: true, writable: true });
    }
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('no blob urls');
    });
    expect(artworkToUrl(cached.artwork)).toBeUndefined();
  });

  it('cachedToItem adds artworkUrl while keeping cached fields', () => {
    const item = cachedToItem(cached);
    expect(item.artworkUrl).toMatch(/^blob:/);
    expect(item.title).toBe('Song A');
    expect(item.artwork).toBe(cached.artwork);
    if (item.artworkUrl) URL.revokeObjectURL(item.artworkUrl);
  });

  it('toCachedMedia strips artworkUrl but keeps artwork bytes', () => {
    const item = cachedToItem(cached);
    const output = toCachedMedia(item);
    expect('artworkUrl' in output).toBe(false);
    expect(output).toEqual(cached);
    if (item.artworkUrl) URL.revokeObjectURL(item.artworkUrl);
  });
});
