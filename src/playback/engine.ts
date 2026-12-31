import type { MediaItem } from '../types';
import { getRegisteredFile } from '../platform/fileRegistry';
import { usePlaybackStore } from '../stores/playbackStore';
import { usePositionsStore } from '../stores/positionsStore';
import { useEffectsStore } from '../stores/effectsStore';
import { dbToLinear, EQ_BAND_Q, EQ_FREQUENCIES, headroomToRatio } from '../audio/effectsMath';
import { enableBackgroundAudio } from './audioSession';
import {
  clampRate,
  clampTime,
  effectiveRate,
  isRestartCurrent,
  manualNextIndex,
  naturalOrder,
  nextIndex,
  prevIndex,
  seekTarget,
  shouldResumeFromSaved,
  shuffleOrder,
  SEEK_BACKWARD_SECONDS,
  SEEK_FORWARD_SECONDS,
  type RepeatMode,
} from './queue';

interface AudioChain {
  source: MediaElementAudioSourceNode;
  bands: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  makeup: GainNode;
  master: GainNode;
}

interface VideoChain {
  source: MediaElementAudioSourceNode;
  master: GainNode;
}

type MediaElementWithPitch = HTMLMediaElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean };

const METADATA_TIMEOUT_MS = 15000;
const TICK_INTERVAL_MS = 250;

/**
 * Playback engine for the web build (R3–R8, R14, R17, R20, R23–R27, R29).
 *
 * - One <audio> and one <video> element live in a hidden holder and are routed
 *   through Web Audio (audio: 10-band EQ -> compressor -> makeup -> master;
 *   video: master gain only).
 * - The queue is captured from the displayed list when a row is tapped (R19).
 * - Manual track changes resume saved positions; natural auto-advance always
 *   starts from 0 (R14, 2026-08-26 rule).
 */
export class PlaybackEngine {
  private audioEl: HTMLAudioElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private holder: HTMLDivElement | null = null;
  private ctx: AudioContext | null = null;
  private audioChain: AudioChain | null = null;
  private videoChain: VideoChain | null = null;
  private graphFailed = false;
  private initialized = false;
  private unsubscribeEffects: (() => void) | null = null;
  private tickTimer: number | null = null;
  private tickCount = 0;

  private queue: MediaItem[] = [];
  private order: string[] = [];
  private index = 0;
  private current: MediaItem | null = null;
  private currentUrl: string | null = null;
  private loadedId: string | null = null;
  private loadToken = 0;
  private tempDouble = false;
  private scrubbing = false;
  private scrubResume = false;
  private endedForCurrent = false;
  private mediaSessionHandlersBound = false;
  /** Set when iOS could leave the audio output silent until a suspend→resume cycle. */
  private needsAudioReconnect = false;
  private lastContextTime: number | null = null;
  private contextStallTicks = 0;

  // ---------------------------------------------------------------- lifecycle

