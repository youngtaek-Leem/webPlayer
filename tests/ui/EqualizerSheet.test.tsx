// @vitest-environment jsdom
import '../helpers/dom';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EqualizerSheet } from '../../src/ui/EqualizerSheet';
import {
  DEFAULT_COMPRESSION,
  EQ_FREQUENCIES,
  EQ_LABELS,
  makeDefaultEffectsData,
  PRESET_IDS,
  PRESET_NAMES,
} from '../../src/audio/effectsMath';
import { useEffectsStore } from '../../src/stores/effectsStore';
import { usePlaybackStore } from '../../src/stores/playbackStore';
import { useUiStore } from '../../src/stores/uiStore';
import { makeItem } from '../helpers/media';

const audio = makeItem({ id: 'Music/a.mp3', title: 'Song' });
const video = makeItem({ id: 'Video/v.mp4', title: 'Clip', mediaKind: 'video' });

function reset() {
  localStorage.clear();
  useEffectsStore.setState(makeDefaultEffectsData());
  usePlaybackStore.getState().reset();
  usePlaybackStore.getState().patch({ currentItem: audio });
  useUiStore.setState({ nowPlayingOpen: true, equalizerOpen: true, fullscreenOpen: false, folderHint: null });
}

beforeEach(reset);
afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

function masterSlider() {
  return screen.getByRole('slider', { name: '마스터 게인' }) as HTMLInputElement;
}

