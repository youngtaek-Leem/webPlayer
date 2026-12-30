import type { MediaItem } from '../types';

/** Formats seconds as m:ss or h:mm:ss. */
export function formatTime(seconds: number | undefined | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

export function formatDuration(seconds: number | undefined | null): string {
  return seconds == null || !Number.isFinite(seconds) || seconds < 0 ? '--:--' : formatTime(seconds);
}

export function formatFileSize(bytes: number | undefined | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1')} ${units[unit]}`;
}

export function formatSampleRate(hz: number | undefined): string | null {
  if (!hz || !Number.isFinite(hz)) return null;
  const khz = hz / 1000;
  const text = Number.isInteger(khz) ? String(khz) : khz.toFixed(1).replace(/\.0$/, '');
  return `${text} kHz`;
}

export function formatChannels(count: number | undefined): string | null {
  if (!count || !Number.isFinite(count)) return null;
  if (count === 1) return '모노';
  if (count === 2) return '스테레오';
  return `${count}채널`;
}

/** R18: "44.1 kHz · 스테레오 · 16-bit · 320 kbps" with missing values omitted. */
export function formatAudioInfo(item: Pick<MediaItem, 'sampleRate' | 'channelCount' | 'bitDepth' | 'bitrateKbps'>): string {
  const parts: string[] = [];
  const sr = formatSampleRate(item.sampleRate);
  if (sr) parts.push(sr);
  const ch = formatChannels(item.channelCount);
  if (ch) parts.push(ch);
  if (item.bitDepth && Number.isFinite(item.bitDepth)) parts.push(`${item.bitDepth}-bit`);
  if (item.bitrateKbps && Number.isFinite(item.bitrateKbps)) parts.push(`${Math.round(item.bitrateKbps)} kbps`);
  return parts.join(' · ');
}

export function formatRate(rate: number): string {
  return `${Number.isInteger(rate) ? rate : rate.toString()}×`;
}

/** Signed dB label, e.g. "+3 dB", "-3 dB", "0 dB". */
export function formatDb(db: number, digits = 0): string {
  const value = Number.isInteger(db) ? String(db) : db.toFixed(digits || 1).replace(/0+$/, '').replace(/\.$/, '');
  return `${db > 0 ? '+' : ''}${value} dB`;
}
