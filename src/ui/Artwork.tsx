import { useEffect, useState } from 'react';
import type { MediaKind } from '../types';
import { Icon } from './icons';

interface ArtworkProps {
  artworkUrl?: string;
  mediaKind?: MediaKind;
  /** `sm` = 44px row thumb, `mini` = 36px mini player thumb, `lg` = now playing cover. */
  size?: 'sm' | 'mini' | 'lg';
}

/**
 * R16: embedded album art / video thumbnail, or a default music/film icon
 * when the file has no artwork.
 */
export function Artwork({ artworkUrl, mediaKind, size = 'sm' }: ArtworkProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [artworkUrl]);

  const showImage = Boolean(artworkUrl) && !failed;
  return (
    <span className={`artwork artwork-${size}`} data-kind={mediaKind ?? 'none'}>
      {showImage ? (
        <img src={artworkUrl} alt="" draggable={false} decoding="async" onError={() => setFailed(true)} />
      ) : (
        <Icon name={mediaKind === 'video' ? 'film' : 'music'} size={size === 'lg' ? 84 : size === 'mini' ? 18 : 20} />
      )}
    </span>
  );
}
