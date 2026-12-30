/** Pure playback queue / seek rules (R4–R8, R14, R25). */

export type RepeatMode = 'off' | 'one' | 'all';

export const REPEAT_CYCLE: RepeatMode[] = ['off', 'all', 'one'];
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;
export const RESTART_THRESHOLD_SECONDS = 3;
/** R14: saved positions at or below this many seconds are not worth resuming. */
export const RESUME_MIN_SECONDS = 3;
export const SEEK_BACKWARD_SECONDS = 30;
export const SEEK_FORWARD_SECONDS = 10;

export function nextRepeatMode(mode: RepeatMode): RepeatMode {
  const index = REPEAT_CYCLE.indexOf(mode);
  return REPEAT_CYCLE[(index + 1) % REPEAT_CYCLE.length];
}

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, rate));
}

function shuffleArray<T>(list: T[], rng: () => number): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Shuffled order that keeps the currently playing item first. */
export function shuffleOrder(queue: string[], currentId: string | null, rng: () => number = Math.random): string[] {
  if (currentId && queue.includes(currentId)) {
    const rest = queue.filter((id) => id !== currentId);
    return [currentId, ...shuffleArray(rest, rng)];
  }
  return shuffleArray(queue, rng);
}

export function naturalOrder(queue: string[]): string[] {
  return [...queue];
}

/**
 * Index of the next item when the current one finishes naturally.
 * `repeat: 'one'` is handled by the engine (replay current from 0), so callers
 * pass 'off' or 'all' here. Returns null when playback should stop at the end.
 */
export function nextIndex(index: number, length: number, repeat: RepeatMode): number | null {
  if (length <= 0 || index < 0 || index >= length) return null;
  if (index + 1 < length) return index + 1;
  return repeat === 'all' ? 0 : null;
}

/** Manual "next" button: repeat-one behaves like repeat-off for skipping. */
export function manualNextIndex(index: number, length: number, repeat: RepeatMode): number | null {
  return nextIndex(index, length, repeat === 'one' ? 'off' : repeat);
}

/**
 * Target index for the "previous" button once the 3-second restart rule has
 * been ruled out. Returning the same index means "no previous item exists"
 * (first item with repeat-off), which the engine treats as restart current.
 */
export function prevIndex(index: number, length: number, repeat: RepeatMode): number {
  if (length <= 0) return 0;
  if (index > 0) return index - 1;
  if (repeat === 'all') return length - 1;
  return index;
}

/** R4: pressing previous after 3 seconds restarts the current track first. */
export function isRestartCurrent(currentTime: number): boolean {
  return Number.isFinite(currentTime) && currentTime > RESTART_THRESHOLD_SECONDS;
}

/**
 * R14 (matches the iOS engine): manual selection / previous / next resumes the
 * saved position only when it is more than 3 seconds in, and clamps it to at
 * least one second before the end so the item does not start already finished.
 */
export function shouldResumeFromSaved(saved: number | undefined, duration: number | undefined): number {
  if (saved == null || !Number.isFinite(saved) || saved <= RESUME_MIN_SECONDS) return 0;
  if (duration != null && Number.isFinite(duration) && duration > 0) {
    const latest = Math.max(0, duration - 1);
    return Math.min(saved, latest);
  }
  return saved;
}

export function clampTime(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds)) return 0;
  const max = Number.isFinite(duration) && duration > 0 ? duration : Number.MAX_SAFE_INTEGER;
  return Math.min(max, Math.max(0, seconds));
}

/**
 * Relative jumps (±30/±10 s) stop just short of the end: seeking to the exact
 * duration makes WebKit fire `ended` immediately, which reads as the track
 * being skipped with no feedback. Direct seeks (slider/keyboard, R5W) are not
 * affected and may still land on the end.
 */
export const SEEK_END_EPSILON_SECONDS = 0.05;

export function seekTarget(current: number, delta: number, duration: number): number {
  const base = Number.isFinite(current) ? current : 0;
  const max =
    Number.isFinite(duration) && duration > 0
      ? Math.max(0, duration - SEEK_END_EPSILON_SECONDS)
      : Number.MAX_SAFE_INTEGER;
  return Math.min(max, Math.max(0, base + delta));
}

/** R25/R26: effective playback rate with temporary double speed. */
export function effectiveRate(rate: number, temporaryDouble: boolean): number {
  return temporaryDouble ? 2 : rate;
}
