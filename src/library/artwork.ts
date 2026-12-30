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
