import { parseBlob } from 'music-metadata';
import type { ArtworkData, MediaItem } from '../types';
import { baseItemFromDescriptor, describeFile, describeFiles, planScan, type ScanFileInput } from './scanPlan';

export interface ScanOptions {
  files: File[];
  previousItems: MediaItem[];
  useFingerprintCache: boolean;
  excludedIds: ReadonlySet<string>;
  onProgress?: (done: number, total: number) => void;
}

export interface ScanOutcome {
  items: MediaItem[];
  reusedCount: number;
  extractedCount: number;
}

type ExtractedMeta = Partial<Pick<MediaItem, 'title' | 'artist' | 'duration' | 'sampleRate' | 'channelCount' | 'bitDepth' | 'bitrateKbps' | 'artwork'>>;

const CONCURRENCY = 3;
const PROBE_TIMEOUT_MS = 8000;

function cleanText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length > 0 ? text : undefined;
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

function artworkUrlFor(artwork: ArtworkData | undefined): string | undefined {
  if (!artwork || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined;
  try {
    return URL.createObjectURL(new Blob([artwork.data], { type: artwork.mime || 'image/jpeg' }));
  } catch {
    return undefined;
  }
}

function withArtworkUrl(item: MediaItem): MediaItem {
  return { ...item, artworkUrl: item.artworkUrl ?? artworkUrlFor(item.artwork) };
}

function waitForMediaEvent(target: EventTarget, event: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      target.removeEventListener(event, onOk);
      target.removeEventListener('error', onErr);
      window.clearTimeout(timer);
    };
    const onOk = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('media element failed to load'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('media element timed out'));
    }, timeoutMs);
    target.addEventListener(event, onOk);
    target.addEventListener('error', onErr);
  });
}

async function probeAudioDuration(file: File): Promise<number | undefined> {
  if (typeof document === 'undefined') return undefined;
  const url = URL.createObjectURL(file);
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  try {
    const ready = waitForMediaEvent(audio, 'loadedmetadata', PROBE_TIMEOUT_MS);
    audio.src = url;
    audio.load();
    await ready;
    return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : undefined;
  } catch {
    return undefined;
  } finally {
    audio.removeAttribute('src');
    try {
      audio.load();
    } catch {
      /* ignore */
    }
    URL.revokeObjectURL(url);
  }
}

/** Audio metadata via music-metadata (tags, cover, duration, format info). */
async function extractAudio(file: File): Promise<ExtractedMeta> {
  const result: ExtractedMeta = {};
  try {
    const metadata = await parseBlob(file, { duration: true });
    const common = metadata.common ?? {};
    const format = metadata.format ?? {};
    const title = cleanText(common.title);
    if (title) result.title = title;
    const artist = cleanText(common.artist) ?? cleanText(common.albumArtist);
    if (artist) result.artist = artist;
    if (typeof format.duration === 'number' && Number.isFinite(format.duration) && format.duration > 0) {
      result.duration = format.duration;
    }
    if (typeof format.sampleRate === 'number' && format.sampleRate > 0) result.sampleRate = format.sampleRate;
    if (typeof format.numberOfChannels === 'number' && format.numberOfChannels > 0) {
      result.channelCount = format.numberOfChannels;
    }
    if (typeof format.bitsPerSample === 'number' && format.bitsPerSample > 0) result.bitDepth = format.bitsPerSample;
    if (typeof format.bitrate === 'number' && Number.isFinite(format.bitrate) && format.bitrate > 0) {
      result.bitrateKbps = Math.round(format.bitrate / 1000);
    }
    const picture = common.picture?.[0];
    if (picture?.data && picture.data.byteLength > 0) {
      result.artwork = { mime: picture.format || 'image/jpeg', data: toArrayBuffer(picture.data) };
    }
  } catch {
    // Fall through: duration is still probed through the media element below.
  }
  if (result.duration == null) {
    const duration = await probeAudioDuration(file);
    if (duration != null) result.duration = duration;
  }
  if (result.bitrateKbps == null && result.duration && result.duration > 0) {
    result.bitrateKbps = Math.round((file.size * 8) / result.duration / 1000);
  }
  return result;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function captureVideoThumbnail(video: HTMLVideoElement, duration: number | undefined): Promise<ArtworkData | undefined> {
  const target = duration != null && Number.isFinite(duration) && duration > 0 ? Math.min(1, Math.max(0.1, duration * 0.1)) : 0.1;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      window.clearTimeout(timer);
    };
    const onSeeked = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('video seek failed'));
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('video seek timed out'));
    }, 5000);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    try {
      video.currentTime = target;
    } catch {
      onError();
    }
  });
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return undefined;
  const scale = Math.min(1, 320 / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.8);
  if (!blob || blob.size === 0) return undefined;
  return { mime: blob.type || 'image/jpeg', data: await blob.arrayBuffer() };
}

