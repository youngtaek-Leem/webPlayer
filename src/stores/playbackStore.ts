import { create } from 'zustand';
import type { MediaItem } from '../types';
import type { RepeatMode } from '../playback/queue';

export interface PlaybackSnapshot {
  currentItem: MediaItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  repeat: RepeatMode;
  shuffle: boolean;
  rate: number;
  /** R26: temporary 2x while holding in fullscreen. */
  tempDoubleSpeed: boolean;
  /** R27: fullscreen live-scrubbing in progress. */
  scrubbing: boolean;
  /** True right after a play() call was rejected by the autoplay policy. */
  autoplayBlocked: boolean;
  error: string | null;
}

export const initialPlaybackSnapshot: PlaybackSnapshot = {
  currentItem: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  repeat: 'off',
  shuffle: false,
  rate: 1,
  tempDoubleSpeed: false,
  scrubbing: false,
  autoplayBlocked: false,
  error: null,
};

interface PlaybackStore extends PlaybackSnapshot {
  patch: (partial: Partial<PlaybackSnapshot>) => void;
  reset: () => void;
}

export const usePlaybackStore = create<PlaybackStore>()((set) => ({
  ...initialPlaybackSnapshot,
  patch: (partial) => set(partial),
  reset: () => set(initialPlaybackSnapshot),
}));
