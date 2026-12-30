import type { ArtworkData, CachedMedia, MediaItem } from '../types';

export function artworkToUrl(artwork: ArtworkData | undefined): string | undefined {
  if (!artwork || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined;
  try {
    return URL.createObjectURL(new Blob([artwork.data], { type: artwork.mime || 'image/jpeg' }));
  } catch {
    return undefined;
  }
}

/** Cache record -> runtime item (adds an object URL for the cached artwork). */
export function cachedToItem(cached: CachedMedia): MediaItem {
  return { ...cached, artworkUrl: artworkToUrl(cached.artwork) };
}

/** Runtime item -> cache record (strips the object URL; artwork bytes are kept). */
export function toCachedMedia(item: MediaItem): CachedMedia {
  const { artworkUrl: _artworkUrl, ...rest } = item;
  return rest;
}

/**
 * Revokes the artwork object URLs of items that are no longer displayed
 * (folder switch, rescan, exclusion). URLs still referenced by `nextItems`
 * (same id AND same URL — the fingerprint-cache path reuses previous item
 * objects) are kept.
 */
export function revokeArtworkUrls(previousItems: MediaItem[], nextItems: MediaItem[]): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
  const keep = new Map(nextItems.map((item) => [item.id, item.artworkUrl]));
  for (const item of previousItems) {
    const url = item.artworkUrl;
    if (!url) continue;
    if (keep.get(item.id) === url) continue;
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
}
