import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  COMPRESSION_RANGES,
  DEFAULT_COMPRESSION,
  EQ_GAIN_MAX,
  EQ_GAIN_MIN,
  EQ_LABELS,
  MASTER_GAIN_MAX,
  MASTER_GAIN_MIN,
  PRESET_IDS,
  PRESET_NAMES,
  SAVED_PRESET_SLOTS,
  findActiveSavedSlot,
  headroomToRatio,
  type CompressionSettings,
} from '../audio/effectsMath';
import { useEffectsStore } from '../stores/effectsStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useUiStore } from '../stores/uiStore';
import { formatDb } from '../utils/format';
import { Icon } from './icons';
import { PromptDialog, Sheet } from './Sheet';

interface CompressionField {
  key: keyof CompressionSettings;
  label: string;
  help: string;
  step: number;
  format: (value: number) => string;
}

const COMPRESSION_FIELDS: CompressionField[] = [
  {
    key: 'threshold',
    label: '임계값 (Threshold)',
    help: '이 값보다 큰 소리를 압축합니다.',
    step: 1,
    format: (value) => `${Math.round(value)} dB`,
  },
  {
    key: 'headRoom',
    label: '압축 강도 (Headroom)',
    help: '낮을수록 더 세게 압축합니다. 웹 오디오에서는 비율 = 1 + 10 ÷ Headroom(최대 20:1)으로 변환합니다.',
    step: 0.1,
    format: (value) => `${value.toFixed(1)} dB · ${headroomToRatio(value)}:1`,
  },
  {
    key: 'makeupGain',
    label: '메이크업 게인',
    help: '압축 후 전체 소리에 더하는 게인 — 조용한 소리를 실제로 키우는 값입니다.',
    step: 0.5,
    format: (value) => formatDb(value),
  },
  {
    key: 'attackTime',
    label: '어택 타임',
    help: '압축이 걸리기 시작하는 속도.',
    step: 0.001,
    format: (value) => `${value.toFixed(3)} s`,
  },
  {
    key: 'releaseTime',
    label: '릴리즈 타임',
    help: '압축이 풀리는 속도. 웹 오디오 컴프레서의 한계로 최대 1초까지 설정할 수 있습니다.',
    step: 0.01,
    format: (value) => `${value.toFixed(2)} s`,
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="eq-section">
      <h3 className="eq-heading">{title}</h3>
      <div className="eq-card">{children}</div>
    </section>
  );
}

interface LabeledSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueText: string;
  help?: string;
  ariaLabel?: string;
  onChange: (value: number) => void;
}

