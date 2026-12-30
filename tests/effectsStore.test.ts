import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPRESSION,
  findActiveSavedSlot,
  makeDefaultEffectsData,
  PRESET_GAINS,
  SAVED_PRESET_SLOTS,
} from '../src/audio/effectsMath';
import { isSlotActive, useEffectsStore } from '../src/stores/effectsStore';

function resetStore() {
  localStorage.clear();
  useEffectsStore.setState(makeDefaultEffectsData());
}

beforeEach(resetStore);

describe('effects store — presets, bands, compression (R17/R20/R29)', () => {
  it('starts flat with compression off, master 0 dB and three empty slots', () => {
    const state = useEffectsStore.getState();
    expect(state.presetId).toBe('flat');
    expect(state.gains).toEqual(new Array(10).fill(0));
    expect(state.compressionEnabled).toBe(false);
    expect(state.masterGain).toBe(0);
    expect(state.savedPresets).toEqual([null, null, null]);
    expect(state.compression).toEqual(DEFAULT_COMPRESSION);
  });

  it('selecting 음성 강조 applies its gains and turns compression on; other presets turn it off', () => {
    const store = useEffectsStore.getState();
    store.setCompressionEnabled(false);
    store.setMasterGain(-4);
    store.selectBuiltInPreset('voiceBoost');
    let state = useEffectsStore.getState();
    expect(state.presetId).toBe('voiceBoost');
    expect(state.gains).toEqual(PRESET_GAINS.voiceBoost);
    expect(state.compressionEnabled).toBe(true);
    expect(state.masterGain).toBe(-4); // R29: built-in selection keeps the master gain

    store.selectBuiltInPreset('bassBoost');
    state = useEffectsStore.getState();
    expect(state.presetId).toBe('bassBoost');
    expect(state.gains).toEqual(PRESET_GAINS.bassBoost);
    expect(state.compressionEnabled).toBe(false);
    expect(state.masterGain).toBe(-4);

    store.setCompressionEnabled(true);
    store.selectBuiltInPreset('flat');
    state = useEffectsStore.getState();
    expect(state.compressionEnabled).toBe(false);
    expect(state.gains).toEqual(PRESET_GAINS.flat);
    expect(state.masterGain).toBe(-4);
  });

  it('changing a band switches to 사용자 설정, clamps the value and leaves compression untouched', () => {
    const store = useEffectsStore.getState();
    store.selectBuiltInPreset('voiceBoost'); // compression on
    store.setBandGain(3, 40);
    let state = useEffectsStore.getState();
    expect(state.presetId).toBe('custom');
    expect(state.gains[3]).toBe(12);
    expect(state.gains[0]).toBe(PRESET_GAINS.voiceBoost[0]);
    expect(state.compressionEnabled).toBe(true); // independent toggle

    store.setBandGain(3, -40);
    expect(useEffectsStore.getState().gains[3]).toBe(-12);

    store.setBandGain(99, 5);
    store.setBandGain(-1, 5);
    state = useEffectsStore.getState();
    expect(state.gains).toHaveLength(10);
    expect(state.gains[3]).toBe(-12);
  });

  it('clamps compression sliders, resets them to defaults and keeps the enable toggle', () => {
    const store = useEffectsStore.getState();
    store.setCompressionEnabled(true);
    store.setCompressionField('threshold', -100);
    store.setCompressionField('headRoom', 0);
    store.setCompressionField('makeupGain', 100);
    store.setCompressionField('attackTime', 5);
    store.setCompressionField('releaseTime', 5);
    expect(useEffectsStore.getState().compression).toEqual({
      threshold: -60,
      headRoom: 0.1,
      makeupGain: 30,
      attackTime: 0.2,
      releaseTime: 1,
    });
    useEffectsStore.getState().resetCompression();
    const state = useEffectsStore.getState();
    expect(state.compression).toEqual(DEFAULT_COMPRESSION);
    expect(state.compressionEnabled).toBe(true);
  });

  it('clamps master gain to −12..0 dB and normalizes −0 to 0', () => {
    const store = useEffectsStore.getState();
    store.setMasterGain(6);
    expect(useEffectsStore.getState().masterGain).toBe(0);
    store.setMasterGain(-30);
    expect(useEffectsStore.getState().masterGain).toBe(-12);
    store.setMasterGain(-3.26);
    expect(useEffectsStore.getState().masterGain).toBe(-3.3);
    store.setMasterGain(-0);
    expect(Object.is(useEffectsStore.getState().masterGain, 0)).toBe(true);
  });

  it('“Flat으로 초기화” zeroes bands and master gain and turns compression off (R29)', () => {
    const store = useEffectsStore.getState();
    store.setBandGain(0, 6);
    store.setMasterGain(-8);
    store.setCompressionEnabled(true);
    store.selectBuiltInPreset('trebleBoost');
    store.setCompressionEnabled(true);
    store.setMasterGain(-5);
    store.resetToFlat();
    const state = useEffectsStore.getState();
    expect(state.gains).toEqual(new Array(10).fill(0));
    expect(state.presetId).toBe('flat');
    expect(state.masterGain).toBe(0);
    expect(state.compressionEnabled).toBe(false);
  });
});

