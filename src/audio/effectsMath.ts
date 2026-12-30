/** Pure DSP / preset math and sanitizers shared by the effects store and the audio pipeline. */

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_LABELS = ['32Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'] as const;
export const EQ_BAND_COUNT = EQ_FREQUENCIES.length;
export const EQ_GAIN_MIN = -12;
export const EQ_GAIN_MAX = 12;

/** Q of each peaking band (graphic-EQ style, slightly overlapping neighbours). */
export const EQ_BAND_Q = 1.1;

export const PRESET_IDS = ['flat', 'voiceBoost', 'bassBoost', 'trebleBoost'] as const;
export type BuiltInPresetId = (typeof PRESET_IDS)[number];
export type EqPresetId = BuiltInPresetId | 'custom';

export const PRESET_NAMES: Record<EqPresetId, string> = {
  flat: 'Flat',
  voiceBoost: '음성 강조',
  bassBoost: '베이스 강조',
  trebleBoost: '트레블 강조',
  custom: '사용자 설정',
};

/** Band gains (dB) for the built-in presets, ordered like EQ_FREQUENCIES. */
export const PRESET_GAINS: Record<BuiltInPresetId, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  voiceBoost: [-4, -2, 0, 1, 2, 4, 6, 3, 1, 0],
  bassBoost: [6, 5, 3, 1, 0, 0, 0, 0, 0, 0],
  trebleBoost: [0, 0, 0, 0, 1, 2, 4, 6, 5, 4],
};

export const MASTER_GAIN_MIN = -12;
export const MASTER_GAIN_MAX = 0;

export const SAVED_PRESET_SLOTS = 3;

/**
 * Web Audio compressor parameters (R20 web mapping).
 * The Core Audio "headRoom" parameter is kept as the user-facing strength
 * control and converted to a ratio with `headroomToRatio`; the two expansion
 * parameters of AVAudioUnitDynamicsProcessor have no Web Audio counterpart
 * and are intentionally not part of the web spec.
 */
export interface CompressionSettings {
  threshold: number; // dB, -60..0
  headRoom: number; // dB, 0.1..40 (smaller = stronger compression)
  makeupGain: number; // dB, -10..30
  attackTime: number; // seconds, 0.001..0.2
  releaseTime: number; // seconds, 0.01..1 (web cap; iOS allowed up to 3 s)
}

export const DEFAULT_COMPRESSION: CompressionSettings = {
  threshold: -20,
  headRoom: 5,
  makeupGain: 6,
  attackTime: 0.01,
  releaseTime: 0.2,
};

/**
 * Ranges are clamped to what Web Audio's DynamicsCompressorNode accepts:
 * threshold −100..0, knee 0..40, ratio 1..20, attack 0..1 s, release 0..1 s
 * (so the Core Audio release range up to 3 s is capped at 1 s on the web).
 */
export const COMPRESSION_RANGES: Record<keyof CompressionSettings, [number, number]> = {
  threshold: [-60, 0],
  headRoom: [0.1, 40],
  makeupGain: [-10, 30],
  attackTime: [0.001, 0.2],
  releaseTime: [0.01, 1],
};

export interface SavedEqPreset {
  name: string;
  gains: number[];
  masterGain: number;
  compressionEnabled: boolean;
  compressionSettings: CompressionSettings;
}

export interface EffectsData {
  gains: number[];
  presetId: EqPresetId;
  compressionEnabled: boolean;
  compression: CompressionSettings;
  masterGain: number;
  savedPresets: (SavedEqPreset | null)[];
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function dbToLinear(db: number): number {
  return 10 ** (db / 20);
}

export function clampEqGain(db: number): number {
  return roundTo(clamp(db, EQ_GAIN_MIN, EQ_GAIN_MAX), 1);
}

export function clampMasterGain(db: number): number {
  const value = roundTo(clamp(db, MASTER_GAIN_MIN, MASTER_GAIN_MAX), 1);
  return value === 0 ? 0 : value; // normalize −0 so labels never print "-0 dB"
}

export function clampCompressionValue<K extends keyof CompressionSettings>(key: K, value: number): number {
  const [min, max] = COMPRESSION_RANGES[key];
  return clamp(value, min, max);
}

/**
 * Heuristic mapping from Core Audio headroom to a Web Audio ratio:
 * headRoom 10 dB -> 2:1, 5 dB -> 3:1, 2 dB -> 6:1, 0.5 dB -> 20:1 (clamped).
 */
export function headroomToRatio(headRoom: number): number {
  const hr = clamp(headRoom, COMPRESSION_RANGES.headRoom[0], COMPRESSION_RANGES.headRoom[1]);
  return roundTo(clamp(1 + 10 / hr, 1, 20), 1);
}

export function sanitizeGains(raw: unknown): number[] {
  const input = Array.isArray(raw) ? raw : [];
  const gains: number[] = [];
  for (let i = 0; i < EQ_BAND_COUNT; i += 1) {
    const value = input[i];
    gains.push(typeof value === 'number' && Number.isFinite(value) ? clampEqGain(value) : 0);
  }
  return gains;
}

export function sanitizeCompression(raw: unknown): CompressionSettings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_COMPRESSION };
  (Object.keys(DEFAULT_COMPRESSION) as (keyof CompressionSettings)[]).forEach((key) => {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = clampCompressionValue(key, value);
    }
  });
  return result;
}

