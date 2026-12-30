import { describe, expect, it } from 'vitest';
import {
  clampRate,
  clampTime,
  effectiveRate,
  isRestartCurrent,
  manualNextIndex,
  naturalOrder,
  nextIndex,
  nextRepeatMode,
  PLAYBACK_RATES,
  prevIndex,
  SEEK_END_EPSILON_SECONDS,
  seekTarget,
  shouldResumeFromSaved,
  shuffleOrder,
  type RepeatMode,
} from '../src/playback/queue';

/** Deterministic RNG (mulberry32) so shuffle tests are reproducible. */
function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('repeat mode cycle (R6/R7)', () => {
  it('cycles off → all → one → off', () => {
    expect(nextRepeatMode('off')).toBe('all');
    expect(nextRepeatMode('all')).toBe('one');
    expect(nextRepeatMode('one')).toBe('off');
  });
});

describe('playback rate (R25)', () => {
  it('offers the seven iOS speed steps from 0.5× to 2×', () => {
    expect([...PLAYBACK_RATES]).toEqual([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
  });

  it('clamps out-of-range and non-finite rates', () => {
    expect(clampRate(0.1)).toBe(0.5);
    expect(clampRate(4)).toBe(2);
    expect(clampRate(Number.NaN)).toBe(1);
    expect(clampRate(1.25)).toBe(1.25);
  });

  it('temporary double speed always uses 2× and restores the selected rate', () => {
    expect(effectiveRate(1.5, false)).toBe(1.5);
    expect(effectiveRate(1.5, true)).toBe(2);
    expect(effectiveRate(0.5, true)).toBe(2);
    expect(effectiveRate(2, false)).toBe(2);
  });
});

describe('queue order helpers', () => {
  it('shuffleOrder keeps the current item first and returns a permutation', () => {
    const queue = ['a', 'b', 'c', 'd', 'e'];
    const order = shuffleOrder(queue, 'c', seededRng(7));
    expect(order[0]).toBe('c');
    expect([...order].sort()).toEqual([...queue].sort());
    expect(queue).toEqual(['a', 'b', 'c', 'd', 'e']); // input untouched
  });

  it('shuffleOrder works without a current item and actually shuffles with a real rng', () => {
    const queue = Array.from({ length: 20 }, (_, i) => `id-${i}`);
    const order = shuffleOrder(queue, null, seededRng(42));
    expect([...order].sort()).toEqual([...queue].sort());
    expect(order).not.toEqual(queue);
  });

  it('naturalOrder returns a copy', () => {
    const queue = ['a', 'b'];
    const order = naturalOrder(queue);
    expect(order).toEqual(queue);
    expect(order).not.toBe(queue);
  });
});

describe('next / previous index rules (R4/R6/R7)', () => {
  it('nextIndex advances and stops at the end unless repeat-all', () => {
    expect(nextIndex(0, 3, 'off')).toBe(1);
    expect(nextIndex(2, 3, 'off')).toBeNull();
    expect(nextIndex(2, 3, 'all')).toBe(0);
    expect(nextIndex(0, 1, 'off')).toBeNull();
    expect(nextIndex(0, 1, 'all')).toBe(0);
    expect(nextIndex(0, 0, 'all')).toBeNull();
    expect(nextIndex(-1, 3, 'all')).toBeNull();
  });

  it('manual next treats repeat-one like repeat-off so it can skip to the following item', () => {
    expect(manualNextIndex(0, 3, 'one')).toBe(1);
    expect(manualNextIndex(2, 3, 'one')).toBeNull();
    expect(manualNextIndex(2, 3, 'all')).toBe(0);
    expect(manualNextIndex(0, 3, 'off')).toBe(1);
  });

  it('prevIndex moves back, wraps only with repeat-all, and returns the same index otherwise', () => {
    expect(prevIndex(2, 3, 'off')).toBe(1);
    expect(prevIndex(0, 3, 'off')).toBe(0);
    expect(prevIndex(0, 3, 'one')).toBe(0);
    expect(prevIndex(0, 3, 'all')).toBe(2);
    expect(prevIndex(0, 1, 'all')).toBe(0);
    expect(prevIndex(0, 0, 'all')).toBe(0);
  });

  it('the 3-second rule restarts the current item after more than 3 seconds', () => {
    expect(isRestartCurrent(0)).toBe(false);
    expect(isRestartCurrent(3)).toBe(false);
    expect(isRestartCurrent(3.01)).toBe(true);
    expect(isRestartCurrent(Number.NaN)).toBe(false);
  });
});

describe('R14 resume position rules', () => {
  it('ignores positions of 3 seconds or less', () => {
    expect(shouldResumeFromSaved(undefined, 120)).toBe(0);
    expect(shouldResumeFromSaved(0, 120)).toBe(0);
    expect(shouldResumeFromSaved(3, 120)).toBe(0);
    expect(shouldResumeFromSaved(3.1, 120)).toBe(3.1);
  });

  it('clamps a position near the end to one second before the end', () => {
    expect(shouldResumeFromSaved(119.5, 120)).toBe(119);
    expect(shouldResumeFromSaved(200, 120)).toBe(119);
    expect(shouldResumeFromSaved(50, undefined)).toBe(50);
    expect(shouldResumeFromSaved(50, 0)).toBe(50);
  });

  it('ignores non-finite saved values', () => {
    expect(shouldResumeFromSaved(Number.NaN, 100)).toBe(0);
    expect(shouldResumeFromSaved(Number.POSITIVE_INFINITY, 100)).toBe(0);
  });
});

describe('seek helpers (R5)', () => {
  it('clamps seek targets into [0, duration]', () => {
    expect(clampTime(-5, 60)).toBe(0);
    expect(clampTime(61, 60)).toBe(60);
    expect(clampTime(Number.NaN, 60)).toBe(0);
    expect(clampTime(5, 0)).toBe(5);
  });

  it('seekBy moves ±30/+10 seconds within bounds, stopping just short of the end', () => {
    expect(seekTarget(40, -30, 100)).toBe(10);
    expect(seekTarget(10, -30, 100)).toBe(0);
    // WebKit fires `ended` when a seek lands exactly on the duration; relative
    // jumps therefore cap at duration − 0.05 s instead of skipping the track.
    expect(seekTarget(95, 10, 100)).toBe(100 - SEEK_END_EPSILON_SECONDS);
    expect(seekTarget(99.99, 10, 100)).toBe(100 - SEEK_END_EPSILON_SECONDS);
    expect(seekTarget(Number.NaN, 10, 100)).toBe(10);
    // Without a known duration nothing is capped.
    expect(seekTarget(95, 10, Number.NaN)).toBe(105);
  });
});

describe('repeat type sanity', () => {
  it('contains the three documented modes', () => {
    const modes: RepeatMode[] = ['off', 'all', 'one'];
    expect(modes.map(nextRepeatMode)).toEqual(['all', 'one', 'off']);
  });
});