describe('effects store — saved presets (R22/R29)', () => {
  function configureCustom() {
    const store = useEffectsStore.getState();
    store.setBandGain(0, 4);
    store.setBandGain(6, -2);
    store.setMasterGain(-3);
    store.setCompressionEnabled(true);
    store.setCompressionField('threshold', -30);
    store.setCompressionField('headRoom', 2);
    store.setCompressionField('makeupGain', 8);
    store.setCompressionField('attackTime', 0.02);
    store.setCompressionField('releaseTime', 0.4);
  }

  it('saves the full live state (gains, master gain, compression toggle and settings) to a slot', () => {
    configureCustom();
    useEffectsStore.getState().saveCurrentToSlot(1, '  내 목소리  ');
    const state = useEffectsStore.getState();
    expect(state.savedPresets).toHaveLength(SAVED_PRESET_SLOTS);
    expect(state.savedPresets[0]).toBeNull();
    expect(state.savedPresets[1]).toEqual({
      name: '내 목소리',
      gains: useEffectsStore.getState().gains,
      masterGain: -3,
      compressionEnabled: true,
      compressionSettings: {
        threshold: -30,
        headRoom: 2,
        makeupGain: 8,
        attackTime: 0.02,
        releaseTime: 0.4,
      },
    });
    expect(state.savedPresets[2]).toBeNull();
    expect(isSlotActive(state, 1)).toBe(true);
    expect(state.presetId).toBe('custom'); // saving does not change live settings
    expect(findActiveSavedSlot(state)).toBe(1);
  });

  it('uses "프리셋 N" when the name is blank and ignores out-of-range slots', () => {
    const store = useEffectsStore.getState();
    store.saveCurrentToSlot(2, '   ');
    store.saveCurrentToSlot(5, 'Nope');
    store.saveCurrentToSlot(-1, 'Nope');
    const state = useEffectsStore.getState();
    expect(state.savedPresets[2]?.name).toBe('프리셋 3');
    expect(state.savedPresets[0]).toBeNull();
    expect(state.savedPresets[1]).toBeNull();
    expect(state.savedPresets).toHaveLength(3);
  });

  it('loads a slot as custom settings, restoring gains, master gain and compression', () => {
    configureCustom();
    useEffectsStore.getState().saveCurrentToSlot(0, 'Saved');
    useEffectsStore.getState().resetToFlat();
    useEffectsStore.getState().setMasterGain(-1);
    expect(findActiveSavedSlot(useEffectsStore.getState())).toBeNull();

    useEffectsStore.getState().loadSlot(0);
    const state = useEffectsStore.getState();
    expect(state.presetId).toBe('custom');
    expect(state.gains[0]).toBe(4);
    expect(state.gains[6]).toBe(-2);
    expect(state.masterGain).toBe(-3);
    expect(state.compressionEnabled).toBe(true);
    expect(state.compression).toEqual({
      threshold: -30,
      headRoom: 2,
      makeupGain: 8,
      attackTime: 0.02,
      releaseTime: 0.4,
    });
    expect(isSlotActive(state, 0)).toBe(true);
  });

  it('loading an empty slot or deleting it leaves live settings untouched', () => {
    configureCustom();
    const before = useEffectsStore.getState();
    const gainsBefore = [...before.gains];
    before.loadSlot(2);
    before.deleteSlot(2);
    const after = useEffectsStore.getState();
    expect(after.gains).toEqual(gainsBefore);
    expect(after.masterGain).toBe(-3);
    expect(after.compressionEnabled).toBe(true);
  });

  it('overwrites an existing slot and clears the checkmark when that slot is deleted', () => {
    useEffectsStore.getState().saveCurrentToSlot(0, 'First');
    useEffectsStore.getState().saveCurrentToSlot(0, 'Second');
    expect(useEffectsStore.getState().savedPresets[0]?.name).toBe('Second');

    useEffectsStore.getState().deleteSlot(0);
    const state = useEffectsStore.getState();
    expect(state.savedPresets[0]).toBeNull();
    expect(findActiveSavedSlot(state)).toBeNull();
    expect(isSlotActive(state, 0)).toBe(false);
  });

  it('persists data (not actions) under webplayer.effects.v1', () => {
    configureCustom();
    useEffectsStore.getState().saveCurrentToSlot(0, 'Persisted');
    const raw = localStorage.getItem('webplayer.effects.v1');
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { state: Record<string, unknown> };
    expect(parsed.state.masterGain).toBe(-3);
    expect(parsed.state.compressionEnabled).toBe(true);
    expect((parsed.state.savedPresets as { name: string }[])[0].name).toBe('Persisted');
    expect('loadSlot' in parsed.state).toBe(false);
    expect('setBandGain' in parsed.state).toBe(false);
  });
});
