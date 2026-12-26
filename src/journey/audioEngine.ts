import type { SceneMusicConfig } from './types';

export type AudioSourceMode = 'idle' | 'audio' | 'youtube' | 'ambient';

export interface AudioStatusSnapshot {
  unlocked: boolean;
  muted: boolean;
  mode: AudioSourceMode;
  blocked: boolean;
  errorCode: number | null;
  title: string;
  artist: string;
}

interface YTPlayerLike {
  loadVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (v: number) => void;
  getCurrentTime?: () => number;
  getPlayerState?: () => number;
  getIframe?: () => HTMLIFrameElement;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          width?: string | number;
          height?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (ev: { data: number }) => void;
            onError?: (ev?: { data?: number }) => void;
          };
        }
      ) => YTPlayerLike;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const DEFAULT_CHORD = [220, 277.18, 329.63, 440];
const DEFAULT_AMBIENT_GAIN = 0.34;
const YT_BLOCKED_TIMEOUT_MS = 2800;

class JourneyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activePadNodes: { stop: () => void } | null = null;

  private audioA: HTMLAudioElement | null = null;
  private audioB: HTMLAudioElement | null = null;
  private activeDeck: 'A' | 'B' = 'A';
  private fadeTimer: number | null = null;

  private ytContainer: HTMLElement | null = null;
  private ytPlayer: YTPlayerLike | null = null;
  private ytReady = false;
  private ytPlaying = false;
  private ytLastReportedSec = 0;
  private ytLastPolledAt = 0;
  private ytScriptLoading = false;
  private ytPendingVideoId: string | null = null;
  private ytPendingChord: number[] = DEFAULT_CHORD;
  private ytWatchdogTimer: number | null = null;

  private unlocked = false;
  private muted = false;
  private mode: AudioSourceMode = 'idle';
  private blocked = false;
  private errorCode: number | null = null;
  private title = '';
  private artist = '';
  private currentKey = '';
  private currentMusic: SceneMusicConfig | null = null;
  private sceneStartedAt = performance.now();
  private listeners = new Set<() => void>();
  private snapshot: AudioStatusSnapshot = {
    unlocked: false,
    muted: false,
    mode: 'idle',
    blocked: false,
    errorCode: null,
    title: '',
    artist: '',
  };

  constructor() {
    // Lazily initialized upon Start Journey click
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.snapshot = {
      unlocked: this.unlocked,
      muted: this.muted,
      mode: this.mode,
      blocked: this.blocked,
      errorCode: this.errorCode,
      title: this.title,
      artist: this.artist,
    };
    for (const fn of this.listeners) fn();
  }

  getSnapshot(): AudioStatusSnapshot {
    return this.snapshot;
  }

  getPlaybackTimeSec(): number {
    if (this.mode === 'audio') {
      const deck = this.activeDeck === 'A' ? this.audioA : this.audioB;
      if (deck && !Number.isNaN(deck.currentTime)) {
        return deck.currentTime;
      }
    }
    if (this.mode === 'youtube' && this.ytPlayer?.getCurrentTime) {
      const now = performance.now();
      if (!this.ytPlaying || now - this.ytLastPolledAt >= 220) {
        try {
          const raw = this.ytPlayer.getCurrentTime();
          if (typeof raw === 'number' && !Number.isNaN(raw)) {
            this.ytLastReportedSec = raw;
            this.ytLastPolledAt = now;
            if (this.ytPlaying || raw > 0.25) return raw;
          }
        } catch {
          // Fallback to elapsed clock
        }
      }
      if (this.ytPlaying || this.ytLastReportedSec > 0.25) {
        const interp =
          this.ytLastReportedSec + (this.ytPlaying ? Math.min(0.6, (now - this.ytLastPolledAt) / 1000) : 0);
        return Math.max(0, interp);
      }
    }
    return Math.max(0, (performance.now() - this.sceneStartedAt) / 1000);
  }

  private clearWatchdog() {
    if (this.ytWatchdogTimer !== null) {
      window.clearTimeout(this.ytWatchdogTimer);
      this.ytWatchdogTimer = null;
    }
  }

  private armWatchdog() {
    this.clearWatchdog();
    this.ytWatchdogTimer = window.setTimeout(() => {
      this.ytWatchdogTimer = null;
      if (this.mode === 'youtube' && !this.ytPlaying && !this.muted) {
        this.blocked = true;
        this.emit();
      }
    }, YT_BLOCKED_TIMEOUT_MS);
  }

  private configureYouTubeIframe() {
    if (!this.ytContainer) return;
    const iframe =
      this.ytPlayer?.getIframe?.() ??
      (this.ytContainer.querySelector('iframe') as HTMLIFrameElement | null);
    if (!iframe) return;
    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.style.width = '240px';
    iframe.style.height = '135px';
    iframe.style.border = '0';
  }

  preloadYouTubeApi(): void {
    if (typeof window === 'undefined' || window.YT?.Player || this.ytScriptLoading) return;
    this.ytScriptLoading = true;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    script.onerror = () => {
      this.ytScriptLoading = false;
    };
    document.head.appendChild(script);
  }

  async unlock(): Promise<void> {
    this.unlocked = true;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : DEFAULT_AMBIENT_GAIN;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.emit();
  }

  setMuted(next: boolean): void {
    this.muted = next;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(next ? 0 : DEFAULT_AMBIENT_GAIN, this.ctx.currentTime, 0.15);
    }
    if (!next && this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.audioA) this.audioA.muted = next;
    if (this.audioB) this.audioB.muted = next;
    if (this.ytPlayer && this.ytReady) {
      try {
        if (next) {
          this.ytPlayer.mute();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(80);
          if (this.mode === 'youtube' && !this.ytPlaying) {
            this.ytPlayer.playVideo();
            this.armWatchdog();
          }
        }
      } catch {
        // Ignore if YT not loaded
      }
    }
    if (next) {
      this.blocked = false;
      this.clearWatchdog();
    }
    this.emit();
  }

  retryPlayback(): void {
    this.unlocked = true;
    this.muted = false;
    this.blocked = false;
    this.errorCode = null;
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(DEFAULT_AMBIENT_GAIN, this.ctx.currentTime, 0.12);
    }
    if (this.mode === 'audio') {
      const deck = this.activeDeck === 'A' ? this.audioA : this.audioB;
      if (deck) {
        deck.muted = false;
        void deck.play().catch(() => {
          this.blocked = true;
          this.emit();
        });
      }
      this.emit();
      return;
    }
    if (this.currentMusic?.youtubeId) {
      if (this.ytPlayer && this.ytReady && this.mode === 'youtube') {
        try {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(80);
          this.ytPlayer.playVideo();
          this.armWatchdog();
        } catch {
          this.destroyYouTubePlayer();
          this.loadYouTubeVideo(this.currentMusic.youtubeId, () => {
            this.fallbackToAmbient(this.currentMusic?.ambientChord || DEFAULT_CHORD);
          });
        }
      } else {
        this.mode = 'youtube';
        this.stopAmbientPad();
        this.destroyYouTubePlayer();
        this.loadYouTubeVideo(this.currentMusic.youtubeId, () => {
          this.fallbackToAmbient(this.currentMusic?.ambientChord || DEFAULT_CHORD);
        });
      }
    }
    this.emit();
  }

  private ensureAudioDecks() {
    if (!this.audioA) {
      this.audioA = new Audio();
      this.audioA.loop = true;
      this.audioA.preload = 'auto';
      this.audioA.muted = this.muted;
    }
    if (!this.audioB) {
      this.audioB = new Audio();
      this.audioB.loop = true;
      this.audioB.preload = 'auto';
      this.audioB.muted = this.muted;
    }
  }

  private stopHtmlAudio() {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    this.audioA?.pause();
    this.audioB?.pause();
  }

  private stopAmbientPad() {
    if (this.activePadNodes) {
      this.activePadNodes.stop();
      this.activePadNodes = null;
    }
  }

  private destroyYouTubePlayer() {
    this.clearWatchdog();
    this.ytReady = false;
    this.ytPlaying = false;
    this.ytLastReportedSec = 0;
    if (this.ytPlayer) {
      try {
        this.ytPlayer.destroy();
      } catch {
        // Ignore teardown error
      }
      this.ytPlayer = null;
    }
    if (this.ytContainer) {
      this.ytContainer.innerHTML = '';
    }
  }

  private stopYouTube() {
    this.clearWatchdog();
    this.ytPendingVideoId = null;
    this.ytPlaying = false;
    this.ytLastReportedSec = 0;
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // Ignore pause error
      }
    }
  }

  private fallbackToAmbient(chord: number[]) {
    this.clearWatchdog();
    this.ytPlaying = false;
    this.blocked = false;
    this.mode = 'ambient';
    this.startAmbientPad(chord);
    this.emit();
  }

  private startAmbientPad(chord: number[]) {
    this.stopAmbientPad();
    if (!this.ctx || !this.masterGain) return;

    const ctx = this.ctx;
    const master = this.masterGain;
    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    padGain.gain.exponentialRampToValueAtTime(0.55, ctx.currentTime + 1.2);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    filter.Q.value = 0.7;

    padGain.connect(filter);
    filter.connect(master);

    const freqs = chord.length > 0 ? chord : DEFAULT_CHORD;
    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < freqs.length; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freqs[i];
      osc.detune.value = (i - 1.5) * 4;
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 1 / (freqs.length * 1.9);
      osc.connect(voiceGain);
      voiceGain.connect(padGain);
      osc.start();
      oscs.push(osc);
    }

    this.activePadNodes = {
      stop: () => {
        const now = ctx.currentTime;
        try {
          padGain.gain.cancelScheduledValues(now);
          padGain.gain.setValueAtTime(Math.max(padGain.gain.value, 0.001), now);
          padGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
          window.setTimeout(() => {
            for (const osc of oscs) {
              try {
                osc.stop();
                osc.disconnect();
              } catch {
                // Ignore already stopped
              }
            }
          }, 850);
        } catch {
          // Ignore cleanup errors
        }
      },
    };
  }

  private playHtmlAudioCrossfade(src: string) {
    this.ensureAudioDecks();
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }

    const incoming = this.activeDeck === 'A' ? this.audioB! : this.audioA!;
    const outgoing = this.activeDeck === 'A' ? this.audioA! : this.audioB!;
    this.activeDeck = this.activeDeck === 'A' ? 'B' : 'A';

    incoming.src = src;
    incoming.volume = 0;
    incoming.muted = this.muted;
    void incoming.play().catch(() => {
      this.blocked = true;
      this.emit();
    });

    const started = performance.now();
    const duration = 900;
    const startOutgoingVol = outgoing.volume;

    this.fadeTimer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / duration);
      incoming.volume = 0.78 * t;
      outgoing.volume = Math.max(0, startOutgoingVol * (1 - t));
      if (t >= 1) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        outgoing.pause();
      }
    }, 35);
  }

  private ensureYouTubeContainer(): HTMLElement {
    if (!this.ytContainer) {
      const el = document.createElement('div');
      el.id = 'drama-journey-yt-audio';
      el.setAttribute('aria-hidden', 'true');
      // Keep non-zero dimensions & tiny non-zero opacity behind the opaque stage
      // so mobile Chrome and Android WebView do not throttle or suppress playback.
      el.style.position = 'fixed';
      el.style.width = '240px';
      el.style.height = '135px';
      el.style.opacity = '0.01';
      el.style.pointerEvents = 'none';
      el.style.bottom = '0';
      el.style.right = '0';
      el.style.zIndex = '0';
      el.style.overflow = 'hidden';
      document.body.appendChild(el);
      this.ytContainer = el;
    }
    return this.ytContainer;
  }

  private loadYouTubeVideo(videoId: string, onFallback: () => void) {
    if (typeof window === 'undefined') return;
    this.ytPendingVideoId = videoId;
    this.ytPendingChord = this.currentMusic?.ambientChord || DEFAULT_CHORD;
    const container = this.ensureYouTubeContainer();

    const mountOrPlay = () => {
      if (!window.YT?.Player || !this.ytPendingVideoId) return;
      const targetId = this.ytPendingVideoId;

      if (this.ytPlayer && this.ytReady) {
        this.ytPlaying = false;
        this.blocked = false;
        this.errorCode = null;
        this.ytLastReportedSec = 0;
        this.ytLastPolledAt = performance.now();
        this.configureYouTubeIframe();
        this.ytPlayer.loadVideoById(targetId);
        if (this.muted) this.ytPlayer.mute();
        else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(80);
        }
        this.ytPlayer.playVideo();
        this.armWatchdog();
        return;
      }

      if (this.ytPlayer) {
        this.destroyYouTubePlayer();
      }

      const mountEl = document.createElement('div');
      container.innerHTML = '';
      container.appendChild(mountEl);

      const playerVars: Record<string, string | number> = {
        autoplay: 1,
        controls: 0,
        enablejsapi: 1,
        playsinline: 1,
        loop: 1,
        playlist: targetId,
        rel: 0,
      };
      if (window.location.protocol === 'https:' || window.location.protocol === 'http:') {
        playerVars.origin = window.location.origin;
      }

      this.ytPlayer = new window.YT.Player(mountEl, {
        width: 240,
        height: 135,
        videoId: targetId,
        playerVars,
        events: {
          onReady: () => {
            this.ytReady = true;
            this.configureYouTubeIframe();
            if (!this.ytPlayer || this.mode !== 'youtube') return;
            const latestId = this.ytPendingVideoId || targetId;
            if (latestId !== targetId) {
              this.ytPlayer.loadVideoById(latestId);
            }
            if (this.muted) this.ytPlayer.mute();
            else {
              this.ytPlayer.unMute();
              this.ytPlayer.setVolume(80);
            }
            this.ytPlayer.playVideo();
            this.armWatchdog();
          },
          onStateChange: (ev: { data: number }) => {
            // 1 = PLAYING, 0 = ENDED, 2 = PAUSED, 3 = BUFFERING, 5 = CUED, -1 = UNSTARTED
            if (ev.data === 1) {
              this.ytPlaying = true;
              this.blocked = false;
              this.errorCode = null;
              this.clearWatchdog();
              if (this.ytPlayer?.getCurrentTime) {
                try {
                  const cur = this.ytPlayer.getCurrentTime();
                  if (typeof cur === 'number' && !Number.isNaN(cur)) {
                    this.ytLastReportedSec = cur;
                    this.ytLastPolledAt = performance.now();
                  }
                } catch {
                  // Ignore sync read errors
                }
              }
              this.emit();
            } else if (ev.data === 0) {
              // Ensure loop works on mobile WebViews that ignore playerVars.loop
              this.ytPlaying = false;
              try {
                this.ytPlayer?.seekTo?.(0, true);
                this.ytPlayer?.playVideo();
              } catch {
                // Ignore replay errors
              }
            } else if (ev.data === 3) {
              // Buffering — give it time before flagging blocked
              this.armWatchdog();
            } else if (ev.data === 2 || ev.data === 5 || ev.data === -1) {
              this.ytPlaying = false;
            }
          },
          onError: (ev?: { data?: number }) => {
            const code = typeof ev?.data === 'number' ? ev.data : null;
            this.errorCode = code;
            console.warn('[journey-audio] YouTube player error', code, targetId);
            this.destroyYouTubePlayer();
            onFallback();
          },
        },
      });
      this.configureYouTubeIframe();
      this.armWatchdog();
    };

    if (window.YT?.Player) {
      mountOrPlay();
      return;
    }

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      mountOrPlay();
    };

    if (!this.ytScriptLoading) {
      this.ytScriptLoading = true;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.referrerPolicy = 'strict-origin-when-cross-origin';
      script.onerror = () => {
        this.ytScriptLoading = false;
        this.errorCode = -1;
        console.warn('[journey-audio] Failed to load YouTube IFrame API');
        onFallback();
      };
      document.head.appendChild(script);
    } else {
      // API script already in flight; arm watchdog in case it is blocked by network/WebView
      this.armWatchdog();
    }
  }

  async playScene(sceneId: string, music: SceneMusicConfig): Promise<void> {
    if (!this.unlocked) return;
    const key = `${sceneId}:${music.audioSrc || ''}:${music.youtubeId || ''}`;
    if (key === this.currentKey) return;

    this.currentKey = key;
    this.currentMusic = music;
    this.sceneStartedAt = performance.now();
    this.blocked = false;
    this.errorCode = null;
    this.title = music.title || 'Ambient Score';
    this.artist = music.artist || 'Journey Synth';

    if (music.audioSrc) {
      this.stopYouTube();
      this.stopAmbientPad();
      this.mode = 'audio';
      this.playHtmlAudioCrossfade(music.audioSrc);
      this.emit();
      return;
    }

    if (music.youtubeId) {
      this.stopHtmlAudio();
      this.stopAmbientPad();
      this.mode = 'youtube';
      this.loadYouTubeVideo(music.youtubeId, () => {
        this.fallbackToAmbient(this.ytPendingChord || music.ambientChord || DEFAULT_CHORD);
      });
      this.emit();
      return;
    }

    this.stopHtmlAudio();
    this.stopYouTube();
    this.mode = 'ambient';
    this.startAmbientPad(music.ambientChord || DEFAULT_CHORD);
    this.emit();
  }

  stopAll(): void {
    this.currentKey = '';
    this.currentMusic = null;
    this.blocked = false;
    this.errorCode = null;
    this.stopHtmlAudio();
    this.stopYouTube();
    this.stopAmbientPad();
    this.mode = 'idle';
    this.emit();
  }
}

export const journeyAudio = new JourneyAudioEngine();