/** Video duration + first-frame thumbnail through a detached <video> element. */
async function extractVideo(file: File): Promise<ExtractedMeta> {
  if (typeof document === 'undefined') return {};
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  const result: ExtractedMeta = {};
  try {
    const ready = waitForMediaEvent(video, 'loadedmetadata', PROBE_TIMEOUT_MS);
    video.src = url;
    video.load();
    await ready;
    if (Number.isFinite(video.duration) && video.duration > 0) result.duration = video.duration;
    try {
      const artwork = await captureVideoThumbnail(video, result.duration);
      if (artwork) result.artwork = artwork;
    } catch {
      // Thumbnail is optional.
    }
  } catch {
    // Unsupported container/codec: keep the item so it is still listed.
  } finally {
    video.removeAttribute('src');
    try {
      video.load();
    } catch {
      /* ignore */
    }
    URL.revokeObjectURL(url);
  }
  return result;
}

async function extractOne(file: File, descriptor: ScanFileInput): Promise<MediaItem> {
  const base = baseItemFromDescriptor(descriptor);
  const meta = descriptor.mediaKind === 'video' ? await extractVideo(file) : await extractAudio(file);
  const merged: MediaItem = {
    ...base,
    ...meta,
    title: meta.title ?? base.title,
    id: descriptor.id,
    relativePath: descriptor.relativePath,
    folderKey: descriptor.folderKey,
    fileName: descriptor.fileName,
    mediaKind: descriptor.mediaKind,
    fileSizeBytes: descriptor.fileSizeBytes,
    modifiedAt: descriptor.modifiedAt,
    fingerprint: descriptor.fingerprint,
  };
  return withArtworkUrl(merged);
}

/**
 * Scans the picked files (R1/R16/R28). Files whose fingerprint matches the
 * cache are reused as-is; only new/changed files are extracted (max 3 at once).
 */
export async function scanFolder(options: ScanOptions): Promise<ScanOutcome> {
  const descriptors = describeFiles(options.files, options.excludedIds);
  const plan = planScan(descriptors, options.previousItems, options.useFingerprintCache);

  // Map descriptor id -> File using the exact same normalization/dedupe rules.
  const fileById = new Map<string, File>();
  for (const file of options.files) {
    const descriptor = describeFile(file);
    if (descriptor && !fileById.has(descriptor.id)) fileById.set(descriptor.id, file);
  }

  const results = new Map<string, MediaItem>();
  for (const item of plan.reuse) {
    results.set(item.id, withArtworkUrl(item));
  }

  let next = 0;
  let done = 0;
  const pendingTotal = plan.pending.length;
  options.onProgress?.(0, pendingTotal);

  const worker = async () => {
    for (;;) {
      const current = next;
      next += 1;
      const descriptor = plan.pending[current];
      if (!descriptor) return;
      const file = fileById.get(descriptor.id);
      let item: MediaItem;
      if (file) {
        item = await extractOne(file, descriptor);
      } else {
        item = withArtworkUrl(baseItemFromDescriptor(descriptor));
      }
      results.set(descriptor.id, item);
      done += 1;
      options.onProgress?.(done, pendingTotal);
    }
  };

  const workers = Array.from({ length: Math.min(CONCURRENCY, pendingTotal) }, () => worker());
  await Promise.all(workers);

  const items: MediaItem[] = [];
  for (const descriptor of descriptors) {
    const item = results.get(descriptor.id);
    if (item) items.push(item);
  }
  return { items, reusedCount: plan.reuse.length, extractedCount: pendingTotal };
}