describe('EqualizerSheet — audio (R17/R21/R29)', () => {
  it('renders all four built-in presets, ten band sliders and the master gain at 0 dB', () => {
    render(<EqualizerSheet />);
    const dialog = screen.getByRole('dialog', { name: '이퀄라이저' });

    const presets = within(dialog).getByRole('radiogroup', { name: 'EQ 프리셋' });
    const radios = within(presets).getAllByRole('radio');
    expect(radios.map((radio) => radio.textContent)).toEqual(PRESET_IDS.map((id) => PRESET_NAMES[id]));
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(within(presets).queryByText('사용자 설정')).toBeNull();

    const bands = EQ_FREQUENCIES.map((_, index) =>
      within(dialog).getByRole('slider', { name: `${EQ_LABELS[index]} 게인` }) as HTMLInputElement,
    );
    expect(bands).toHaveLength(10);
    for (const band of bands) {
      expect(band.min).toBe('-12');
      expect(band.max).toBe('12');
      expect(band.step).toBe('1');
      expect(band.value).toBe('0');
    }

    const master = masterSlider();
    expect(master.value).toBe('0');
    expect(master.min).toBe('-12');
    expect(master.max).toBe('0');
    expect(master.getAttribute('aria-valuetext')).toBe('0 dB');
    expect(within(dialog).getByText('전체 게인 (dB)')).toBeTruthy();
    expect(screen.queryByText('동영상 재생에는 마스터 게인(감쇠)만 적용됩니다. EQ 밴드·프리셋·컴프레션은 오디오 전용입니다.')).toBeNull();
  });

  it('selecting a built-in preset applies its gains and compression default', () => {
    render(<EqualizerSheet />);
    fireEvent.click(screen.getByRole('radio', { name: '음성 강조' }));
    expect(useEffectsStore.getState().presetId).toBe('voiceBoost');
    expect(useEffectsStore.getState().compressionEnabled).toBe(true);
    expect(screen.getByRole('radio', { name: '음성 강조' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Flat' }).getAttribute('aria-checked')).toBe('false');
    // Voice boost's compression toggle exposes the five compression sliders.
    expect(screen.getByRole('slider', { name: '임계값 (Threshold) 슬라이더' })).toBeTruthy();
  });

  it('moving a band switches to 사용자 설정 with a checkmark and clamps to ±12 dB', () => {
    render(<EqualizerSheet />);
    fireEvent.change(screen.getByRole('slider', { name: '250Hz 게인' }), { target: { value: '7' } });
    expect(useEffectsStore.getState().presetId).toBe('custom');
    expect(useEffectsStore.getState().gains[3]).toBe(7);
    expect(screen.getByText('사용자 설정')).toBeTruthy();
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio.getAttribute('aria-checked')).toBe('false');
    }
    fireEvent.change(screen.getByRole('slider', { name: '250Hz 게인' }), { target: { value: '99' } });
    expect(useEffectsStore.getState().gains[3]).toBe(12);
    fireEvent.change(screen.getByRole('slider', { name: '250Hz 게인' }), { target: { value: '-99' } });
    expect(useEffectsStore.getState().gains[3]).toBe(-12);
  });

  it('master gain only attenuates (−12..0), resets to 0 dB and is independent of presets', () => {
    render(<EqualizerSheet />);
    fireEvent.click(screen.getByRole('radio', { name: '베이스 강조' }));
    fireEvent.change(masterSlider(), { target: { value: '-6' } });
    expect(useEffectsStore.getState().masterGain).toBe(-6);
    expect(masterSlider().getAttribute('aria-valuetext')).toBe('-6 dB');

    fireEvent.change(masterSlider(), { target: { value: '5' } });
    expect(useEffectsStore.getState().masterGain).toBe(0);
    fireEvent.change(masterSlider(), { target: { value: '-40' } });
    expect(useEffectsStore.getState().masterGain).toBe(-12);

    fireEvent.click(screen.getByRole('radio', { name: '트레블 강조' }));
    expect(useEffectsStore.getState().masterGain).toBe(-12); // preset change keeps master gain

    fireEvent.click(screen.getByRole('button', { name: '마스터 게인 0 dB로 초기화' }));
    expect(useEffectsStore.getState().masterGain).toBe(0);
    expect(masterSlider().getAttribute('aria-valuetext')).toBe('0 dB');
    expect(useEffectsStore.getState().presetId).toBe('trebleBoost'); // master reset leaves EQ alone
  });

  it('“Flat으로 초기화” resets bands, master gain and compression', () => {
    render(<EqualizerSheet />);
    fireEvent.change(screen.getByRole('slider', { name: '32Hz 게인' }), { target: { value: '5' } });
    fireEvent.change(masterSlider(), { target: { value: '-4' } });
    const toggle = screen.getByRole('checkbox', { name: '컴프레션 사용' }) as HTMLInputElement;
    fireEvent.click(toggle);
    expect(useEffectsStore.getState().compressionEnabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Flat으로 초기화' }));
    const state = useEffectsStore.getState();
    expect(state.gains).toEqual(new Array(10).fill(0));
    expect(state.presetId).toBe('flat');
    expect(state.masterGain).toBe(0);
    expect(state.compressionEnabled).toBe(false);
    expect((screen.getByRole('checkbox', { name: '컴프레션 사용' }) as HTMLInputElement).checked).toBe(false);
  });
});

describe('EqualizerSheet — compression (R20W)', () => {
  it('shows the five sliders only while enabled, caps release at 1 s and resets to defaults', () => {
    render(<EqualizerSheet />);
    const toggle = () => screen.getByRole('checkbox', { name: '컴프레션 사용' }) as HTMLInputElement;
    expect(toggle().checked).toBe(false);
    expect(screen.queryByRole('slider', { name: '임계값 (Threshold) 슬라이더' })).toBeNull();

    fireEvent.click(toggle());
    expect(useEffectsStore.getState().compressionEnabled).toBe(true);
    expect(toggle().checked).toBe(true);

    const threshold = screen.getByRole('slider', { name: '임계값 (Threshold) 슬라이더' }) as HTMLInputElement;
    const headroom = screen.getByRole('slider', { name: '압축 강도 (Headroom) 슬라이더' }) as HTMLInputElement;
    const makeup = screen.getByRole('slider', { name: '메이크업 게인 슬라이더' }) as HTMLInputElement;
    const attack = screen.getByRole('slider', { name: '어택 타임 슬라이더' }) as HTMLInputElement;
    const release = screen.getByRole('slider', { name: '릴리즈 타임 슬라이더' }) as HTMLInputElement;
    expect([threshold, headroom, makeup, attack, release].every(Boolean)).toBe(true);
    expect(release.max).toBe('1');
    expect(release.min).toBe('0.01');
    expect(attack.max).toBe('0.2');
    expect(threshold.value).toBe(String(DEFAULT_COMPRESSION.threshold));
    expect(release.value).toBe(String(DEFAULT_COMPRESSION.releaseTime));

    fireEvent.change(threshold, { target: { value: '-45' } });
    expect(useEffectsStore.getState().compression.threshold).toBe(-45);
    expect(headroom.getAttribute('aria-valuetext')).toContain('3:1'); // 5 dB headroom default
    fireEvent.change(headroom, { target: { value: '0' } });
    expect(useEffectsStore.getState().compression.headRoom).toBe(0.1);
    expect(headroom.getAttribute('aria-valuetext')).toContain('20:1');
    fireEvent.change(release, { target: { value: '5' } });
    expect(useEffectsStore.getState().compression.releaseTime).toBe(1);
    expect(screen.getByText(/최대 1초까지 설정할 수 있습니다/)).toBeTruthy();
    expect(screen.getByText(/확장\(Expansion\) 파라미터는 웹 오디오에 대응 기능이 없어 제외했습니다/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '컴프레션 기본값으로 초기화' }));
    expect(useEffectsStore.getState().compression).toEqual(DEFAULT_COMPRESSION);
    expect(toggle().checked).toBe(true); // reset keeps compression enabled

    fireEvent.click(toggle());
    expect(useEffectsStore.getState().compressionEnabled).toBe(false);
    expect(screen.queryByRole('slider', { name: '임계값 (Threshold) 슬라이더' })).toBeNull();
  });
});

describe('EqualizerSheet — saved user presets (R22/R29)', () => {
  it('saves through slot picker → name prompt (blank name → 프리셋 N), loads and deletes', () => {
    render(<EqualizerSheet />);
    fireEvent.change(screen.getByRole('slider', { name: '64Hz 게인' }), { target: { value: '3' } });
    fireEvent.change(masterSlider(), { target: { value: '-2' } });

    fireEvent.click(screen.getByRole('button', { name: '현재 설정 저장' }));
    const picker = screen.getByRole('dialog', { name: '저장할 슬롯 선택' });
    const slotButtons = within(picker)
      .getAllByRole('button')
      .filter((button) => button.textContent);
    expect(slotButtons.map((button) => button.textContent)).toEqual([
      '슬롯 1 (비어 있음)',
      '슬롯 2 (비어 있음)',
      '슬롯 3 (비어 있음)',
    ]);

    fireEvent.click(within(picker).getByRole('button', { name: '슬롯 1 (비어 있음)' }));
    expect(screen.queryByRole('dialog', { name: '저장할 슬롯 선택' })).toBeNull();
    const prompt = screen.getByRole('dialog', { name: '프리셋 이름' });
    expect((within(prompt).getByRole('textbox', { name: '프리셋 이름' }) as HTMLInputElement).placeholder).toBe('프리셋 1');
    fireEvent.submit(within(prompt).getByRole('textbox').closest('form')!);

    let state = useEffectsStore.getState();
    expect(state.savedPresets[0]).toMatchObject({ name: '프리셋 1', masterGain: -2 });
    expect(state.savedPresets[0]?.gains[1]).toBe(3);
    expect(state.presetId).toBe('custom');
    expect(screen.getByRole('button', { name: '프리셋 1 불러오기' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('dialog', { name: '프리셋 이름' })).toBeNull();

    // Change live settings, then load the slot again → settings restored and checkmark returns.
    fireEvent.click(screen.getByRole('button', { name: 'Flat으로 초기화' }));
    expect(screen.getByRole('button', { name: '프리셋 1 불러오기' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '프리셋 1 불러오기' }));
    state = useEffectsStore.getState();
    expect(state.presetId).toBe('custom');
    expect(state.gains[1]).toBe(3);
    expect(state.masterGain).toBe(-2);
    expect(screen.getByRole('button', { name: '프리셋 1 불러오기' }).getAttribute('aria-pressed')).toBe('true');

    // Overwrite the same slot with a typed name.
    fireEvent.click(screen.getByRole('button', { name: '현재 설정 저장' }));
    fireEvent.click(screen.getByRole('button', { name: '슬롯 1 덮어쓰기 — 프리셋 1' }));
    const prompt2 = screen.getByRole('dialog', { name: '프리셋 이름' });
    const input = within(prompt2).getByRole('textbox', { name: '프리셋 이름' }) as HTMLInputElement;
    expect(input.value).toBe('프리셋 1');
    fireEvent.change(input, { target: { value: '  내 목소리  ' } });
    fireEvent.submit(input.closest('form')!);
    expect(useEffectsStore.getState().savedPresets[0]?.name).toBe('내 목소리');
    expect(screen.getByRole('button', { name: '내 목소리 불러오기' })).toBeTruthy();

    // Deleting the active slot clears the checkmark and leaves the slot empty.
    fireEvent.click(screen.getByRole('button', { name: '내 목소리 삭제' }));
    expect(useEffectsStore.getState().savedPresets[0]).toBeNull();
    expect(screen.getByText('빈 슬롯 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '내 목소리 불러오기' })).toBeNull();
  });

  it('Escape closes the name prompt first and leaves the equalizer sheet open', () => {
    render(<EqualizerSheet />);
    fireEvent.click(screen.getByRole('button', { name: '현재 설정 저장' }));
    fireEvent.click(screen.getByRole('button', { name: '슬롯 2 (비어 있음)' }));
    expect(screen.getByRole('dialog', { name: '프리셋 이름' })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '프리셋 이름' })).toBeNull();
    expect(screen.getByRole('dialog', { name: '이퀄라이저' })).toBeTruthy();
    expect(useUiStore.getState().equalizerOpen).toBe(true);
    expect(useEffectsStore.getState().savedPresets[1]).toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useUiStore.getState().equalizerOpen).toBe(false);
  });
});

describe('EqualizerSheet — video mode (R29W)', () => {
  it('shows a notice with only the master gain section for video and closes via 완료', () => {
    usePlaybackStore.getState().patch({ currentItem: video });
    render(<EqualizerSheet />);
    const dialog = screen.getByRole('dialog', { name: '이퀄라이저' });

    expect(
      within(dialog).getByText(
        '동영상 재생에는 마스터 게인(감쇠)만 적용됩니다. EQ 밴드·프리셋·컴프레션은 오디오 전용입니다.',
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByText('프리셋')).toBeNull();
    expect(within(dialog).queryByText('사용자 프리셋')).toBeNull();
    expect(within(dialog).queryByText('다이내믹 컴프레션')).toBeNull();
    expect(within(dialog).queryByText('밴드별 조절 (dB)')).toBeNull();
    expect(within(dialog).queryAllByRole('radio')).toHaveLength(0);
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    expect((within(dialog).getByRole('slider', { name: '마스터 게인' }) as HTMLInputElement).value).toBe('0');
    expect(within(dialog).getByText('영상 전체 출력 크기를 감쇠합니다. 0 dB가 원음 크기입니다.')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Flat으로 초기화' })).toBeNull();

    fireEvent.change(within(dialog).getByRole('slider', { name: '마스터 게인' }), { target: { value: '-8' } });
    expect(useEffectsStore.getState().masterGain).toBe(-8);

    fireEvent.click(within(dialog).getByRole('button', { name: '완료' }));
    expect(useUiStore.getState().equalizerOpen).toBe(false);
  });
});
