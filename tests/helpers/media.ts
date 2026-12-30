import type { MediaItem } from '../../src/types';

export interface WavOptions {
  durationSeconds?: number;
  sampleRate?: number;
  frequency?: number;
  title?: string;
  artist?: string;
}

function writeAscii(view: DataView, offset: number, text: string): number {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  return text.length;
}

function infoChunk(id: string, text: string): Uint8Array {
  const data = new TextEncoder().encode(`${text}\0`);
  const padded = data.length % 2 === 1 ? data.length + 1 : data.length;
  const chunk = new Uint8Array(8 + padded);
  const view = new DataView(chunk.buffer);
  writeAscii(view, 0, id);
  view.setUint32(4, data.length, true);
  chunk.set(data, 8);
  return chunk;
}

/** Builds a 16-bit PCM mono WAV file, optionally with a RIFF LIST/INFO tag chunk. */
export function makeWavBytes(options: WavOptions = {}): Uint8Array<ArrayBuffer> {
  const durationSeconds = options.durationSeconds ?? 0.5;
  const sampleRate = options.sampleRate ?? 8000;
  const frequency = options.frequency ?? 440;
  const sampleCount = Math.max(1, Math.round(durationSeconds * sampleRate));
  const dataSize = sampleCount * 2;

  const infoParts: Uint8Array[] = [];
  if (options.title) infoParts.push(infoChunk('INAM', options.title));
  if (options.artist) infoParts.push(infoChunk('IART', options.artist));
  let listChunk: Uint8Array | null = null;
  if (infoParts.length > 0) {
    const bodyLength = 4 + infoParts.reduce((sum, part) => sum + part.length, 0);
    listChunk = new Uint8Array(8 + bodyLength);
    const view = new DataView(listChunk.buffer);
    writeAscii(view, 0, 'LIST');
    view.setUint32(4, bodyLength, true);
    writeAscii(view, 8, 'INFO');
    let offset = 12;
    for (const part of infoParts) {
      listChunk.set(part, offset);
      offset += part.length;
    }
  }

  const dataChunkSize = 8 + dataSize;
  const fmtChunkSize = 8 + 16;
  const listSize = listChunk ? listChunk.length : 0;
  const riffSize = 4 + fmtChunkSize + listSize + dataChunkSize;
  const bytes = new Uint8Array(8 + riffSize);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  offset += writeAscii(view, offset, 'RIFF');
  view.setUint32(offset, riffSize, true);
  offset += 4;
  offset += writeAscii(view, offset, 'WAVE');

  offset += writeAscii(view, offset, 'fmt ');
  view.setUint32(offset, 16, true);
  offset += 4;
  view.setUint16(offset, 1, true); // PCM
  offset += 2;
  view.setUint16(offset, 1, true); // mono
  offset += 2;
  view.setUint32(offset, sampleRate, true);
  offset += 4;
  view.setUint32(offset, sampleRate * 2, true); // byte rate
  offset += 4;
  view.setUint16(offset, 2, true); // block align
  offset += 2;
  view.setUint16(offset, 16, true); // bits per sample
  offset += 2;

  if (listChunk) {
    bytes.set(listChunk, offset);
    offset += listChunk.length;
  }

  offset += writeAscii(view, offset, 'data');
  view.setUint32(offset, dataSize, true);
  offset += 4;
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 8000);
    view.setInt16(offset + i * 2, sample, true);
  }
  return bytes;
}

/** A File whose `webkitRelativePath` points inside a picked folder. */
export function makeMediaFile(
  name: string,
  bytes: BlobPart,
  webkitRelativePath?: string,
  options: { lastModified?: number; type?: string } = {},
): File {
  const file = new File([bytes], name, {
    type: options.type ?? '',
    lastModified: options.lastModified ?? 1_700_000_000_000,
  });
  if (webkitRelativePath) {
    Object.defineProperty(file, 'webkitRelativePath', { value: webkitRelativePath, configurable: true });
  }
  return file;
}

export function makeItem(overrides: Partial<MediaItem> & { id: string }): MediaItem {
  const fileName = overrides.fileName ?? `${overrides.id}.mp3`;
  return {
    relativePath: overrides.id,
    folderKey: 'Music',
    fileName,
    mediaKind: overrides.id.endsWith('.mp4') ? 'video' : 'audio',
    title: overrides.id,
    fileSizeBytes: 1024,
    modifiedAt: 1_700_000_000_000,
    fingerprint: '1024:1700000000000',
    ...overrides,
  };
}
