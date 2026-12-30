import { describe, expect, it, vi } from 'vitest';
import { scanFolder } from '../src/library/scanner';
import { makeMediaFile, makeWavBytes } from './helpers/media';

function wavFile(name: string, folderPath: string, options: Parameters<typeof makeWavBytes>[0] = {}, lastModified = 111) {
  const bytes = makeWavBytes(options);
  return makeMediaFile(name, bytes, `${folderPath}/${name}`, { lastModified, type: 'audio/wav' });
}

describe('scanFolder (R1/R16/R28)', () => {
  it('extracts WAV metadata, tags and format info and falls back to the file name', async () => {
    const tagged = wavFile('tagged.wav', 'Music', {
      title: '  Tagged Song  ',
      artist: '  Test Artist ',
      durationSeconds: 0.5,
      sampleRate: 8000,
    });
    const plain = wavFile('Plain Name.wav', 'Music', { durationSeconds: 0.25, sampleRate: 8000 });

    const outcome = await scanFolder({
      files: [tagged, plain],
      previousItems: [],
      useFingerprintCache: false,
      excludedIds: new Set(),
    });

    expect(outcome.reusedCount).toBe(0);
    expect(outcome.extractedCount).toBe(2);
    expect(outcome.items.map((item) => item.id)).toEqual(['Music/tagged.wav', 'Music/Plain Name.wav']);

    const [first, second] = outcome.items;
    expect(first).toMatchObject({
      title: 'Tagged Song',
      artist: 'Test Artist',
      mediaKind: 'audio',
      folderKey: 'Music',
      fileName: 'tagged.wav',
      sampleRate: 8000,
      channelCount: 1,
      bitDepth: 16,
      relativePath: 'Music/tagged.wav',
      modifiedAt: 111,
    });
    expect(first.duration).toBeCloseTo(0.5, 2);
    // 8 kHz × 16-bit × mono = 128 kbps, reported by the WAV header.
    expect(first.bitrateKbps).toBe(128);
    expect(first.fingerprint).toBe(`${tagged.size}:111`);

    expect(second.title).toBe('Plain Name');
    expect(second.artist).toBeUndefined();
    expect(second.duration).toBeCloseTo(0.25, 2);
  });

  it('drops unsupported extensions, excluded items and duplicates', async () => {
    const audio = wavFile('a.wav', 'Music');
    const excluded = wavFile('b.wav', 'Music');
    const image = makeMediaFile('cover.jpg', new Uint8Array([1]), 'Music/cover.jpg');
    const duplicate = wavFile('a.wav', 'Music');
    const outcome = await scanFolder({
      files: [audio, image, excluded, duplicate],
      previousItems: [],
      useFingerprintCache: false,
      excludedIds: new Set(['Music/b.wav']),
    });
    expect(outcome.items.map((item) => item.id)).toEqual(['Music/a.wav']);
    expect(outcome.extractedCount).toBe(1);
  });

  it('keeps unreadable/corrupt audio and video files in the list with their base info', async () => {
    const broken = makeMediaFile('broken.mp3', new Uint8Array([1, 2, 3, 4]), 'Music/broken.mp3', {
      lastModified: 5,
    });
    const clip = makeMediaFile('clip.mp4', new Uint8Array([0, 1, 2]), 'Music/clip.mp4', { lastModified: 6 });
    const outcome = await scanFolder({
      files: [broken, clip],
      previousItems: [],
      useFingerprintCache: false,
      excludedIds: new Set(),
    });
    expect(outcome.items.map((item) => ({ id: item.id, title: item.title, kind: item.mediaKind }))).toEqual([
      { id: 'Music/broken.mp3', title: 'broken', kind: 'audio' },
      { id: 'Music/clip.mp4', title: 'clip', kind: 'video' },
    ]);
  });

  it('reuses cached items with an unchanged fingerprint and re-extracts changed ones', async () => {
    const a = wavFile('a.wav', 'Music', { title: 'Old A', durationSeconds: 0.2 });
    const b = wavFile('b.wav', 'Music', { title: 'Old B', durationSeconds: 0.2 }, 100);
    const first = await scanFolder({
      files: [a, b],
      previousItems: [],
      useFingerprintCache: true,
      excludedIds: new Set(),
    });
    const previous = first.items;

    // b changed on disk (new modification time, same content), a unchanged.
    const bChanged = wavFile('b.wav', 'Music', { title: 'New B', durationSeconds: 0.3 }, 200);
    const second = await scanFolder({
      files: [a, bChanged],
      previousItems: previous,
      useFingerprintCache: true,
      excludedIds: new Set(),
    });
    expect(second.reusedCount).toBe(1);
    expect(second.extractedCount).toBe(1);
    expect(second.items[0]).toEqual(previous[0]); // a served from cache without re-extraction
    expect(second.items[0].title).toBe('Old A');
    expect(second.items[1].title).toBe('New B');
    expect(second.items[1].modifiedAt).toBe(200);
    expect(second.items[1].fingerprint).not.toBe(previous[1].fingerprint);

    // Cache disabled = full rescan without reuse.
    const full = await scanFolder({
      files: [a, bChanged],
      previousItems: previous,
      useFingerprintCache: false,
      excludedIds: new Set(),
    });
    expect(full.reusedCount).toBe(0);
    expect(full.extractedCount).toBe(2);
  });

  it('reports progress from 0 to the number of extracted files', async () => {
    const files = [
      wavFile('1.wav', 'Music'),
      wavFile('2.wav', 'Music'),
      wavFile('3.wav', 'Music'),
      wavFile('4.wav', 'Music'),
      wavFile('5.wav', 'Music'),
    ];
    const progress: [number, number][] = [];
    const outcome = await scanFolder({
      files,
      previousItems: [],
      useFingerprintCache: false,
      excludedIds: new Set(),
      onProgress: (done, total) => progress.push([done, total]),
    });
    expect(outcome.items).toHaveLength(5);
    expect(progress[0]).toEqual([0, 5]);
    expect(progress[progress.length - 1]).toEqual([5, 5]);
    expect(progress.map(([done]) => done)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('returns an empty result without errors when nothing is supported', async () => {
    const onProgress = vi.fn();
    const outcome = await scanFolder({
      files: [makeMediaFile('readme.txt', new Uint8Array([1]), 'Music/readme.txt')],
      previousItems: [],
      useFingerprintCache: false,
      excludedIds: new Set(),
      onProgress,
    });
    expect(outcome).toEqual({ items: [], reusedCount: 0, extractedCount: 0 });
    expect(onProgress).toHaveBeenCalledWith(0, 0);
  });
});
