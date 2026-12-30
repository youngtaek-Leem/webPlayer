import { useEffect } from 'react';
import { initializeLibrary } from './library/libraryController';
import { playbackEngine } from './playback/engine';
import { usePlaybackStore } from './stores/playbackStore';
import { useUiStore } from './stores/uiStore';
import { EqualizerSheet } from './ui/EqualizerSheet';
import { LibraryScreen } from './ui/LibraryScreen';
import { NowPlayingScreen } from './ui/NowPlaying';
import { VideoFullscreen } from './ui/VideoFullscreen';

/**
 * App shell. Overlays are driven by `uiStore` so screens opened from the
 * library, the now-playing view or fullscreen stay in sync:
 *   library (base) → now playing → fullscreen video → sheets → dialogs.
 */
export function App() {
  const nowPlayingOpen = useUiStore((state) => state.nowPlayingOpen);
  const equalizerOpen = useUiStore((state) => state.equalizerOpen);
  const fullscreenOpen = useUiStore((state) => state.fullscreenOpen);
  const setNowPlayingOpen = useUiStore((state) => state.setNowPlayingOpen);
  const setFullscreenOpen = useUiStore((state) => state.setFullscreenOpen);

  const currentItem = usePlaybackStore((state) => state.currentItem);
  const isVideo = currentItem?.mediaKind === 'video';

  useEffect(() => {
    playbackEngine.ensureInitialized();
    void initializeLibrary();
  }, []);

  // The now-playing screen is only meaningful while something is loaded
  // (excluding the current item, clearing the folder and syncLibrary stop it).
  useEffect(() => {
    if (nowPlayingOpen && !currentItem) setNowPlayingOpen(false);
  }, [nowPlayingOpen, currentItem, setNowPlayingOpen]);

  // Fullscreen is video-only; audio playback (or stopping) closes it.
  useEffect(() => {
    if (fullscreenOpen && !isVideo) setFullscreenOpen(false);
  }, [fullscreenOpen, isVideo, setFullscreenOpen]);

  return (
    <div className="app">
      <LibraryScreen />
      {nowPlayingOpen && <NowPlayingScreen />}
      {equalizerOpen && <EqualizerSheet />}
      {fullscreenOpen && isVideo && <VideoFullscreen />}
    </div>
  );
}
