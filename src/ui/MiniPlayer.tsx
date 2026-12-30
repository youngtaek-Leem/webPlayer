import { playbackEngine } from '../playback/engine';
import { usePlaybackStore } from '../stores/playbackStore';
import { Artwork } from './Artwork';
import { Icon } from './icons';

interface MiniPlayerProps {
  onOpen: () => void;
}

/**
 * Docked mini player (R3/R4/R12): opens the now-playing screen on tap, with
 * play/pause and next buttons. When the browser blocked autoplay after the
 * folder was re-picked (R15W), it shows a "탭하여 이어 듣기" hint instead.
 */
export function MiniPlayer({ onOpen }: MiniPlayerProps) {
  const currentItem = usePlaybackStore((state) => state.currentItem);
  const isPlaying = usePlaybackStore((state) => state.isPlaying);
  const currentTime = usePlaybackStore((state) => state.currentTime);
  const duration = usePlaybackStore((state) => state.duration);
  const autoplayBlocked = usePlaybackStore((state) => state.autoplayBlocked);

  if (!currentItem) return null;

  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div className="mini-player" role="region" aria-label="미니 플레이어">
      <div className="mini-progress" aria-hidden="true">
        <div className="mini-progress-fill" style={{ width: `${progress}%` }} />
      </div>
      <button
        type="button"
        className="mini-main"
        onClick={onOpen}
        aria-label={`재생 중: ${currentItem.title}. 전체 재생 화면 열기`}
      >
        <Artwork artworkUrl={currentItem.artworkUrl} mediaKind={currentItem.mediaKind} size="mini" />
        <span className="mini-text">
          <span className="mini-title">
            {currentItem.mediaKind === 'video' && <Icon name="film" size={13} className="mini-kind" />}
            <span className="mini-title-text">{currentItem.title}</span>
          </span>
          {autoplayBlocked ? (
            <span className="mini-hint">탭하여 이어 듣기</span>
          ) : currentItem.artist ? (
            <span className="mini-artist">{currentItem.artist}</span>
          ) : null}
        </span>
      </button>
      <button
        type="button"
        className={`icon-btn mini-btn${autoplayBlocked ? ' mini-btn-attention' : ''}`}
        onClick={() => void playbackEngine.togglePlayPause()}
        aria-label={isPlaying ? '일시정지' : '재생'}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} size={26} />
      </button>
      <button
        type="button"
        className="icon-btn mini-btn"
        onClick={() => void playbackEngine.next(true)}
        aria-label="다음 항목"
      >
        <Icon name="next" size={22} />
      </button>
    </div>
  );
}
