import { describe, expect, it } from 'vitest';
import {
  activePresetName,
  builtInPresetForGains,
  clampCompressionValue,
  clampEqGain,
  clampMasterGain,
  COMPRESSION_RANGES,
  dbToLinear,
  DEFAULT_COMPRESSION,
  effectsStatusLine,
  EQ_BAND_COUNT,
  EQ_FREQUENCIES,
  EQ_GAIN_MAX,
  EQ_GAIN_MIN,
  EQ_LABELS,
  findActiveSavedSlot,
  headroomToRatio,
  MASTER_GAIN_MAX,
  MASTER_GAIN_MIN,
  PRESET_GAINS,
  PRESET_IDS,
  PRESET_NAMES,
  roundTo,
  SAVED_PRESET_SLOTS,
  sanitizeCompression,
  sanitizeEffectsData,
  sanitizeGains,
  sanitizeSavedPresets,
  type EffectsData,
} from '../src/audio/effectsMath';

function defaultData(overrides: Partial<EffectsData> = {}): EffectsData {
  return { ...sanitizeEffectsData(undefined), ...overrides };
}

describe('EQ band & preset definitions (R17)', () => {
  it('has 10 bands from 32 Hz to 16 kHz with matching labels', () => {
    expect(EQ_FREQUENCIES).toEqual([32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
    expect(EQ_LABELS).toEqual(['32Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz']);
    expect(EQ_BAND_COUNT).toBe(10);
    expect(EQ_GAIN_MIN).toBe(-12);
    expect(EQ_GAIN_MAX).toBe(12);
  });

  it('defines Flat, 음성 강조, 베이스 강조, 트레블 강조 and 사용자 설정 names', () => {
    expect(PRESET_IDS).toEqual(['flat', 'voiceBoost', 'bassBoost', 'trebleBoost']);
    expect(PRESET_NAMES).toEqual({
      flat: 'Flat',
      voiceBoost: '음성 강조',
      bassBoost: '베이스 강조',
      trebleBoost: '트레블 강조',
      custom: '사용자 설정',
    });
  });

  it('gives every preset ten gains inside −12..+12 dB and Flat all zeros', () => {
    for (const id of PRESET_IDS) {
      expect(PRESET_GAINS[id]).toHaveLength(10);
      for (const gain of PRESET_GAINS[id]) {
        expect(gain).toBeGreaterThanOrEqual(EQ_GAIN_MIN);
        expect(gain).toBeLessThanOrEqual(EQ_GAIN_MAX);
      }
    }
    expect(PRESET_GAINS.flat).toEqual(new Array(10).fill(0));
    expect(PRESET_GAINS.voiceBoost[6]).toBeGreaterThan(PRESET_GAINS.voiceBoost[0]);
    expect(PRESET_GAINS.bassBoost[0]).toBeGreaterThan(PRESET_GAINS.bassBoost[9]);
    expect(PRESET_GAINS.trebleBoost[8]).toBeGreaterThan(PRESET_GAINS.trebleBoost[0]);
  });

  it('builtInPresetForGains recognises built-in presets only', () => {
    expect(builtInPresetForGains([...PRESET_GAINS.flat])).toBe('flat');
    expect(builtInPresetForGains([...PRESET_GAINS.bassBoost])).toBe('bassBoost');
    expect(builtInPresetForGains([1, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
  });
});

describe('gain clamps and dB conversion (R17/R29)', () => {
  it('clamps and rounds EQ gains to the −12..+12 range', () => {
    expect(clampEqGain(30)).toBe(12);
    expect(clampEqGain(-30)).toBe(-12);
    expect(clampEqGain(3.26)).toBe(3.3);
    expect(clampEqGain(Number.NaN)).toBe(-12);
  });

  it('clamps master gain to the attenuation-only −12..0 dB range and never emits −0', () => {
    expect(MASTER_GAIN_MIN).toBe(-12);
    expect(MASTER_GAIN_MAX).toBe(0);
    expect(clampMasterGain(5)).toBe(0);
    expect(clampMasterGain(-20)).toBe(-12);
    expect(clampMasterGain(-3.44)).toBe(-3.4);
    expect(Object.is(clampMasterGain(-0), -0)).toBe(false);
    expect(Object.is(clampMasterGain(-0.04), -0)).toBe(false);
  });

  it('converts dB to linear gain', () => {
    expect(dbToLinear(0)).toBe(1);
    expect(dbToLinear(-6)).toBeCloseTo(0.5012, 3);
    expect(dbToLinear(-12)).toBeCloseTo(0.2512, 3);
  });

  it('rounds to requested decimals', () => {
    expect(roundTo(1.2345, 2)).toBe(1.23);
    expect(roundTo(-0.004, 2)).toBe(-0);
  });
});

describe('compression math (R20)', () => {
  it('has defaults inside the Web Audio–compatible ranges', () => {
    expect(DEFAULT_COMPRESSION).toEqual({
      threshold: -20,
      headRoom: 5,
      makeupGain: 6,
      attackTime: 0.01,
      releaseTime: 0.2,
    });
    for (const [key, value] of Object.entries(DEFAULT_COMPRESSION)) {
      const [min, max] = COMPRESSION_RANGES[key as keyof typeof DEFAULT_COMPRESSION];
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
    }
  });

  it('caps release time at 1 second (Web Audio limit, deviation from Core Audio 3 s)', () => {
    expect(COMPRESSION_RANGES.releaseTime).toEqual([0.01, 1]);
    expect(clampCompressionValue('releaseTime', 3)).toBe(1);
    expect(clampCompressionValue('attackTime', 9)).toBe(0.2);
    expect(clampCompressionValue('threshold', -100)).toBe(-60);
    expect(clampCompressionValue('makeupGain', 99)).toBe(30);
    expect(clampCompressionValue('headRoom', 0)).toBe(0.1);
  });

  it('maps headroom (dB) to a 1..20 compressor ratio', () => {
    expect(headroomToRatio(10)).toBe(2);
    expect(headroomToRatio(5)).toBe(3);
    expect(headroomToRatio(2)).toBe(6);
    expect(headroomToRatio(1)).toBe(11);
    expect(headroomToRatio(0.5)).toBe(20);
    expect(headroomToRatio(0.1)).toBe(20);
    expect(headroomToRatio(40)).toBe(1.3);
  });
});

describe('sanitizing persisted data', () => {
  it('pads or truncates gains to 10 bands and clamps values', () => {
    expect(sanitizeGains(undefined)).toEqual(new Array(10).fill(0));
    expect(sanitizeGains([1, -30, 40, 'x', Number.NaN])).toEqual([1, -12, 12, 0, 0, 0, 0, 0, 0, 0]);
    expect(sanitizeGains([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toHaveLength(10);
  });

  it('sanitizes compression values field by field with defaults', () => {
    expect(sanitizeCompression(null)).toEqual(DEFAULT_COMPRESSION);
    expect(sanitizeCompression({ threshold: -99, headRoom: 100, releaseTime: 5, attackTime: 'x' })).toEqual({
      threshold: -60,
      headRoom: 40,
      makeupGain: DEFAULT_COMPRESSION.makeupGain,
      attackTime: DEFAULT_COMPRESSION.attackTime,
      releaseTime: 1,
    });
  });

  it('produces complete default effects data', () => {
    const data = sanitizeEffectsData('not-an-object');
    expect(data.gains).toEqual(new Array(10).fill(0));
    expect(data.presetId).toBe('flat');
    expect(data.compressionEnabled).toBe(false);
    expect(data.masterGain).toBe(0);
    expect(data.savedPresets).toEqual([null, null, null]);
  });

  it('normalizes saved presets to three slots and fills missing names', () => {
    const slots = sanitizeSavedPresets([
      { name: '  ', gains: [1, 2], masterGain: -4, compressionEnabled: true, compressionSettings: { threshold: -30 } },
      null,
      { name: 'Treble', gains: new Array(10).fill(2), masterGain: 3, compressionEnabled: false },
      { name: 'extra' },
    ]);
    expect(slots).toHaveLength(SAVED_PRESET_SLOTS);
    expect(slots[0]?.name).toBe('프리셋 1');
    expect(slots[0]?.gains).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(slots[0]?.masterGain).toBe(-4);
    expect(slots[0]?.compressionSettings.threshold).toBe(-30);
    expect(slots[0]?.compressionSettings.headRoom).toBe(DEFAULT_COMPRESSION.headRoom);
    expect(slots[1]).toBeNull();
    expect(slots[2]?.name).toBe('Treble');
    expect(slots[2]?.masterGain).toBe(0);
    expect(slots[2]?.compressionSettings).toEqual(DEFAULT_COMPRESSION);
  });

  it('drops unknown preset ids and bad master gain', () => {
    const data = sanitizeEffectsData({ presetId: 'nope', masterGain: 'loud', compressionEnabled: 'yes' });
    expect(data.presetId).toBe('flat');
    expect(data.masterGain).toBe(0);
    expect(data.compressionEnabled).toBe(false);
  });
});

describe('active preset / status line (R21/R29)', () => {
  it('reports built-in preset names directly', () => {
    expect(activePresetName(defaultData({ presetId: 'voiceBoost', gains: [...PRESET_GAINS.voiceBoost] }))).toBe(
      '음성 강조',
    );
    expect(activePresetName(defaultData({ presetId: 'bassBoost' }))).toBe('베이스 강조');
  });

  it('reports 사용자 설정 for custom gains, or the saved slot name when it matches', () => {
    const custom = defaultData({ presetId: 'custom', gains: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
    expect(activePresetName(custom)).toBe('사용자 설정');
    const withSlot = {
      ...custom,
      savedPresets: [
        null,
        {
          name: '내 목소리',
          gains: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          masterGain: 0,
          compressionEnabled: false,
          compressionSettings: { ...DEFAULT_COMPRESSION },
        },
        null,
      ],
    };
    expect(findActiveSavedSlot(withSlot)).toBe(1);
    expect(activePresetName(withSlot)).toBe('내 목소리');
  });

  it('does not show a saved-slot match for built-in presets', () => {
    const data = defaultData({
      presetId: 'flat',
      savedPresets: [
        {
          name: 'Flat copy',
          gains: new Array(10).fill(0),
          masterGain: 0,
          compressionEnabled: false,
          compressionSettings: { ...DEFAULT_COMPRESSION },
        },
        null,
        null,
      ],
    });
    expect(findActiveSavedSlot(data)).toBeNull();
  });

  it('requires master gain, compression toggle and (when on) compression values to match', () => {
    const base: EffectsData = {
      ...defaultData(),
      presetId: 'custom',
      gains: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      compressionEnabled: true,
      compression: { ...DEFAULT_COMPRESSION, threshold: -30 },
    };
    const slot = {
      name: 'Slot',
      gains: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      masterGain: 0,
      compressionEnabled: true,
      compressionSettings: { ...DEFAULT_COMPRESSION, threshold: -30 },
    };
    expect(findActiveSavedSlot({ ...base, savedPresets: [slot, null, null] })).toBe(0);
    expect(findActiveSavedSlot({ ...base, masterGain: -2, savedPresets: [slot, null, null] })).toBeNull();
    expect(findActiveSavedSlot({ ...base, compressionEnabled: false, savedPresets: [slot, null, null] })).toBeNull();
    expect(
      findActiveSavedSlot({
        ...base,
        compression: { ...DEFAULT_COMPRESSION, threshold: -25 },
        savedPresets: [slot, null, null],
      }),
    ).toBeNull();
    // When compression is disabled on both sides, the stored parameters don't matter.
    const offSlot = { ...slot, compressionEnabled: false, compressionSettings: { ...DEFAULT_COMPRESSION } };
    expect(
      findActiveSavedSlot({
        ...base,
        compressionEnabled: false,
        compression: { ...DEFAULT_COMPRESSION, releaseTime: 0.4 },
        savedPresets: [offSlot, null, null],
      }),
    ).toBe(0);
  });

  it('formats the audio status line with preset name and compression state', () => {
    expect(effectsStatusLine(defaultData(), false)).toBe('EQ: Flat · 컴프레션 꺼짐');
    expect(
      effectsStatusLine(defaultData({ presetId: 'voiceBoost', compressionEnabled: true }), false),
    ).toBe('EQ: 음성 강조 · 컴프레션 켜짐');
  });

  it('formats the video status line with the master gain only, using 0 dB (not −0 dB)', () => {
    expect(effectsStatusLine(defaultData({ masterGain: 0 }), true)).toBe('동영상 · 마스터 게인 0 dB');
    expect(effectsStatusLine(defaultData({ masterGain: -0 }), true)).toBe('동영상 · 마스터 게인 0 dB');
    expect(effectsStatusLine(defaultData({ masterGain: -6 }), true)).toBe('동영상 · 마스터 게인 -6 dB');
  });
});