export function makeDefaultEffectsData(): EffectsData {
  return {
    gains: [...PRESET_GAINS.flat],
    presetId: 'flat',
    compressionEnabled: false,
    compression: { ...DEFAULT_COMPRESSION },
    masterGain: 0,
    savedPresets: Array.from({ length: SAVED_PRESET_SLOTS }, () => null),
  };
}

function isPresetId(value: unknown): value is EqPresetId {
  return typeof value === 'string' && (value === 'custom' || (PRESET_IDS as readonly string[]).includes(value));
}

export function sanitizeSavedPresets(raw: unknown): (SavedEqPreset | null)[] {
  const list = Array.isArray(raw) ? raw : [];
  const result: (SavedEqPreset | null)[] = [];
  for (let i = 0; i < SAVED_PRESET_SLOTS; i += 1) {
    const entry = list[i];
    if (typeof entry !== 'object' || entry === null) {
      result.push(null);
      continue;
    }
    const e = entry as Record<string, unknown>;
    const name = typeof e.name === 'string' && e.name.trim().length > 0 ? e.name.trim().slice(0, 40) : `프리셋 ${i + 1}`;
    result.push({
      name,
      gains: sanitizeGains(e.gains),
      masterGain: typeof e.masterGain === 'number' ? clampMasterGain(e.masterGain) : 0,
      compressionEnabled: e.compressionEnabled === true,
      compressionSettings: sanitizeCompression(e.compressionSettings),
    });
  }
  return result;
}

export function sanitizeEffectsData(raw: unknown): EffectsData {
  const defaults = makeDefaultEffectsData();
  if (typeof raw !== 'object' || raw === null) return defaults;
  const r = raw as Record<string, unknown>;
  const presetId = isPresetId(r.presetId) ? r.presetId : 'flat';
  return {
    gains: sanitizeGains(r.gains),
    presetId,
    compressionEnabled: r.compressionEnabled === true,
    compression: sanitizeCompression(r.compression),
    masterGain: typeof r.masterGain === 'number' ? clampMasterGain(r.masterGain) : 0,
    savedPresets: sanitizeSavedPresets(r.savedPresets),
  };
}

function gainsEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => Math.abs(value - b[index]) < 1e-6);
}

function compressionEqual(a: CompressionSettings, b: CompressionSettings): boolean {
  return (
    a.threshold === b.threshold &&
    a.headRoom === b.headRoom &&
    a.makeupGain === b.makeupGain &&
    a.attackTime === b.attackTime &&
    a.releaseTime === b.releaseTime
  );
}

/**
 * Slot whose stored settings equal the live settings. Only meaningful while the
 * live preset is a custom (saved) one; built-in presets never show a slot check.
 */
export function findActiveSavedSlot(data: EffectsData): number | null {
  if (data.presetId !== 'custom') return null;
  for (let i = 0; i < data.savedPresets.length; i += 1) {
    const slot = data.savedPresets[i];
    if (!slot) continue;
    if (!gainsEqual(slot.gains, data.gains)) continue;
    if (slot.masterGain !== data.masterGain) continue;
    if (slot.compressionEnabled !== data.compressionEnabled) continue;
    if (slot.compressionEnabled && !compressionEqual(slot.compressionSettings, data.compression)) continue;
    return i;
  }
  return null;
}

/** R21: name of the EQ preset currently applied. */
export function activePresetName(data: EffectsData): string {
  if (data.presetId !== 'custom') return PRESET_NAMES[data.presetId];
  const slot = findActiveSavedSlot(data);
  return slot === null ? PRESET_NAMES.custom : (data.savedPresets[slot]?.name ?? PRESET_NAMES.custom);
}

/** R21/R29: single-line effect status shown on the now-playing screen. */
export function effectsStatusLine(data: EffectsData, isVideo: boolean): string {
  if (isVideo) return `동영상 · 마스터 게인 ${formatDbLabel(data.masterGain)}`;
  return `EQ: ${activePresetName(data)} · 컴프레션 ${data.compressionEnabled ? '켜짐' : '꺼짐'}`;
}

function formatDbLabel(db: number): string {
  const rounded = Number.isInteger(db) ? String(db) : db.toFixed(1);
  return `${db > 0 ? '+' : ''}${rounded} dB`;
}

/** Preset whose band gains equal the given gains (used when loading saved presets). */
export function builtInPresetForGains(gains: number[]): BuiltInPresetId | null {
  for (const id of PRESET_IDS) {
    if (gainsEqual(PRESET_GAINS[id], gains)) return id;
  }
  return null;
}
