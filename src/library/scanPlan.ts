import type { MediaItem, MediaKind } from '../types';
import { fingerprintOf, folderKeyFor, mediaKindFor, normalizeRelativePath, relativePathOf, titleFromFileName } from './media';

export interface ScanFileInput {
  id: string;
  relativePath: string;
  folderKey: string;
  fileName: string;
  mediaKind: MediaKind;
  fileSizeBytes: number;
  modifiedAt: number;
  fingerprint: string;
}

export interface ScanPlan {
  reuse: MediaItem[];
  pending: ScanFileInput[];
  total: number;
}

/** Describes one supported file, or null for unsupported extensions. */
export function describeFile(file: File): ScanFileInput | null {
  const mediaKind = mediaKindFor(file.name);
  if (!mediaKind) return null;
  const relativePath = relativePathOf(file);
  const id = normalizeRelativePath(relativePath);
  if (!id) return null;
  return {
    id,
    relativePath,
    folderKey: folderKeyFor(id),
    fileName: file.name,
    mediaKind,
    fileSizeBytes: file.size,
    modifiedAt: file.lastModified,
    fingerprint: fingerprintOf(file),
  };
}

/**
 * Describes the supported files of a pick. IDs are normalized relative paths,
 * so re-picking the same folder in a later session yields the same IDs.
 * Excluded IDs and unsupported extensions are dropped here.
 */
export function describeFiles(files: File[], excludedIds: ReadonlySet<string>): ScanFileInput[] {
  const descriptors: ScanFileInput[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const descriptor = describeFile(file);
    if (!descriptor || seen.has(descriptor.id) || excludedIds.has(descriptor.id)) continue;
    seen.add(descriptor.id);
    descriptors.push(descriptor);
  }
  return descriptors;
}

/**
 * R28: with a usable cache, items whose fingerprint (path/size/modified) is
 * unchanged are reused without extracting metadata again; everything else is
 * extracted. Without the cache every file is extracted.
 */
export function planScan(descriptors: ScanFileInput[], previousItems: MediaItem[], useFingerprintCache: boolean): ScanPlan {
  const previousById = new Map<string, MediaItem>();
  if (useFingerprintCache) {
    for (const item of previousItems) previousById.set(item.id, item);
  }
  const reuse: MediaItem[] = [];
  const pending: ScanFileInput[] = [];
  for (const descriptor of descriptors) {
    const previous = previousById.get(descriptor.id);
    if (
      previous &&
      previous.fingerprint === descriptor.fingerprint &&
      previous.mediaKind === descriptor.mediaKind &&
      previous.fileSizeBytes === descriptor.fileSizeBytes
    ) {
      reuse.push(previous);
    } else {
      pending.push(descriptor);
    }
  }
  return { reuse, pending, total: descriptors.length };
}

/** Base item from a descriptor (title falls back to the file name without extension). */
export function baseItemFromDescriptor(descriptor: ScanFileInput): MediaItem {
  return {
    id: descriptor.id,
    relativePath: descriptor.relativePath,
    folderKey: descriptor.folderKey,
    fileName: descriptor.fileName,
    mediaKind: descriptor.mediaKind,
    title: titleFromFileName(descriptor.fileName),
    fileSizeBytes: descriptor.fileSizeBytes,
    modifiedAt: descriptor.modifiedAt,
    fingerprint: descriptor.fingerprint,
  };
}
