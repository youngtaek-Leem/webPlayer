import type { PointerEvent as ReactPointerEvent } from 'react';
import type { MediaItem } from '../types';
import { formatDuration } from '../utils/format';
import { Artwork } from './Artwork';
import { Icon } from './icons';

export interface DragHandleProps {
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}

interface SongRowProps {
  item: MediaItem;
  isCurrent: boolean;
  isFavorite: boolean;
  editing: boolean;
  dragging: boolean;
  onPlay: (item: MediaItem) => void;
  onToggleFavorite: (id: string) => void;
  onOpenMenu: (id: string) => void;
  dragHandle?: DragHandleProps;
}

export function SongRow({
  item,
  isCurrent,
  isFavorite,
  editing,
  dragging,
  onPlay,
  onToggleFavorite,
  onOpenMenu,
  dragHandle,
}: SongRowProps) {
  const subtitle = item.artist;
  return (
    <div
      className={`song-row${isCurrent ? ' current' : ''}${dragging ? ' dragging' : ''}${editing ? ' editing' : ''}`}
      data-row-id={item.id}
      role="listitem"
    >
      <button
        type="button"
        className="row-main"
        onClick={() => {
          if (!editing) onPlay(item);
        }}
        aria-disabled={editing || undefined}
        aria-label={`${item.title}${subtitle ? ` — ${subtitle}` : ''}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        <Artwork artworkUrl={item.artworkUrl} mediaKind={item.mediaKind} size="sm" />
        <span className="row-text">
          <span className="row-title-line">
            {isFavorite && <Icon name="star" size={12} filled className="row-fav" />}
            {item.mediaKind === 'video' && <Icon name="film" size={13} className="row-kind" />}
            <span className="row-title">{item.title}</span>
          </span>
          {subtitle && <span className="row-sub">{subtitle}</span>}
        </span>
        {item.duration != null && item.duration > 0 && (
          <span className="row-duration">{formatDuration(item.duration)}</span>
        )}
      </button>

      {editing ? (
        <button
          type="button"
          className="row-handle"
          aria-label={`${item.title} 순서 변경 손잡이`}
          {...dragHandle}
        >
          <Icon name="drag" size={22} />
        </button>
      ) : (
        <>
          <button
            type="button"
            className={`icon-btn row-action${isFavorite ? ' fav-on' : ''}`}
            onClick={() => onToggleFavorite(item.id)}
            aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기'}
            aria-pressed={isFavorite}
          >
            <Icon name="star" size={18} filled={isFavorite} />
          </button>
          <button
            type="button"
            className="icon-btn row-action row-more"
            onClick={() => onOpenMenu(item.id)}
            aria-label={`${item.title} 더보기`}
          >
            <Icon name="ellipsis" size={20} />
          </button>
        </>
      )}
    </div>
  );
}