function LabeledSlider({ label, value, min, max, step, valueText, help, ariaLabel, onChange }: LabeledSliderProps) {
  const percent = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return (
    <div className="eq-slider">
      <div className="eq-slider-head">
        <span className="eq-slider-label">{label}</span>
        <span className="eq-slider-value">{valueText}</span>
      </div>
      <input
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel ?? label}
        aria-valuetext={valueText}
        style={{ '--fill': `${percent}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      {help && <p className="eq-slider-help">{help}</p>}
    </div>
  );
}

/**
 * R17/R20/R21/R22/R29 equalizer sheet.
 * For video playback (`appliesFullEQ === false`) only the master gain section
 * is shown; band gains, presets and compression stay audio-only.
 */
export function EqualizerSheet() {
  const setEqualizerOpen = useUiStore((state) => state.setEqualizerOpen);
  const isVideo = usePlaybackStore((state) => state.currentItem?.mediaKind === 'video');
  const appliesFullEQ = !isVideo;

  const gains = useEffectsStore((state) => state.gains);
  const presetId = useEffectsStore((state) => state.presetId);
  const compressionEnabled = useEffectsStore((state) => state.compressionEnabled);
  const compression = useEffectsStore((state) => state.compression);
  const masterGain = useEffectsStore((state) => state.masterGain);
  const savedPresets = useEffectsStore((state) => state.savedPresets);
  const activeSlot = useEffectsStore((state) => findActiveSavedSlot(state));

  const selectBuiltInPreset = useEffectsStore((state) => state.selectBuiltInPreset);
  const setBandGain = useEffectsStore((state) => state.setBandGain);
  const setCompressionEnabled = useEffectsStore((state) => state.setCompressionEnabled);
  const setCompressionField = useEffectsStore((state) => state.setCompressionField);
  const resetCompression = useEffectsStore((state) => state.resetCompression);
  const setMasterGain = useEffectsStore((state) => state.setMasterGain);
  const resetToFlat = useEffectsStore((state) => state.resetToFlat);
  const saveCurrentToSlot = useEffectsStore((state) => state.saveCurrentToSlot);
  const loadSlot = useEffectsStore((state) => state.loadSlot);
  const deleteSlot = useEffectsStore((state) => state.deleteSlot);

  const [slotPickerOpen, setSlotPickerOpen] = useState(false);
  const [nameSlot, setNameSlot] = useState<number | null>(null);

  const close = () => setEqualizerOpen(false);

  return (
    <>
      <Sheet
        title="이퀄라이저"
        onClose={close}
        className="sheet-tall"
        headerRight={
          <button type="button" className="text-btn strong" onClick={close}>
            완료
          </button>
        }
      >
        {!appliesFullEQ && (
          <p className="eq-notice">
            동영상 재생에는 마스터 게인(감쇠)만 적용됩니다. EQ 밴드·프리셋·컴프레션은 오디오 전용입니다.
          </p>
        )}

        {appliesFullEQ && (
          <>
            <Section title="프리셋">
              <div className="eq-rows" role="radiogroup" aria-label="EQ 프리셋">
                {PRESET_IDS.map((id) => {
                  const active = presetId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="eq-row eq-row-button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => selectBuiltInPreset(id)}
                    >
                      <span className="eq-row-label">{PRESET_NAMES[id]}</span>
                      {active && <Icon name="check" size={19} className="eq-check" />}
                    </button>
                  );
                })}
                {presetId === 'custom' && (
                  <div className="eq-row eq-row-current">
                    <span className="eq-row-label muted">{PRESET_NAMES.custom}</span>
                    <Icon name="check" size={19} className="eq-check" />
                  </div>
                )}
              </div>
            </Section>

            <Section title="사용자 프리셋">
              <div className="eq-rows">
                {Array.from({ length: SAVED_PRESET_SLOTS }, (_, slot) => {
                  const preset = savedPresets[slot] ?? null;
                  if (!preset) {
                    return (
                      <div key={slot} className="eq-row eq-row-empty">
                        <span className="eq-row-label muted">빈 슬롯 {slot + 1}</span>
                      </div>
                    );
                  }
                  const active = activeSlot === slot;
                  return (
                    <div key={slot} className="eq-row eq-row-slot">
                      <button
                        type="button"
                        className="eq-slot-load"
                        onClick={() => loadSlot(slot)}
                        aria-pressed={active}
                        aria-label={`${preset.name} 불러오기`}
                      >
                        <span className="eq-row-label">{preset.name}</span>
                        {active && <Icon name="check" size={19} className="eq-check" />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn eq-slot-delete"
                        onClick={() => deleteSlot(slot)}
                        aria-label={`${preset.name} 삭제`}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </div>
                  );
                })}
              </div>
              <button type="button" className="eq-button" onClick={() => setSlotPickerOpen(true)}>
                현재 설정 저장
              </button>
            </Section>

            <Section title="다이내믹 컴프레션">
              <label className="eq-toggle">
                <span className="eq-row-label">컴프레션 사용</span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={compressionEnabled}
                  onChange={(event) => setCompressionEnabled(event.currentTarget.checked)}
                  aria-label="컴프레션 사용"
                />
              </label>
              <p className="eq-note">
                조용한 소리(대사 등)를 자동으로 키우고 큰 소리는 눌러서, 소음 환경에서도 잘 들리게 합니다. EQ 프리셋과
                독립적으로 켜고 끌 수 있습니다. ‘음성 강조’ 프리셋을 고르면 기본으로 켜집니다.
              </p>
              {compressionEnabled && (
                <div className="eq-sliders">
                  {COMPRESSION_FIELDS.map((field) => {
                    const [min, max] = COMPRESSION_RANGES[field.key];
                    const value = compression[field.key];
                    return (
                      <LabeledSlider
                        key={field.key}
                        label={field.label}
                        help={field.help}
                        value={value}
                        min={min}
                        max={max}
                        step={field.step}
                        valueText={field.format(value)}
                        ariaLabel={`${field.label} 슬라이더`}
                        onChange={(next) => setCompressionField(field.key, next)}
                      />
                    );
                  })}
                  <button type="button" className="eq-button" onClick={resetCompression}>
                    컴프레션 기본값으로 초기화
                  </button>
                  <p className="eq-note">
                    웹 오디오의 컴프레서로 동작합니다. 기본값: 임계값 {DEFAULT_COMPRESSION.threshold} dB · 압축 강도{' '}
                    {DEFAULT_COMPRESSION.headRoom} dB · 메이크업 {DEFAULT_COMPRESSION.makeupGain} dB · 어택{' '}
                    {DEFAULT_COMPRESSION.attackTime} s · 릴리즈 {DEFAULT_COMPRESSION.releaseTime} s. Core Audio의
                    확장(Expansion) 파라미터는 웹 오디오에 대응 기능이 없어 제외했습니다.
                  </p>
                </div>
              )}
            </Section>

            <Section title="밴드별 조절 (dB)">
              <div className="eq-sliders">
                {EQ_LABELS.map((label, index) => {
                  const gain = gains[index] ?? 0;
                  return (
                    <LabeledSlider
                      key={label}
                      label={label}
                      value={gain}
                      min={EQ_GAIN_MIN}
                      max={EQ_GAIN_MAX}
                      step={1}
                      valueText={formatDb(gain)}
                      ariaLabel={`${label} 게인`}
                      onChange={(value) => setBandGain(index, value)}
                    />
                  );
                })}
              </div>
            </Section>
          </>
        )}

        <Section title="전체 게인 (dB)">
          <div className="eq-sliders">
            <LabeledSlider
              label="마스터 게인"
              value={masterGain}
              min={MASTER_GAIN_MIN}
              max={MASTER_GAIN_MAX}
              step={1}
              valueText={formatDb(masterGain)}
              ariaLabel="마스터 게인"
              help={
                appliesFullEQ
                  ? 'EQ·컴프레션 적용 후 전체 출력 크기를 감쇠합니다. 0 dB가 원음 크기이며 밴드 게인과 독립적입니다.'
                  : '영상 전체 출력 크기를 감쇠합니다. 0 dB가 원음 크기입니다.'
              }
              onChange={(value) => setMasterGain(value)}
            />
          </div>
          <button type="button" className="eq-button" onClick={() => setMasterGain(0)}>
            마스터 게인 0 dB로 초기화
          </button>
        </Section>

        {appliesFullEQ && (
          <div className="eq-footer">
            <button type="button" className="eq-button destructive" onClick={resetToFlat}>
              Flat으로 초기화
            </button>
            <p className="eq-note">
              ‘Flat으로 초기화’는 밴드 게인을 모두 0 dB로, 마스터 게인을 0 dB로 되돌리고 컴프레션을 끕니다.
            </p>
          </div>
        )}
      </Sheet>

      {slotPickerOpen && (
        <Sheet title="저장할 슬롯 선택" onClose={() => setSlotPickerOpen(false)}>
          <div className="menu-list">
            {Array.from({ length: SAVED_PRESET_SLOTS }, (_, slot) => {
              const preset = savedPresets[slot] ?? null;
              return (
                <button
                  key={slot}
                  type="button"
                  className="menu-row"
                  onClick={() => {
                    setSlotPickerOpen(false);
                    setNameSlot(slot);
                  }}
                >
                  <span className="menu-row-title">
                    {preset ? `슬롯 ${slot + 1} 덮어쓰기 — ${preset.name}` : `슬롯 ${slot + 1} (비어 있음)`}
                  </span>
                </button>
              );
            })}
          </div>
        </Sheet>
      )}

      {nameSlot !== null && (
        <PromptDialog
          title="프리셋 이름"
          initialValue={savedPresets[nameSlot]?.name ?? ''}
          placeholder={`프리셋 ${nameSlot + 1}`}
          onCancel={() => setNameSlot(null)}
          onConfirm={(value) => {
            const slot = nameSlot;
            saveCurrentToSlot(slot, value.trim() || `프리셋 ${slot + 1}`);
            setNameSlot(null);
          }}
        />
      )}
    </>
  );
}
