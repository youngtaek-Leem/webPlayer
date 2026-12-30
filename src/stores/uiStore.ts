import { create } from 'zustand';

interface UiState {
  nowPlayingOpen: boolean;
  equalizerOpen: boolean;
  fullscreenOpen: boolean;
  /** Hint banner shown while the OS file picker is open for a recent folder / pending item. */
  folderHint: string | null;
  setNowPlayingOpen: (open: boolean) => void;
  setEqualizerOpen: (open: boolean) => void;
  setFullscreenOpen: (open: boolean) => void;
  setFolderHint: (hint: string | null) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  nowPlayingOpen: false,
  equalizerOpen: false,
  fullscreenOpen: false,
  folderHint: null,
  setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
  setEqualizerOpen: (open) => set({ equalizerOpen: open }),
  setFullscreenOpen: (open) => set({ fullscreenOpen: open }),
  setFolderHint: (hint) => set({ folderHint: hint }),
}));
