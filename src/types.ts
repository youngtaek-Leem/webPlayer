export type MediaKind = 'audio' | 'video';

/** Embedded album art (audio) or first-frame thumbnail (video). */
export interface ArtworkData {
  mime: string;
  data: ArrayBuffer;
}

/**
 * Item stored in the per-folder metadata cache (IndexedDB).
 * `id` is the normalized relative path inside the picked folder, which stays
 * stable when the user picks the same folder again in a later session.
 */
export interface CachedMedia {
  id: string;
  relativePath: string;
  folderKey: string;
  fileName: string;
  mediaKind: MediaKind;
  title: string;
  artist?: string;
  duration?: number;
  sampleRate?: number;
  channelCount?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  fileSizeBytes: number;
  modifiedAt: number;
  fingerprint: string;
  artwork?: ArtworkData;
}

/** Runtime item held in the library store (cache record + object URL for artwork). */
export interface MediaItem extends CachedMedia {
  artworkUrl?: string;
}
