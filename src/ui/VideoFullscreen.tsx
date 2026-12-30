import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { playbackEngine } from '../playback/engine';
import { SEEK_BACKWARD_SECONDS, SEEK_FORWARD_SECONDS } from '../playback/queue';
import { usePlaybackStore } from '../stores/playbackStore';
import { useUiStore } from '../stores/uiStore';
import { formatDuration } from '../utils/format';
import { Icon } from './icons';
import { SpeedMenu } from './NowPlaying';
import { RangeSlider } from './RangeSlider';

/** R26: holding this long on the video switches to temporary 2× speed. */
const HOLD_MS = 250;
/** R24: controls auto-hide this long after the last interaction. */
const AUTO_HIDE_MS = 3000;

/**
 * R24–R27 fullscreen video overlay.
 *
 * iPhone Safari has no element fullscreen API for arbitrary elements, so
 * fullscreen is a fixed overlay that hosts the engine's single <video>
 * element (playback continues seamlessly, orientation is untouched).
 *
 * - Tap (short touch): shows the controls and restarts the 3 s hide timer.
 * - Hold 250 ms while playing: temporary 2× speed with a "2배속" badge; the
 *   selected speed returns on release. Holding while paused does nothing.
 * - Dragging the slider scrubs live frames (pause → seek → resume if it was
 *   playing) and suppresses the auto-hide timer while held.
 */
