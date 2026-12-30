import { useEffect, useRef, useState } from 'react';
import { effectsStatusLine } from '../audio/effectsMath';
import { excludeItem } from '../library/libraryController';
import { playbackEngine } from '../playback/engine';
import {
  nextRepeatMode,
  PLAYBACK_RATES,
  SEEK_BACKWARD_SECONDS,
  SEEK_FORWARD_SECONDS,
  type RepeatMode,
} from '../playback/queue';
import { useEffectsStore } from '../stores/effectsStore';
import { useLibraryStore } from '../stores/libraryStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useUiStore } from '../stores/uiStore';
import type { MediaItem } from '../types';
import { formatAudioInfo, formatDuration, formatRate } from '../utils/format';
import { Artwork } from './Artwork';
import { Icon } from './icons';
import { RangeSlider } from './RangeSlider';
import { ConfirmDialog, Sheet } from './Sheet';

const REPEAT_LABELS: Record<RepeatMode, string> = {
  off: '반복 꺼짐',
  all: '전체 반복',
  one: '한 곡 반복',
};

interface SpeedMenuProps {
  /** `overlay` = white capsule over video (iOS overlay style), `plain` = toolbar text button. */
  variant?: 'plain' | 'overlay';
  /** Called whenever the menu is opened or a speed is chosen (resets fullscreen auto-hide). */
  onInteract?: () => void;
}

