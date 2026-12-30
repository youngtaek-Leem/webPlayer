import { describe, expect, it } from 'vitest';
import {
  formatAudioInfo,
  formatChannels,
  formatDb,
  formatDuration,
  formatFileSize,
  formatRate,
  formatSampleRate,
  formatTime,
} from '../src/utils/format';

describe('time / duration formatting', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(5.9)).toBe('0:05');
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3600)).toBe('1:00:00');
    expect(formatTime(3725)).toBe('1:02:05');
  });

  it('returns --:-- for unknown or negative values', () => {
    expect(formatTime(undefined)).toBe('--:--');
    expect(formatTime(null)).toBe('--:--');
    expect(formatTime(-1)).toBe('--:--');
    expect(formatTime(Number.NaN)).toBe('--:--');
    expect(formatDuration(undefined)).toBe('--:--');
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('--:--');
  });
});

describe('file size formatting', () => {
  it('formats bytes, KB, MB and GB', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(999)).toBe('999 B');
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(1024 * 1024 * 3.25)).toBe('3.25 MB');
    expect(formatFileSize(1024 ** 3 * 12.5)).toBe('12.5 GB');
  });

  it('returns an empty string for missing sizes', () => {
    expect(formatFileSize(undefined)).toBe('');
    expect(formatFileSize(-5)).toBe('');
  });
});

describe('audio format info (R18)', () => {
  it('formats sample rate, channels, bit depth and bitrate', () => {
    expect(formatSampleRate(44100)).toBe('44.1 kHz');
    expect(formatSampleRate(48000)).toBe('48 kHz');
    expect(formatSampleRate(0)).toBeNull();
    expect(formatChannels(1)).toBe('모노');
    expect(formatChannels(2)).toBe('스테레오');
    expect(formatChannels(6)).toBe('6채널');
    expect(formatChannels(undefined)).toBeNull();
  });

  it('joins only the available fields with ·', () => {
    expect(
      formatAudioInfo({ sampleRate: 44100, channelCount: 2, bitDepth: 16, bitrateKbps: 320 }),
    ).toBe('44.1 kHz · 스테레오 · 16-bit · 320 kbps');
    expect(formatAudioInfo({ sampleRate: 44100, channelCount: 2, bitrateKbps: 256.4 })).toBe(
      '44.1 kHz · 스테레오 · 256 kbps',
    );
    expect(formatAudioInfo({})).toBe('');
  });
});

describe('rate and dB labels', () => {
  it('formats playback speed using ×', () => {
    expect(formatRate(1)).toBe('1×');
    expect(formatRate(0.5)).toBe('0.5×');
    expect(formatRate(1.25)).toBe('1.25×');
    expect(formatRate(2)).toBe('2×');
  });

  it('formats signed dB values and never prints −0 dB', () => {
    expect(formatDb(0)).toBe('0 dB');
    expect(formatDb(-0)).toBe('0 dB');
    expect(formatDb(3)).toBe('+3 dB');
    expect(formatDb(-3)).toBe('-3 dB');
    expect(formatDb(1.5, 1)).toBe('+1.5 dB');
    expect(formatDb(-2.25, 2)).toBe('-2.25 dB');
    expect(formatDb(-2.5, 1)).toBe('-2.5 dB');
  });
});
