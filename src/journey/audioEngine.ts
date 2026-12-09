import type { SceneMusicConfig } from './types';

export type AudioSourceMode = 'idle' | 'audio' | 'youtube' | 'ambient';

export interface AudioStatusSnapshot {
  unlocked: boolean;
  muted: boolean;
  mode: AudioSourceMode;
  title: string;
  artist: string;
}

interface YTPlayerLike {
  loadVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (v: number) => void;
  getCurrentTime?: () => number;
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
            onError?: () => void;
          };
        }
      ) => YTPlayerLike;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const DEFAULT_CHORD = [220, 277.18, 329.63, 440];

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

  private unlocked = false;
  private muted = false;
  private mode: AudioSourceMode = 'idle';
  private title = '';
  private artist = '';
  private currentKey = '';
  private sceneStartedAt = performance.now();
  private listeners = new Set<() => void>();
  private snapshot: AudioStatusSnapshot = {
    unlocked: false,
    muted: false,
    mode: 'idle',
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
            return raw;
          }
        } catch {
          // Fallback to elapsed clock
        }
      }
      // Smoothly interpolate between throttled YouTube IFrame polls
      const interp =
        this.ytLastReportedSec + (this.ytPlaying ? Math.min(0.6, (now - this.ytLastPolledAt) / 1000) : 0);
      return Math.max(0, interp);
    }
    return Math.max(0, (performance.now() - this.sceneStartedAt) / 1000);
  }

  async unlock(): Promise<void> {
    this.unlocked = true;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.22;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx?.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
    this.emit();
  }

  setMuted(next: boolean): void {
    this.muted = next;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(next ? 0 : 0.22, this.ctx.currentTime, 0.15);
    }
    if (this.audioA) this.audioA.muted = next;
    if (this.audioB) this.audioB.muted = next;
    if (this.ytPlayer && this.ytReady) {
      try {
        if (next) this.ytPlayer.mute();
        else this.ytPlayer.unMute();
      } catch {
        // Ignore if YT not loaded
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

  private stopYouTube() {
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

  private startAmbientPad(chord: number[]) {
    this.stopAmbientPad();
    if (!this.ctx || !this.masterGain) return;

    const ctx = this.ctx;
    const master = this.masterGain;
    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    padGain.gain.exponentialRampToValueAtTime(0.45, ctx.currentTime + 1.4);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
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
      voiceGain.gain.value = 1 / (freqs.length * 2.2);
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
      // Fallback to ambient if browser blocks external track
    });

    const started = performance.now();
    const duration = 900;
    const startOutgoingVol = outgoing.volume;

    this.fadeTimer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / duration);
      incoming.volume = 0.72 * t;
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

  private loadYouTubeVideo(videoId: string, onFallback: () => void) {
    if (typeof window === 'undefined') return;
    if (!this.ytContainer) {
      const el = document.createElement('div');
      el.id = 'drama-journey-yt-audio';
      el.style.position = 'fixed';
      el.style.width = '1px';
      el.style.height = '1px';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      el.style.bottom = '0';
      el.style.right = '0';
      document.body.appendChild(el);
      this.ytContainer = el;
    }

    const mountOrPlay = () => {
      if (!window.YT?.Player || !this.ytContainer) return;
      if (this.ytPlayer && this.ytReady) {
        this.ytPlaying = false;
        this.ytLastReportedSec = 0;
        this.ytLastPolledAt = performance.now();
        this.ytPlayer.loadVideoById(videoId);
        if (this.muted) this.ytPlayer.mute();
        else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(68);
        }
        this.ytPlayer.playVideo();
        return;
      }
      this.ytPlayer = new window.YT.Player(this.ytContainer, {
        width: 1,
        height: 1,
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          loop: 1,
          playlist: videoId,
        },
        events: {
          onReady: () => {
            this.ytReady = true;
            if (!this.ytPlayer) return;
            if (this.muted) this.ytPlayer.mute();
            else {
              this.ytPlayer.unMute();
              this.ytPlayer.setVolume(68);
            }
            this.ytPlayer.playVideo();
          },
          onStateChange: (ev: { data: number }) => {
            // 1 = YT.PlayerState.PLAYING
            this.ytPlaying = ev.data === 1;
            if (this.ytPlaying && this.ytPlayer?.getCurrentTime) {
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
          },
          onError: () => {
            this.ytPlaying = false;
            onFallback();
          },
        },
      });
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
      script.onerror = () => onFallback();
      document.head.appendChild(script);
    }
  }

  async playScene(sceneId: string, music: SceneMusicConfig): Promise<void> {
    if (!this.unlocked) return;
    const key = `${sceneId}:${music.audioSrc || ''}:${music.youtubeId || ''}`;
    if (key === this.currentKey) return;

    this.currentKey = key;
    this.sceneStartedAt = performance.now();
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
        this.mode = 'ambient';
        this.startAmbientPad(music.ambientChord || DEFAULT_CHORD);
        this.emit();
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
    this.stopHtmlAudio();
    this.stopYouTube();
    this.stopAmbientPad();
    this.mode = 'idle';
    this.emit();
  }
}

export const journeyAudio = new JourneyAudioEngine();