export function VideoFullscreen() {
  const item = usePlaybackStore((state) => state.currentItem);
  const isPlaying = usePlaybackStore((state) => state.isPlaying);
  const currentTime = usePlaybackStore((state) => state.currentTime);
  const duration = usePlaybackStore((state) => state.duration);
  const rate = usePlaybackStore((state) => state.rate);
  const tempDoubleSpeed = usePlaybackStore((state) => state.tempDoubleSpeed);
  const scrubbing = usePlaybackStore((state) => state.scrubbing);
  const setFullscreenOpen = useUiStore((state) => state.setFullscreenOpen);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => setTick((value) => value + 1), []);

  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<{
    active: boolean;
    holding: boolean;
    longPress: boolean;
    holdTimer: number | null;
  }>({
    active: false,
    holding: false,
    longPress: false,
    holdTimer: null,
  });

  // Host the shared <video> element; hand it back when fullscreen closes.
  useEffect(() => {
    const host = videoHostRef.current;
    if (!host) return;
    playbackEngine.attachVideo(host);
    return () => {
      playbackEngine.detachVideo(host);
    };
  }, []);

  // Leaving fullscreen always releases hold-2× and an unfinished scrub.
  useEffect(() => {
    const gesture = gestureRef.current;
    return () => {
      if (gesture.holdTimer != null) window.clearTimeout(gesture.holdTimer);
      gesture.holdTimer = null;
      gesture.active = false;
      gesture.holding = false;
      gesture.longPress = false;
      gesture.holdTimer = null;
      playbackEngine.endTemporaryDoubleSpeed();
      void playbackEngine.endVideoScrubbing();
    };
  }, []);

  // Auto-hide 3 s after the last interaction; never while scrubbing.
  useEffect(() => {
    if (!controlsVisible || scrubbing) return;
    const timer = window.setTimeout(() => setControlsVisible(false), AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [controlsVisible, scrubbing, tick]);

  // Speed changes and play/pause are interactions too.
  useEffect(() => {
    setTick((value) => value + 1);
  }, [isPlaying, rate]);

  const showControlsAndReset = useCallback(() => {
    setControlsVisible(true);
    setTick((value) => value + 1);
  }, []);

  // ------------------------------------------------------------ tap / hold (R26)
  const handleGestureDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const gesture = gestureRef.current;
    gesture.active = true;
    gesture.holding = false;
    gesture.longPress = false;
    if (gesture.holdTimer != null) window.clearTimeout(gesture.holdTimer);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    gesture.holdTimer = window.setTimeout(() => {
      gesture.holdTimer = null;
      if (!gesture.active) return;
      // A hold is never a tap, even when the 2× boost is suppressed (R26W:
      // holding while paused or scrubbing is a no-op, including on release).
      gesture.longPress = true;
      const state = usePlaybackStore.getState();
      if (!state.isPlaying || state.scrubbing || state.tempDoubleSpeed) return;
      gesture.holding = true;
      playbackEngine.beginTemporaryDoubleSpeed();
    }, HOLD_MS);
  };

  const handleGestureEnd = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = gestureRef.current;
    if (!gesture.active) return;
    gesture.active = false;
    if (gesture.holdTimer != null) {
      window.clearTimeout(gesture.holdTimer);
      gesture.holdTimer = null;
    }
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    if (gesture.holding) {
      gesture.holding = false;
      gesture.longPress = false;
      playbackEngine.endTemporaryDoubleSpeed();
      bump();
    } else if (!cancelled && !gesture.longPress) {
      gesture.longPress = false;
      showControlsAndReset();
    } else {
      gesture.longPress = false;
    }
  };

  const close = () => setFullscreenOpen(false);

  const maxDuration = Math.max(duration, 1);
  const clampedTime = Math.min(Math.max(currentTime, 0), maxDuration);

  const handleScrubCommit = (value: number) => {
    if (usePlaybackStore.getState().scrubbing) {
      playbackEngine.scrubVideoTo(value);
      void playbackEngine.endVideoScrubbing();
    } else {
      // Keyboard adjustment without a pointer drag: plain seek (R27W scope).
      playbackEngine.seekTo(value);
    }
    bump();
  };

  return (
    <div
      className={`fs-root${controlsVisible ? ' controls-visible' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="전체화면 동영상"
    >
      <div className="fs-video" ref={videoHostRef} />

      <div
        className="fs-gesture"
        aria-hidden="true"
        onPointerDown={handleGestureDown}
        onPointerUp={(event) => handleGestureEnd(event, false)}
        onPointerCancel={(event) => handleGestureEnd(event, true)}
      />

      {tempDoubleSpeed && (
        <div className="fs-boost" role="status">
          2배속
        </div>
      )}

      {controlsVisible && (
        <div className="fs-controls">
          <div className="fs-top">
            <button type="button" className="fs-btn fs-close" onClick={close} aria-label="전체화면 닫기">
              <Icon name="close" size={22} />
            </button>
            <span className="fs-title">{item?.title ?? ''}</span>
            <SpeedMenu variant="overlay" onInteract={bump} />
          </div>

          <div className="fs-bottom">
            <RangeSlider
              value={clampedTime}
              min={0}
              max={maxDuration}
              step={0.1}
              ariaLabel="동영상 탐색"
              className="slider-light"
              onDragStart={() => {
                playbackEngine.beginVideoScrubbing();
              }}
              onChange={(value) => playbackEngine.scrubVideoTo(value)}
              onCommit={handleScrubCommit}
              onDragEnd={() => bump()}
            />
            <div className="fs-times">
              <span>{formatDuration(clampedTime)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
            <div className="fs-buttons">
              <button
                type="button"
                className="fs-btn"
                onClick={() => {
                  playbackEngine.seekBy(-SEEK_BACKWARD_SECONDS);
                  bump();
                }}
                aria-label="30초 뒤로"
              >
                <Icon name="backward30" size={32} />
              </button>
              <button
                type="button"
                className="fs-btn fs-play"
                onClick={() => {
                  void playbackEngine.togglePlayPause();
                  bump();
                }}
                aria-label={isPlaying ? '일시정지' : '재생'}
              >
                <Icon name={isPlaying ? 'pause' : 'play'} size={34} />
              </button>
              <button
                type="button"
                className="fs-btn"
                onClick={() => {
                  playbackEngine.seekBy(SEEK_FORWARD_SECONDS);
                  bump();
                }}
                aria-label="10초 앞으로"
              >
                <Icon name="forward10" size={32} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