/** R25: shared 0.5×–2× playback speed menu for audio and video. */
export function SpeedMenu({ variant = 'plain', onInteract }: SpeedMenuProps) {
  const rate = usePlaybackStore((state) => state.rate);
  const [open, setOpen] = useState(false);
  const openMenu = () => {
    setOpen(true);
    onInteract?.();
  };
  return (
    <>
      <button
        type="button"
        className={`speed-btn speed-btn-${variant}`}
        onClick={openMenu}
        aria-label={`재생 속도 ${formatRate(rate)}`}
      >
        {formatRate(rate)}
      </button>
      {open && (
        <Sheet title="재생 속도" onClose={() => setOpen(false)}>
          <div className="menu-list" role="menu" aria-label="재생 속도">
            {PLAYBACK_RATES.map((option) => {
              const active = Math.abs(option - rate) < 1e-6;
              return (
                <button
                  key={option}
                  type="button"
                  className="menu-row"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    playbackEngine.setRate(option);
                    setOpen(false);
                    onInteract?.();
                  }}
                >
                  <span className="menu-row-title">{formatRate(option)}</span>
                  {active && (
                    <span className="menu-row-check">
                      <Icon name="check" size={20} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Full-screen now-playing view (R11/R16/R17/R18/R21/R23/R24/R25/R29). */
export function NowPlayingScreen() {
  const item = usePlaybackStore((state) => state.currentItem);
  const isPlaying = usePlaybackStore((state) => state.isPlaying);
  const currentTime = usePlaybackStore((state) => state.currentTime);
  const duration = usePlaybackStore((state) => state.duration);
  const repeat = usePlaybackStore((state) => state.repeat);
  const shuffle = usePlaybackStore((state) => state.shuffle);
  const error = usePlaybackStore((state) => state.error);
  const autoplayBlocked = usePlaybackStore((state) => state.autoplayBlocked);

  const isVideo = item?.mediaKind === 'video';
  const statusLine = useEffectsStore((state) => effectsStatusLine(state, isVideo));
  const isFavorite = useLibraryStore((state) => (item ? state.favorites.includes(item.id) : false));
  const toggleFavorite = useLibraryStore((state) => state.toggleFavorite);
  const setNowPlayingOpen = useUiStore((state) => state.setNowPlayingOpen);
  const setEqualizerOpen = useUiStore((state) => state.setEqualizerOpen);
  const setFullscreenOpen = useUiStore((state) => state.setFullscreenOpen);
  const fullscreenOpen = useUiStore((state) => state.fullscreenOpen);

  const [excludeTarget, setExcludeTarget] = useState<MediaItem | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);

  // Nothing left to show (item excluded / folder cleared) → close the overlay.
  useEffect(() => {
    if (!item) setNowPlayingOpen(false);
  }, [item, setNowPlayingOpen]);

  // The engine owns one <video> element; move it into the now-playing artwork
  // slot while this screen is on top (fullscreen takes it over when open).
  useEffect(() => {
    const container = videoContainerRef.current;
    if (!isVideo || !item || !container || fullscreenOpen) return;
    playbackEngine.attachVideo(container);
    return () => {
      playbackEngine.detachVideo(container);
    };
  }, [isVideo, item, fullscreenOpen]);

  const maxDuration = Math.max(duration, 1);
  const clampedTime = Math.min(Math.max(currentTime, 0), maxDuration);
  const shownTime = preview ?? clampedTime;
  const audioInfo = item && item.mediaKind === 'audio' ? formatAudioInfo(item) : '';

  return (
    <div className="now-playing" role="dialog" aria-modal="true" aria-label="재생 중">
      <div className="np-top">
        <button
          type="button"
          className="icon-btn np-close"
          onClick={() => setNowPlayingOpen(false)}
          aria-label="재생 화면 닫기"
        >
          <Icon name="chevronDown" size={26} />
        </button>
        <span className="np-top-title">재생 중</span>
        <div className="np-top-actions">
          {!isVideo && <SpeedMenu />}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setEqualizerOpen(true)}
            aria-label="이퀄라이저"
          >
            <Icon name="sliders" size={23} />
          </button>
        </div>
      </div>

      <div className="np-body">
        {isVideo && item ? (
          <div className="np-artwork np-video-wrap">
            <div className="np-video" ref={videoContainerRef} />
            <button
              type="button"
              className="np-video-tap"
              onClick={() => void playbackEngine.togglePlayPause()}
              aria-label={isPlaying ? '일시정지' : '재생'}
            />
            <div className="np-video-actions">
              <SpeedMenu variant="overlay" />
              <button
                type="button"
                className="np-fs-btn"
                onClick={() => setFullscreenOpen(true)}
                aria-label="전체화면"
              >
                <Icon name="fullscreen" size={18} />
              </button>
            </div>
          </div>
        ) : (
          <div className="np-artwork">
            <Artwork artworkUrl={item?.artworkUrl} mediaKind={item?.mediaKind} size="lg" />
          </div>
        )}

        <div className="np-meta">
          <h2 className="np-title">{item?.title ?? '재생 중인 항목 없음'}</h2>
          {item?.artist && <p className="np-artist">{item.artist}</p>}
          {audioInfo && <p className="np-info">{audioInfo}</p>}
          {item && <p className="np-info">{statusLine}</p>}
          {autoplayBlocked && (
            <p className="np-hint">브라우저가 자동 재생을 막았습니다. 재생 버튼을 눌러 이어서 들어보세요.</p>
          )}
          {error && (
            <p className="np-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="np-seek">
          <RangeSlider
            value={clampedTime}
            min={0}
            max={maxDuration}
            step={0.1}
            ariaLabel="재생 위치"
            onPreview={setPreview}
            onCommit={(value) => playbackEngine.seekTo(value)}
          />
          <div className="np-times">
            <span>{formatDuration(shownTime)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>

        <div className="np-controls">
          <button
            type="button"
            className="icon-btn np-ctl"
            onClick={() => playbackEngine.seekBy(-SEEK_BACKWARD_SECONDS)}
            aria-label="30초 뒤로"
          >
            <Icon name="backward30" size={29} />
          </button>
          <button
            type="button"
            className="icon-btn np-ctl"
            onClick={() => void playbackEngine.previous()}
            aria-label="이전 항목"
          >
            <Icon name="prev" size={30} />
          </button>
          <button
            type="button"
            className={`np-play${isPlaying ? '' : ' is-paused'}`}
            onClick={() => void playbackEngine.togglePlayPause()}
            aria-label={isPlaying ? '일시정지' : '재생'}
          >
            <Icon name={isPlaying ? 'pause' : 'play'} size={36} />
          </button>
          <button
            type="button"
            className="icon-btn np-ctl"
            onClick={() => void playbackEngine.next(true)}
            aria-label="다음 항목"
          >
            <Icon name="next" size={30} />
          </button>
          <button
            type="button"
            className="icon-btn np-ctl"
            onClick={() => playbackEngine.seekBy(SEEK_FORWARD_SECONDS)}
            aria-label="10초 앞으로"
          >
            <Icon name="forward10" size={29} />
          </button>
        </div>

        <div className="np-secondary">
          <button
            type="button"
            className={`np-sec${shuffle ? ' active' : ''}`}
            onClick={() => playbackEngine.setShuffle(!shuffle)}
            aria-pressed={shuffle}
            aria-label={`랜덤 재생: ${shuffle ? '켜짐' : '꺼짐'}`}
          >
            <Icon name="shuffle" size={22} />
          </button>
          <button
            type="button"
            className={`np-sec${isFavorite ? ' fav-on' : ''}`}
            onClick={() => item && toggleFavorite(item.id)}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기'}
          >
            <Icon name="star" size={22} filled={isFavorite} />
          </button>
          <button
            type="button"
            className="np-sec danger"
            onClick={() => item && setExcludeTarget(item)}
            aria-label="목록에서 제외"
          >
            <Icon name="trash" size={22} />
          </button>
          <button
            type="button"
            className={`np-sec${repeat !== 'off' ? ' active' : ''}`}
            onClick={() => playbackEngine.setRepeat(nextRepeatMode(repeat))}
            aria-pressed={repeat !== 'off'}
            aria-label={`반복 모드: ${REPEAT_LABELS[repeat]}`}
          >
            <Icon name={repeat === 'one' ? 'repeat1' : 'repeat'} size={22} />
          </button>
        </div>
      </div>

      {excludeTarget && (
        <ConfirmDialog
          title={`'${excludeTarget.title}' 항목을 목록에서 제외할까요?`}
          message="브라우저는 기기에서 파일을 삭제할 수 없습니다. 대신 이 항목을 목록에서 숨기고 기억해 두어, 같은 폴더를 다시 선택해도 표시하지 않습니다. 폴더 메뉴의 ‘제외한 항목 되돌리기’로 복원할 수 있습니다."
          confirmLabel="제외"
          destructive
          onCancel={() => setExcludeTarget(null)}
          onConfirm={() => {
            const target = excludeTarget;
            setExcludeTarget(null);
            void excludeItem(target.id);
          }}
        />
      )}
    </div>
  );
}
