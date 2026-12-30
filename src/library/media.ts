import type { MediaKind } from '../types';

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'wav', 'flac', 'aac'] as const;
export const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov'] as const;

/** Folder key used when the user picks individual files instead of a folder. */
export const FILES_FOLDER_KEY = '__files__';
export const FILES_FOLDER_NAME = '선택한 파일';

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

/** Classifies a file by extension. mp4/m4v/mov count as video even if audio-only. */
export function mediaKindFor(fileName: string): MediaKind | null {
  const ext = extensionOf(fileName);
  if ((AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return 'audio';
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return 'video';
  return null;
}

export function isSupportedMedia(fileName: string): boolean {
  return mediaKindFor(fileName) !== null;
}

/** Normalizes a relative path: forward slashes, no leading `./` or `/`, NFC. */
export function normalizeRelativePath(input: string): string {
  let path = input.replace(/\\/g, '/').normalize('NFC');
  path = path.replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  path = path.replace(/\/{2,}/g, '/');
  return path;
}

/** `webkitRelativePath` for folder picks, plain file name for individual picks. */
export function relativePathOf(file: { name: string; webkitRelativePath?: string }): string {
  const raw = file.webkitRelativePath && file.webkitRelativePath.length > 0 ? file.webkitRelativePath : file.name;
  return normalizeRelativePath(raw);
}

/**
 * Folder key = top-level folder name of the picked directory
 * (e.g. "MyMusic/Album/a.mp3" -> "MyMusic"). Files picked individually share
 * the FILES_FOLDER_KEY bucket.
 */
export function folderKeyFor(relativePath: string): string {
  const path = normalizeRelativePath(relativePath);
  const slash = path.indexOf('/');
  return slash > 0 ? path.slice(0, slash) : FILES_FOLDER_KEY;
}

export function folderNameFor(folderKey: string): string {
  return folderKey === FILES_FOLDER_KEY ? FILES_FOLDER_NAME : folderKey;
}

/** Fingerprint used by the cache to skip metadata extraction for unchanged files. */
export function fingerprintOf(file: { size: number; lastModified: number }): string {
  return `${file.size}:${file.lastModified}`;
}

export function titleFromFileName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}
