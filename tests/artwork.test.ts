import { afterEach, describe, expect, it, vi } from 'vitest';
import { artworkToUrl, cachedToItem, revokeArtworkUrls, toCachedMedia } from '../src/library/artwork';
import type { CachedMedia, MediaItem } from '../src/types';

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

describe('revokeArtworkUrls (folder switch / exclusion cleanup)', () => {
  const withUrl = (id: string, artworkUrl: string | undefined): MediaItem => ({
    ...cached,
    id,
    artworkUrl,
  });

  it('revokes URLs of items missing from the next list and keeps reused ones', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const a1 = withUrl('Music/a.mp3', 'blob:a');
    const b1 = withUrl('Music/b.mp3', 'blob:b');
    // Same id AND same URL: the fingerprint-cache path reuses the old object.
    const a2 = withUrl('Music/a.mp3', 'blob:a');

    revokeArtworkUrls([a1, b1], [a2]);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:b');

    revokeArtworkUrls([a1], []);
    expect(revoke).toHaveBeenCalledWith('blob:a');
  });

  it('ignores items without URLs and tolerates revocation errors', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {
      throw new Error('already revoked');
    });
    expect(() => revokeArtworkUrls([withUrl('x', undefined)], [])).not.toThrow();
    expect(() => revokeArtworkUrls([withUrl('x', 'blob:x')], [])).not.toThrow();
    expect(revoke).toHaveBeenCalledTimes(1);
  });

  it('does nothing when object URLs are unavailable', () => {
    const original = URL.revokeObjectURL;
    Object.defineProperty(URL, 'revokeObjectURL', { value: undefined, configurable: true, writable: true });
    try {
      expect(() => revokeArtworkUrls([withUrl('x', 'blob:x')], [])).not.toThrow();
    } finally {
      Object.defineProperty(URL, 'revokeObjectURL', { value: original, configurable: true, writable: true });
    }
  });
});