  ensureInitialized(): void {
    if (this.initialized || typeof document === 'undefined') return;
    this.initialized = true;
    // Declare a playback audio session before any AudioContext exists so iOS
    // keeps the Web Audio chain running with the screen locked (R12W).
    enableBackgroundAudio();

    const holder = document.createElement('div');
    holder.id = 'media-holder';
    holder.setAttribute('aria-hidden', 'true');
    Object.assign(holder.style, {
      position: 'fixed',
      left: '0',
      bottom: '0',
      width: '1px',
      height: '1px',
      overflow: 'hidden',
      opacity: '0',
      pointerEvents: 'none',
    });
    document.body.appendChild(holder);
    this.holder = holder;

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    holder.appendChild(audio);
    this.audioEl = audio;

    const video = document.createElement('video');
    video.preload = 'auto';
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('x-webkit-airplay', 'allow');
    video.controls = false;
    video.className = 'media-video';
    holder.appendChild(video);
    this.videoEl = video;

    this.bindMediaEvents(audio);
    this.bindMediaEvents(video);

    this.unsubscribeEffects = useEffectsStore.subscribe(() => this.applyEffects());
    this.tickTimer = window.setInterval(() => this.tick(), TICK_INTERVAL_MS);

    window.addEventListener('pagehide', () => this.saveCurrentPosition());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.saveCurrentPosition();
        // Another app (YouTube, etc.) can take over the audio session while
        // this page is backgrounded. If playback was paused, iOS may leave the
        // context reporting "running" but silent; reconnect on the next play.
        const active = this.activeEl();
        if (active?.paused) this.needsAudioReconnect = true;
        this.resetContextClockWatch();
        return;
      }
      enableBackgroundAudio();
      const el = this.activeEl();
      if (usePlaybackStore.getState().isPlaying || (el && !el.paused)) {
        void this.prepareAudioContextForPlayback();
      }
      this.updateMediaSessionPosition();
    });

    this.bindMediaSessionHandlers();
  }

  destroy(): void {
    if (this.tickTimer != null) window.clearInterval(this.tickTimer);
    this.tickTimer = null;
    this.unsubscribeEffects?.();
    this.unsubscribeEffects = null;
    this.stop();
  }

  private bindMediaEvents(el: HTMLMediaElement): void {
    el.addEventListener('ended', () => {
      if (el === this.activeEl()) this.handleEnded();
    });
    el.addEventListener('pause', () => {
      if (el !== this.activeEl()) return;
      if (this.scrubbing) return;
      this.tempDouble = false;
      this.patch({ isPlaying: false, tempDoubleSpeed: false });
      this.updateMediaSessionState();
    });
    el.addEventListener('play', () => {
      if (el === this.activeEl()) this.applyRate();
    });
    el.addEventListener('durationchange', () => {
      if (el !== this.activeEl() || !this.loadedId) return;
      const duration = el.duration;
      if (Number.isFinite(duration) && duration > 0 && Math.abs(duration - usePlaybackStore.getState().duration) > 0.01) {
        this.patch({ duration });
      }
    });
    el.addEventListener('error', () => {
      if (el !== this.activeEl() || !this.loadedId) return;
      this.patch({ error: '이 파일을 재생할 수 없습니다. 지원하지 않는 형식일 수 있습니다.', isPlaying: false });
    });
  }

  // ------------------------------------------------------------------ helpers

  private patch(partial: Parameters<ReturnType<typeof usePlaybackStore.getState>['patch']>[0]): void {
    usePlaybackStore.getState().patch(partial);
  }

  private activeEl(): HTMLMediaElement | null {
    if (!this.current) return null;
    return this.current.mediaKind === 'video' ? this.videoEl : this.audioEl;
  }

  private currentDuration(): number {
    const el = this.activeEl();
    if (el && Number.isFinite(el.duration) && el.duration > 0) return el.duration;
    const fromStore = usePlaybackStore.getState().duration;
    if (fromStore > 0) return fromStore;
    return this.current?.duration ?? 0;
  }

  private saveCurrentPosition(): void {
    if (!this.current || !this.loadedId || this.scrubbing || this.endedForCurrent) return;
    const el = this.activeEl();
    if (!el) return;
    const t = el.currentTime;
    if (Number.isFinite(t) && t >= 0) {
      usePositionsStore.getState().setPosition(this.current.id, t);
    }
  }

  // ------------------------------------------------------------- audio graph

  private ensureContext(): AudioContext | null {
    if (this.graphFailed) return null;
    if (!this.ctx) {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) {
        this.graphFailed = true;
        return null;
      }
      try {
        const ctx = new Ctor();
        this.ctx = ctx;
        ctx.addEventListener('statechange', () => this.handleContextStateChange());
      } catch {
        this.graphFailed = true;
        return null;
      }
    }
    return this.ctx;
  }

  private handleContextStateChange(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const state: string = ctx.state;
    if (state === 'interrupted') this.needsAudioReconnect = true;
    this.resetContextClockWatch();
  }

  private resetContextClockWatch(): void {
    this.lastContextTime = null;
    this.contextStallTicks = 0;
  }

  /**
   * iOS can keep reporting `running` while the audio output is actually muted
   * after another app used the audio session, so a frozen context clock is the
   * only observable sign. Watches only while the page is visible to avoid
   * misreading background timer throttling as a stall.
   */
  private watchContextClock(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const state: string = ctx.state;
    if (document.visibilityState !== 'visible' || state !== 'running') {
      this.resetContextClockWatch();
      return;
    }
    const time = ctx.currentTime;
    if (this.lastContextTime !== null) {
      if (Math.abs(time - this.lastContextTime) < 1e-6) {
        this.contextStallTicks += 1;
        if (this.contextStallTicks >= 2) this.needsAudioReconnect = true;
      } else {
        this.contextStallTicks = 0;
        const el = this.activeEl();
        if (el && !el.paused) this.needsAudioReconnect = false;
      }
    }
    this.lastContextTime = time;
  }

  private ensureAudioChain(): void {
    if (this.audioChain) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.audioEl) return;
    try {
      const source = ctx.createMediaElementSource(this.audioEl);
      const bands: BiquadFilterNode[] = [];
      for (const frequency of EQ_FREQUENCIES) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = EQ_BAND_Q;
        filter.gain.value = 0;
        bands.push(filter);
      }
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = 0;
      compressor.knee.value = 0;
      compressor.ratio.value = 1;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;
      const makeup = ctx.createGain();
      const master = ctx.createGain();
      source.connect(bands[0]);
      for (let i = 0; i < bands.length - 1; i += 1) bands[i].connect(bands[i + 1]);
      bands[bands.length - 1].connect(compressor);
      compressor.connect(makeup);
      makeup.connect(master);
      master.connect(ctx.destination);
      this.audioChain = { source, bands, compressor, makeup, master };
      this.applyEffects();
    } catch {
      this.graphFailed = true;
    }
  }

  private ensureVideoChain(): void {
    if (this.videoChain) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.videoEl) return;
    try {
      const source = ctx.createMediaElementSource(this.videoEl);
      const master = ctx.createGain();
      source.connect(master);
      master.connect(ctx.destination);
      this.videoChain = { source, master };
      this.applyEffects();
    } catch {
      this.graphFailed = true;
    }
  }

  /** Applies EQ gains, compressor mapping and master gain to the live nodes (R17/R20/R29). */
  applyEffects(): void {
    const fx = useEffectsStore.getState();
    const masterLinear = dbToLinear(fx.masterGain);

    if (this.audioChain) {
      const { bands, compressor, makeup, master } = this.audioChain;
      bands.forEach((band, index) => {
        band.gain.value = fx.gains[index] ?? 0;
      });
      if (fx.compressionEnabled) {
        const c = fx.compression;
        compressor.threshold.value = Math.min(0, Math.max(-100, c.threshold));
        compressor.knee.value = Math.min(40, Math.max(0, c.headRoom));
        compressor.ratio.value = headroomToRatio(c.headRoom);
        compressor.attack.value = Math.min(1, Math.max(0, c.attackTime));
        compressor.release.value = Math.min(1, Math.max(0, c.releaseTime));
        makeup.gain.value = dbToLinear(c.makeupGain);
      } else {
        // ratio 1 + 0 dB makeup = transparent pass-through
        compressor.threshold.value = 0;
        compressor.knee.value = 0;
        compressor.ratio.value = 1;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.25;
        makeup.gain.value = 1;
      }
      master.gain.value = masterLinear;
    }
    if (this.videoChain) {
      this.videoChain.master.gain.value = masterLinear;
    }

    // Fallback when Web Audio is unavailable: master gain via element volume.
    if (this.audioEl && !this.audioChain) this.audioEl.volume = Math.min(1, masterLinear);
    if (this.videoEl && !this.videoChain) this.videoEl.volume = Math.min(1, masterLinear);
  }

  private async resumeContext(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const state: string = ctx.state;
    // Safari also reports the non-standard `interrupted` state after audio
    // interruptions; both `interrupted` and `suspended` need an explicit resume.
    if (state === 'running' || state === 'closed') return;
    try {
      await ctx.resume();
    } catch {
      /* resume must happen from a user gesture; play() may still work on Safari */
    }
  }

  /**
   * Gets the AudioContext ready for playback after foreground/background trips
   * and other apps using the audio session (R12W):
   * - `suspended` / `interrupted`: resume() only (suspend() can stay pending
   *   while interrupted).
   * - `running` after an interruption: iOS may keep the output silent until a
   *   full suspend() -> resume() cycle reopens the output device.
   */
  private async prepareAudioContextForPlayback(): Promise<void> {
    enableBackgroundAudio();
    const ctx = this.ctx;
    if (!ctx) return;
    const state: string = ctx.state;
    if (state === 'running') {
      if (!this.needsAudioReconnect) return;
      try {
        await ctx.suspend();
        await ctx.resume();
        if ((ctx.state as string) === 'running') this.needsAudioReconnect = false;
        this.resetContextClockWatch();
      } catch {
        /* keep the flag so the next play gesture retries */
      }
      return;
    }
    if (state === 'closed') return;
    await this.resumeContext();
    if ((ctx.state as string) === 'running') {
      this.needsAudioReconnect = false;
      this.resetContextClockWatch();
    }
  }

  private applyRate(): void {
    const el = this.activeEl();
    if (!el) return;
    const { rate } = usePlaybackStore.getState();
    const target = effectiveRate(rate, this.tempDouble);
    try {
      el.playbackRate = target;
    } catch {
      /* ignore */
    }
    const pitchEl = el as MediaElementWithPitch;
    try {
      if ('preservesPitch' in pitchEl) pitchEl.preservesPitch = true;
      if ('webkitPreservesPitch' in pitchEl) pitchEl.webkitPreservesPitch = true;
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------------- loading

  private waitForLoadedMetadata(el: HTMLMediaElement): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        el.removeEventListener('loadedmetadata', onOk);
        el.removeEventListener('error', onErr);
        window.clearTimeout(timer);
      };
      const onOk = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('media error'));
      };
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error('timeout'));
      }, METADATA_TIMEOUT_MS);
      el.addEventListener('loadedmetadata', onOk);
      el.addEventListener('error', onErr);
    });
  }

  private async loadTrack(item: MediaItem, options: { startAt: number; autoplay: boolean }): Promise<void> {
    this.ensureInitialized();
    if (!this.audioEl || !this.videoEl) return;

    // Persist where the previous track was left.
    this.saveCurrentPosition();
    this.endedForCurrent = false;

    const token = ++this.loadToken;
    const prevEl = this.activeEl();
    const el = item.mediaKind === 'video' ? this.videoEl : this.audioEl;
    if (prevEl && prevEl !== el) prevEl.pause();

    const file = getRegisteredFile(item.id);
    if (!file) {
      this.patch({ error: '파일을 찾을 수 없습니다. 폴더를 다시 선택해 주세요.', isPlaying: false });
      return;
    }

    this.current = item;
    this.loadedId = null;
    this.tempDouble = false;
    this.scrubbing = false;
    this.scrubResume = false;

    if (item.mediaKind === 'video') this.ensureVideoChain();
    else this.ensureAudioChain();
    this.applyEffects();

    const url = URL.createObjectURL(file);
    const previousUrl = this.currentUrl;
    this.currentUrl = url;

    el.pause();
    el.src = url;
    el.load();
    if (previousUrl) URL.revokeObjectURL(previousUrl);

    this.patch({
      currentItem: item,
      currentTime: 0,
      duration: item.duration ?? 0,
      isPlaying: false,
      autoplayBlocked: false,
      error: null,
      tempDoubleSpeed: false,
      scrubbing: false,
    });
    usePositionsStore.getState().setLastPlayed(item.id);
    this.updateMediaSessionMetadata();

    try {
      await this.waitForLoadedMetadata(el);
    } catch {
      if (token === this.loadToken) {
        this.patch({ error: '이 파일의 정보를 읽을 수 없습니다. 지원하지 않는 형식일 수 있습니다.', isPlaying: false });
      }
      return;
    }
    if (token !== this.loadToken) return;

    this.loadedId = item.id;
    const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (item.duration ?? 0);
    const startAt = clampTime(options.startAt, duration);
    try {
      el.currentTime = startAt;
    } catch {
      /* ignore */
    }
    this.applyRate();
    this.patch({ duration, currentTime: startAt });
    this.updateMediaSessionState();
    if (options.autoplay) await this.startPlayback();
  }

  private async startPlayback(): Promise<boolean> {
    this.ensureInitialized();
    const el = this.activeEl();
    if (!el || !this.loadedId) return false;
    this.endedForCurrent = false;
    if (el.ended) {
      try {
        el.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
    await this.prepareAudioContextForPlayback();
    this.applyRate();
    try {
      await el.play();
      this.patch({ isPlaying: true, autoplayBlocked: false, error: null });
      this.updateMediaSessionState();
      return true;
    } catch (error) {
      const name = (error as DOMException | undefined)?.name;
      if (name === 'NotAllowedError') {
        this.patch({ autoplayBlocked: true, isPlaying: false });
      } else if (name !== 'AbortError') {
        this.patch({ isPlaying: false, error: '재생할 수 없는 형식이거나 파일을 읽을 수 없습니다.' });
      }
      return false;
    }
  }

  // -------------------------------------------------------------- public API

  /** Starts a new queue (the currently displayed list) at `startId`. */
  async playQueue(items: MediaItem[], startId: string, options: { resumeFromSaved?: boolean } = {}): Promise<void> {
    this.ensureInitialized();
    if (items.length === 0) return;
    if (!items.some((item) => item.id === startId)) return;
    this.queue = [...items];
    const ids = items.map((item) => item.id);
    const { shuffle } = usePlaybackStore.getState();
    this.order = shuffle ? shuffleOrder(ids, startId) : naturalOrder(ids);
    const index = this.order.indexOf(startId);
    if (index < 0) return;
    await this.goToIndex(index, { resume: options.resumeFromSaved ?? true, autoplay: true });
  }

  private async goToIndex(index: number, options: { resume: boolean; autoplay: boolean }): Promise<void> {
    if (this.order.length === 0) return;
    const safeIndex = ((index % this.order.length) + this.order.length) % this.order.length;
    const id = this.order[safeIndex];
    const item = this.queue.find((entry) => entry.id === id);
    if (!item) return;
    this.index = safeIndex;
    let startAt = 0;
    if (options.resume) {
      const saved = usePositionsStore.getState().positions[item.id];
      startAt = shouldResumeFromSaved(saved, item.duration);
    }
    await this.loadTrack(item, { startAt, autoplay: options.autoplay });
  }

  async play(): Promise<void> {
    if (!this.current) return;
    const el = this.activeEl();
    if (el?.paused) await this.startPlayback();
  }

  pause(): void {
    if (!this.current) return;
    const el = this.activeEl();
    if (!el) return;
    this.tempDouble = false;
    el.pause();
    this.saveCurrentPosition();
    this.patch({ isPlaying: false, tempDoubleSpeed: false });
    this.updateMediaSessionState();
  }

  async togglePlayPause(): Promise<void> {
    if (!this.current) return;
    const el = this.activeEl();
    if (!el) return;
    if (el.paused) await this.startPlayback();
    else this.pause();
  }

  async next(manual = true): Promise<void> {
    if (!this.current || this.order.length === 0) return;
    const { repeat } = usePlaybackStore.getState();
    const target = manual ? manualNextIndex(this.index, this.order.length, repeat) : nextIndex(this.index, this.order.length, repeat);
    if (target == null) return;
    await this.goToIndex(target, { resume: manual, autoplay: true });
  }

  async previous(): Promise<void> {
    if (!this.current || this.order.length === 0) return;
    const el = this.activeEl();
    // R4: after 3 seconds "previous" restarts the current item.
    if (el && isRestartCurrent(el.currentTime)) {
      this.seekTo(0);
      if (el.paused) await this.startPlayback();
      return;
    }
    const { repeat } = usePlaybackStore.getState();
    const target = prevIndex(this.index, this.order.length, repeat);
    if (target === this.index) {
      this.seekTo(0);
      if (el?.paused) await this.startPlayback();
      return;
    }
    await this.goToIndex(target, { resume: true, autoplay: true });
  }

  private handleEnded(): void {
    const item = this.current;
    if (!item) return;
    this.endedForCurrent = true;
    // A naturally finished item must restart from 0 next time (R14 exception).
    usePositionsStore.getState().clearPosition(item.id);
    const { repeat } = usePlaybackStore.getState();
    const el = this.activeEl();
    this.tempDouble = false;
    this.patch({ isPlaying: false, tempDoubleSpeed: false });

    if (repeat === 'one') {
      void this.loadTrack(item, { startAt: 0, autoplay: true });
      return;
    }
    const target = nextIndex(this.index, this.order.length, repeat);
    if (target == null) {
      const duration = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (item.duration ?? 0);
      this.patch({ currentTime: duration });
      this.updateMediaSessionState();
      return;
    }
    // R14 (2026-08-26): automatic advance always plays the next item from the start.
    void this.goToIndex(target, { resume: false, autoplay: true });
  }

  seekTo(seconds: number): void {
    const el = this.activeEl();
    if (!el || !this.current) return;
    const target = clampTime(seconds, this.currentDuration());
    try {
      el.currentTime = target;
    } catch {
      return;
    }
    this.patch({ currentTime: target, autoplayBlocked: false });
    this.saveCurrentPosition();
    this.updateMediaSessionState();
  }

  seekBy(deltaSeconds: number): void {
    const el = this.activeEl();
    if (!el || !this.current) return;
    const current = Number.isFinite(el.currentTime) ? el.currentTime : usePlaybackStore.getState().currentTime;
    this.seekTo(seekTarget(current, deltaSeconds, this.currentDuration()));
  }

  /** R25: shared 0.5x–2x playback rate for audio and video. */
  setRate(rate: number): void {
    const next = clampRate(rate);
    this.patch({ rate: next });
    this.applyRate();
    this.updateMediaSessionPosition();
  }

  setRepeat(mode: RepeatMode): void {
    this.patch({ repeat: mode });
  }

  setShuffle(enabled: boolean): void {
    const { shuffle, currentItem } = usePlaybackStore.getState();
    if (shuffle === enabled) return;
    const ids = this.queue.map((entry) => entry.id);
    if (enabled) {
      this.order = shuffleOrder(ids, currentItem?.id ?? null);
    } else {
      this.order = naturalOrder(ids);
    }
    this.index = currentItem ? Math.max(0, this.order.indexOf(currentItem.id)) : 0;
    this.patch({ shuffle: enabled });
  }

  // ------------------------------------------------------ R26 temporary 2x

  beginTemporaryDoubleSpeed(): void {
    const el = this.activeEl();
    if (!el || !this.loadedId || el.paused || this.scrubbing || this.tempDouble) return;
    this.tempDouble = true;
    this.applyRate();
    this.patch({ tempDoubleSpeed: true });
    this.updateMediaSessionPosition();
  }

  endTemporaryDoubleSpeed(): void {
    if (!this.tempDouble) return;
    this.tempDouble = false;
    this.applyRate();
    this.patch({ tempDoubleSpeed: false });
    this.updateMediaSessionPosition();
  }

  // -------------------------------------------------------- R27 live scrubbing

  beginVideoScrubbing(): void {
    if (!this.current || this.current.mediaKind !== 'video' || this.scrubbing) return;
    const el = this.videoEl;
    if (!el || !this.loadedId) return;
    this.scrubResume = !el.paused;
    this.scrubbing = true;
    if (!el.paused) el.pause();
    this.patch({ scrubbing: true, isPlaying: false, autoplayBlocked: false });
  }

  scrubVideoTo(seconds: number): void {
    if (!this.scrubbing) return;
    const el = this.videoEl;
    if (!el) return;
    const target = clampTime(seconds, this.currentDuration());
    try {
      el.currentTime = target;
    } catch {
      /* ignore */
    }
    this.patch({ currentTime: target });
  }

  async endVideoScrubbing(): Promise<void> {
    if (!this.scrubbing) return;
    this.scrubbing = false;
    this.patch({ scrubbing: false });
    this.saveCurrentPosition();
    if (this.scrubResume) {
      this.scrubResume = false;
      await this.startPlayback();
    } else {
      this.updateMediaSessionState();
    }
  }

  // -------------------------------------------------------------- library sync

  /**
   * Keeps queue/track state consistent after a rescan or an exclusion.
   * Stops playback when the current item no longer exists; drops missing ids
   * from the queue otherwise.
   */
  syncLibrary(validIds: ReadonlySet<string>): void {
    if (this.current && !validIds.has(this.current.id)) {
      this.stop();
      return;
    }
    if (!this.current) {
      this.queue = [];
      this.order = [];
      this.index = 0;
      return;
    }
    this.queue = this.queue.filter((item) => validIds.has(item.id));
    const validQueue = new Set(this.queue.map((item) => item.id));
    this.order = this.order.filter((id) => validQueue.has(id));
    if (!this.order.includes(this.current.id)) {
      this.order.push(this.current.id);
    }
    this.index = this.order.indexOf(this.current.id);
  }

  stop(): void {
    this.loadToken += 1;
    const audio = this.audioEl;
    const video = this.videoEl;
    audio?.pause();
    video?.pause();
    this.removeSources();
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = null;
    }
    this.current = null;
    this.loadedId = null;
    this.queue = [];
    this.order = [];
    this.index = 0;
    this.tempDouble = false;
    this.scrubbing = false;
    this.scrubResume = false;
    this.endedForCurrent = false;
    this.patch({
      currentItem: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      tempDoubleSpeed: false,
      scrubbing: false,
      autoplayBlocked: false,
      error: null,
    });
    const ms = this.mediaSession();
    if (ms) {
      try {
        ms.metadata = null;
        ms.playbackState = 'none';
      } catch {
        /* ignore */
      }
    }
  }

  private removeSources(): void {
    for (const el of [this.audioEl, this.videoEl]) {
      if (!el) continue;
      el.removeAttribute('src');
      try {
        el.load();
      } catch {
        /* ignore */
      }
    }
  }

  // -------------------------------------------------------------- video hosting

  /** Moves the engine's <video> element into `container` (now playing / fullscreen). */
  attachVideo(container: HTMLElement): void {
    this.ensureInitialized();
    if (this.videoEl && this.videoEl.parentElement !== container) container.appendChild(this.videoEl);
  }

  /** Returns the <video> element to the hidden holder if it currently lives in `container`. */
  detachVideo(container: HTMLElement | null): void {
    if (!this.videoEl) return;
    if (!container || this.videoEl.parentElement === container) {
      this.holder?.appendChild(this.videoEl);
    }
  }

  // -------------------------------------------------------------------- tick

  private tick(): void {
    this.watchContextClock();
    const el = this.activeEl();
    const item = this.current;
    if (!el || !item || !this.loadedId || this.scrubbing || el.paused) return;
    const t = el.currentTime;
    if (!Number.isFinite(t)) return;
    this.patch({ currentTime: t });
    this.tickCount += 1;
    if (this.tickCount % 20 === 0) usePositionsStore.getState().setPosition(item.id, t);
    if (this.tickCount % 4 === 0) this.updateMediaSessionPosition();
  }

  // ------------------------------------------------------------- Media Session

  private mediaSession(): MediaSession | null {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return null;
    return navigator.mediaSession ?? null;
  }

  private bindMediaSessionHandlers(): void {
    if (this.mediaSessionHandlersBound) return;
    const ms = this.mediaSession();
    if (!ms) return;
    this.mediaSessionHandlersBound = true;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* action not supported by this browser */
      }
    };
    safeSet('play', () => {
      void this.play();
    });
    safeSet('pause', () => this.pause());
    safeSet('previoustrack', () => {
      void this.previous();
    });
    safeSet('nexttrack', () => {
      void this.next(true);
    });
    safeSet('seekbackward', (details) => this.seekBy(-(details.seekOffset ?? SEEK_BACKWARD_SECONDS)));
    safeSet('seekforward', (details) => this.seekBy(details.seekOffset ?? SEEK_FORWARD_SECONDS));
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') this.seekTo(details.seekTime);
    });
    safeSet('stop', () => this.stop());
  }

  private updateMediaSessionMetadata(): void {
    const ms = this.mediaSession();
    if (!ms) return;
    const item = this.current;
    try {
      if (!item) {
        ms.metadata = null;
        return;
      }
      const artwork = item.artworkUrl ? [{ src: item.artworkUrl }] : [];
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: item.title,
          artist: item.artist ?? '',
          album: item.mediaKind === 'video' ? '동영상' : '',
          artwork,
        });
      }
    } catch {
      /* ignore */
    }
  }

  private updateMediaSessionState(): void {
    const ms = this.mediaSession();
    if (!ms) return;
    try {
      if (!this.current) {
        ms.playbackState = 'none';
        return;
      }
      ms.playbackState = usePlaybackStore.getState().isPlaying ? 'playing' : 'paused';
    } catch {
      /* ignore */
    }
    this.updateMediaSessionPosition();
  }

  private updateMediaSessionPosition(): void {
    const ms = this.mediaSession();
    if (!ms || !this.current || this.scrubbing) return;
    const duration = this.currentDuration();
    if (!Number.isFinite(duration) || duration <= 0) return;
    const el = this.activeEl();
    const raw = el && Number.isFinite(el.currentTime) ? el.currentTime : usePlaybackStore.getState().currentTime;
    const position = Math.min(duration, Math.max(0, raw));
    const { rate } = usePlaybackStore.getState();
    try {
      ms.setPositionState({ duration, playbackRate: effectiveRate(rate, this.tempDouble), position });
    } catch {
      /* invalid state (e.g. duration not ready) */
    }
  }
}

export const playbackEngine = new PlaybackEngine();
