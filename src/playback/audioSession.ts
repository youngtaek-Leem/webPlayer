/**
 * iOS Safari classifies pages that only render Web Audio as "ambient", which
 * is silenced by the Ring/Silent switch and suspended when the screen locks.
 * Declaring the playback audio session (Safari 16.4+) lets the Web Audio chain
 * keep playing in the background like a native music app (R12W).
 */
export interface AudioSessionLike {
  type: string;
}

export interface NavigatorWithAudioSession {
  audioSession?: AudioSessionLike;
}

export function enableBackgroundAudio(
  target: unknown = typeof navigator === 'undefined' ? undefined : navigator,
): boolean {
  try {
    const nav = target as NavigatorWithAudioSession | undefined;
    if (!nav || typeof nav !== 'object' || !nav.audioSession) return false;
    if (nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
    return nav.audioSession.type === 'playback';
  } catch {
    return false;
  }
}
