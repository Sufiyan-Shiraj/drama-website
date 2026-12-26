import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type TouchEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  LayoutGrid,
  Play,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CachedImg } from '../components/CachedImg';
import { useDramaStore } from '../hooks/useDramaStore';
import { useTheme } from '../hooks/useTheme';
import { sortStringsAlpha } from '../lib/formatters';
import { journeyAudio } from '../journey/audioEngine';
import { JourneyStage } from '../journey/JourneyStage';
import { resolveSceneForDrama } from '../journey/sceneRegistry';
import type { JourneyOrder } from '../journey/types';

const ORDER_LABELS: Array<{ id: JourneyOrder; label: string }> = [
  { id: 'ranking-asc', label: 'Ranking (Best → Worst)' },
  { id: 'ranking-desc', label: 'Ranking (Worst → Best)' },
  { id: 'watch-asc', label: 'Watch Order (1 → N)' },
  { id: 'watch-desc', label: 'Reverse Watch Order' },
];

interface FlatSlide {
  dramaIdx: number;
  frameIdx: number;
  frameCount: number;
}

export function JourneyPage() {
  useTheme({ forceDarkSystemBars: true });
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { dramas, optionsMap, optionsByProperty, rankNumberMap, loading } = useDramaStore();

  const audioStatus = useSyncExternalStore(
    (cb) => journeyAudio.subscribe(cb),
    () => journeyAudio.getSnapshot()
  );

  const initialOrder = (searchParams.get('order') as JourneyOrder) || 'ranking-asc';
  const [order, setOrder] = useState<JourneyOrder>(
    ORDER_LABELS.some((o) => o.id === initialOrder) ? initialOrder : 'ranking-asc'
  );
  const [selectedGenre, setSelectedGenre] = useState<string>(searchParams.get('genre') || 'all');
  const [includeWatchlist, setIncludeWatchlist] = useState(false);
  const [started, setStarted] = useState(false);
  const [showLyrics, setShowLyrics] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpFilter, setJumpFilter] = useState<'all' | 'curated'>('all');
  const [scrollFraction, setScrollFraction] = useState(0);

  const trackRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startTime: number;
  } | null>(null);
  const [viewport, setViewport] = useState(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 800 }
  );

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    function onCloseOverlay(e: Event) {
      if (jumpOpen) {
        e.preventDefault();
        setJumpOpen(false);
      } else if (menuOpen) {
        e.preventDefault();
        setMenuOpen(false);
      }
    }
    window.addEventListener('drama-close-overlay', onCloseOverlay);
    return () => window.removeEventListener('drama-close-overlay', onCloseOverlay);
  }, [jumpOpen, menuOpen]);

  const unlockOrientation = useCallback(() => {
    try {
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { unlock?: () => void })
        | undefined;
      orientation?.unlock?.();
    } catch {
      // Ignore unsupported orientation unlock
    }
  }, []);

  useEffect(() => {
    journeyAudio.preloadYouTubeApi();
    return () => {
      journeyAudio.stopAll();
      unlockOrientation();
    };
  }, [unlockOrientation]);

  const handleExitJourney = useCallback(() => {
    journeyAudio.stopAll();
    unlockOrientation();
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  }, [navigate, unlockOrientation]);

  const isMobileLike = Math.min(viewport.w, viewport.h) < 768;
  const rotatePortraitMobile = isMobileLike && viewport.h > viewport.w;
  const landscapeCompact = isMobileLike;

  const stageShellStyle: CSSProperties | undefined = rotatePortraitMobile
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: '100dvh',
        height: '100dvw',
        paddingLeft: 'var(--safe-top)',
        paddingRight: 'var(--safe-bottom)',
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
        touchAction: menuOpen || jumpOpen ? 'auto' : 'none',
      }
    : undefined;

  const genreChoices = useMemo(() => {
    const opts = optionsByProperty.get('genres') || [];
    if (opts.length > 0) return sortStringsAlpha(opts.map((o) => o.name));
    const set = new Set<string>();
    for (const d of dramas) {
      for (const g of d.genres) set.add(g);
    }
    return sortStringsAlpha(Array.from(set));
  }, [optionsByProperty, dramas]);

  const journeyDramas = useMemo(() => {
    const base = dramas.filter((d) => {
      if (!includeWatchlist && d.watch_status !== 'Finished') return false;
      if (selectedGenre !== 'all' && !d.genres.includes(selectedGenre)) return false;
      return true;
    });

    const copy = [...base];
    copy.sort((a, b) => {
      if (order === 'ranking-asc') return (a.rank_position ?? 9e9) - (b.rank_position ?? 9e9);
      if (order === 'ranking-desc') return (b.rank_position ?? -9e9) - (a.rank_position ?? -9e9);
      if (order === 'watch-asc') return (a.watch_order ?? 9e9) - (b.watch_order ?? 9e9);
      return (b.watch_order ?? -9e9) - (a.watch_order ?? -9e9);
    });
    return copy;
  }, [dramas, includeWatchlist, selectedGenre, order]);

  const resolvedScenes = useMemo(
    () => journeyDramas.map((d) => resolveSceneForDrama(d)),
    [journeyDramas]
  );

  const { slides, dramaSlideStarts } = useMemo(() => {
    const flat: FlatSlide[] = [];
    const starts: number[] = [];
    for (let dIdx = 0; dIdx < resolvedScenes.length; dIdx += 1) {
      starts.push(flat.length);
      const frameCount = Math.max(1, resolvedScenes[dIdx].frames.length);
      for (let fIdx = 0; fIdx < frameCount; fIdx += 1) {
        flat.push({ dramaIdx: dIdx, frameIdx: fIdx, frameCount });
      }
    }
    return { slides: flat, dramaSlideStarts: starts };
  }, [resolvedScenes]);

  const totalCount = journeyDramas.length;
  const totalSlides = slides.length;
  const globalSlideFloat =
    totalSlides > 0 ? Math.min(totalSlides - 0.0001, Math.max(0, scrollFraction * totalSlides)) : 0;
  const currentSlideIdx = Math.min(Math.max(0, Math.floor(globalSlideFloat)), Math.max(0, totalSlides - 1));
  const currentSlide = slides[currentSlideIdx] || null;
  const activeIdx = currentSlide ? currentSlide.dramaIdx : 0;
  const sceneProgress = currentSlide
    ? Math.max(0, Math.min(0.9999, (globalSlideFloat - dramaSlideStarts[activeIdx]) / currentSlide.frameCount))
    : 0;

  const activeDrama = journeyDramas[activeIdx] || null;
  const activeScene = resolvedScenes[activeIdx] || null;
  const nextScene = resolvedScenes[activeIdx + 1] || null;

  useEffect(() => {
    if (!started || totalSlides === 0) return;
    let rafId = 0;

    const updateProgress = () => {
      rafId = 0;
      const trackEl = trackRef.current;
      if (!trackEl) return;
      const scrollable = Math.max(1, trackEl.scrollHeight - window.innerHeight);
      const raw = Math.max(0, Math.min(1, window.scrollY / scrollable));
      const next = Math.round(raw * 400) / 400;
      setScrollFraction((prev) => (prev === next ? prev : next));
    };

    const scheduleUpdate = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [started, totalSlides, order, selectedGenre, includeWatchlist]);

  useEffect(() => {
    if (!started || !activeScene) return;
    const timer = window.setTimeout(() => {
      void journeyAudio.playScene(activeScene.id, activeScene.music);
    }, 140);
    return () => window.clearTimeout(timer);
  }, [started, activeScene]);

  useEffect(() => {
    if (!started) return;
    for (const offset of [0, 1, 2]) {
      const upcoming = resolvedScenes[activeIdx + offset];
      if (!upcoming) continue;
      for (const f of upcoming.frames) {
        if (f.backdrop) {
          const img = new Image();
          img.src = f.backdrop;
          img.decode?.().catch(() => {});
        }
      }
    }
  }, [started, activeIdx, resolvedScenes]);

  const jumpToSlide = useCallback(
    (targetIdx: number) => {
      if (totalSlides === 0 || !trackRef.current) return;
      const clampedIdx = Math.max(0, Math.min(totalSlides - 1, targetIdx));
      const slide = slides[clampedIdx];
      let offsetInSlide = 0.5;
      if (slide && slide.frameCount > 1) {
        if (slide.frameIdx === 0) offsetInSlide = 0.58;
        else if (slide.frameIdx === slide.frameCount - 1) offsetInSlide = 0.42;
      }
      const scrollable = Math.max(1, trackRef.current.scrollHeight - window.innerHeight);
      const targetFraction = Math.min(0.996, (clampedIdx + offsetInSlide) / totalSlides);
      const isFarJump = Math.abs(clampedIdx - currentSlideIdx) > 3;
      window.scrollTo({
        top: Math.round(targetFraction * scrollable),
        behavior: isFarJump ? 'auto' : 'smooth',
      });
    },
    [totalSlides, slides, currentSlideIdx]
  );

  const jumpToIndex = useCallback(
    (dramaIndex: number) => {
      if (totalCount === 0) return;
      const clampedDrama = Math.max(0, Math.min(totalCount - 1, dramaIndex));
      const slideStart = dramaSlideStarts[clampedDrama] ?? 0;
      jumpToSlide(slideStart);
    },
    [totalCount, dramaSlideStarts, jumpToSlide]
  );

  useEffect(() => {
    if (!started) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setJumpOpen(false);
        setMenuOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        jumpToSlide(currentSlideIdx + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToSlide(currentSlideIdx - 1);
      } else if (e.key.toLowerCase() === 'm') {
        journeyAudio.setMuted(!journeyAudio.getSnapshot().muted);
      } else if (e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setJumpOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, currentSlideIdx, jumpToSlide]);

  function applyOrder(nextOrder: JourneyOrder) {
    setOrder(nextOrder);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('order', nextOrder);
    setSearchParams(nextParams, { replace: true });
    window.scrollTo({ top: 0 });
    setScrollFraction(0);
  }

  function applyGenre(nextGenre: string) {
    setSelectedGenre(nextGenre);
    const nextParams = new URLSearchParams(searchParams);
    if (nextGenre === 'all') nextParams.delete('genre');
    else nextParams.set('genre', nextGenre);
    setSearchParams(nextParams, { replace: true });
    window.scrollTo({ top: 0 });
    setScrollFraction(0);
  }

  async function handleStartJourney() {
    const firstScene = resolvedScenes[0];
    // Start audio directly inside the user tap gesture before any await
    void journeyAudio.unlock();
    if (firstScene) {
      void journeyAudio.playScene(firstScene.id, firstScene.music);
    }
    try {
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
        | undefined;
      await orientation?.lock?.('landscape');
    } catch {
      // Fall back silently to CSS 90deg landscape shell when browser disallows orientation lock
    }
    setStarted(true);
    window.scrollTo({ top: 0 });
    setScrollFraction(0);
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    if (menuOpen || jumpOpen || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
      startTime: Date.now(),
    };
  }

  function handleTouchMove(e: TouchEvent<HTMLDivElement>) {
    if (!rotatePortraitMobile || menuOpen || jumpOpen || !touchRef.current || e.touches.length !== 1) {
      return;
    }
    const t = e.touches[0];
    const dx = t.clientX - touchRef.current.lastX;
    const dy = t.clientY - touchRef.current.lastY;
    touchRef.current.lastX = t.clientX;
    touchRef.current.lastY = t.clientY;
    const delta = (dx - dy) * 2.0;
    if (Math.abs(delta) > 0.5) {
      window.scrollBy(0, delta);
    }
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start || menuOpen || jumpOpen || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dt = Date.now() - start.startTime;
    const totalDx = t.clientX - start.startX;
    const totalDy = t.clientY - start.startY;
    const visualDelta = rotatePortraitMobile ? totalDx - totalDy : -totalDy;
    if (dt < 340 && Math.abs(visualDelta) > 42) {
      jumpToSlide(currentSlideIdx + (visualDelta > 0 ? 1 : -1));
    }
  }

  const curatedCount = useMemo(
    () => resolvedScenes.filter((scene) => scene.isCustom).length,
    [resolvedScenes]
  );

  const filteredJumpDramas = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    return journeyDramas
      .map((drama, idx) => ({
        drama,
        idx,
        isCustom: resolvedScenes[idx]?.isCustom ?? false,
        frameCount: resolvedScenes[idx]?.frames.length ?? 0,
      }))
      .filter(({ drama, isCustom }) => {
        if (jumpFilter === 'curated' && !isCustom) return false;
        return !q || drama.title.toLowerCase().includes(q);
      });
  }, [journeyDramas, jumpFilter, jumpQuery, resolvedScenes]);

  const previewDrama = journeyDramas[0] || dramas[0] || null;
  const previewScene =
    resolvedScenes[0] || (previewDrama ? resolveSceneForDrama(previewDrama) : null);
  const previewBackdrop =
    previewScene?.frames[0]?.backdrop || previewDrama?.cover_path || previewDrama?.cover_thumb_path || '';

  if (loading && dramas.length === 0) {
    return (
      <div className="theme-canvas flex min-h-screen items-center justify-center">
        <div className="font-mono-num text-xs uppercase tracking-[0.2em] opacity-75">
          Entering world...
        </div>
      </div>
    );
  }

  if (!started) {
    return (
      <div
        style={stageShellStyle}
        className={
          rotatePortraitMobile
            ? 'theme-canvas z-10 flex flex-col justify-between overflow-hidden px-6 py-4'
            : 'theme-canvas fixed inset-0 z-10 flex flex-col justify-between overflow-hidden px-6 py-6 sm:px-12 sm:py-8'
        }
      >
        {previewBackdrop ? (
          <CachedImg
            src={previewBackdrop}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-40"
          />
        ) : null}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(16, 46, 48, 0.45) 0%, rgba(7, 16, 18, 0.94) 85%)',
          }}
        />

        <div
          style={!rotatePortraitMobile ? { paddingTop: 'var(--safe-top)' } : undefined}
          className="relative z-10 flex items-center justify-between"
        >
          <button
            type="button"
            onClick={handleExitJourney}
            className="inline-flex items-center gap-1.5 font-mono-num text-xs uppercase tracking-[0.2em] text-white/80 transition hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back to Ranking</span>
          </button>
        </div>

        <div className="relative z-10 mx-auto my-auto max-w-xl text-center">
          <div className="mb-2 inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-[0.26em] text-amber-300/85">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Journey Mode</span>
          </div>

          <h1
            className={
              landscapeCompact
                ? 'font-display text-3xl font-bold tracking-tight text-white'
                : 'font-display text-4xl font-bold tracking-tight text-white sm:text-6xl'
            }
          >
            Step Inside Every World
          </h1>

          <div className={landscapeCompact ? 'mt-4 flex flex-wrap items-center justify-center gap-3' : 'mt-7 flex flex-wrap items-center justify-center gap-3'}>
            <button
              type="button"
              onClick={() => void handleStartJourney()}
              disabled={totalCount === 0}
              style={{ backgroundColor: '#f0bc6e', color: '#102a2c' }}
              className={
                landscapeCompact
                  ? 'inline-flex items-center gap-2 rounded-full px-6 py-2 text-xs font-bold shadow-2xl transition hover:brightness-105 disabled:opacity-50'
                  : 'inline-flex items-center gap-2.5 rounded-full px-8 py-3 text-sm font-bold shadow-2xl transition hover:scale-[1.03] hover:brightness-105 disabled:opacity-50'
              }
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Begin ({totalCount})</span>
            </button>
          </div>
        </div>

        <div className="relative z-10 text-center font-mono-num text-[10px] uppercase tracking-[0.22em] text-white/45">
          {previewDrama ? (
            landscapeCompact ? (
              <span>{previewDrama.title} · Swipe or tap arrows to wander</span>
            ) : (
              <span>{previewDrama.title} · Scroll, arrows, or Space to wander · Press J for index</span>
            )
          ) : (
            ''
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#071012] text-white">
      <div
        ref={trackRef}
        style={{ height: `${Math.max(1, totalSlides) * 52}vh` }}
        className="w-full"
        aria-hidden="true"
      />

      {/* Full-Bleed Living Widescreen Viewport (rotated 90deg cleanly on portrait mobile) */}
      <div
        style={stageShellStyle}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={rotatePortraitMobile ? 'z-10 overflow-hidden bg-[#071012] text-white' : 'fixed inset-0 z-10 overflow-hidden'}
      >
        {activeDrama && activeScene ? (
          <JourneyStage
            key={activeDrama.id}
            drama={activeDrama}
            scene={activeScene}
            nextEntranceBridge={nextScene?.entrance.bridge}
            rankNumber={rankNumberMap.get(activeDrama.id)}
            sceneProgress={sceneProgress}
            isFirstScene={activeIdx === 0}
            isLastScene={activeIdx >= totalCount - 1}
            optionsMap={optionsMap}
            showLyrics={showLyrics}
            landscapeCompact={landscapeCompact}
            onSelectGenre={(g) => applyGenre(g)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-slate-200">No scenes match the current genre filter.</p>
            <button
              type="button"
              onClick={() => {
                applyGenre('all');
                setIncludeWatchlist(true);
              }}
              className="rounded-full bg-amber-300 px-4 py-1.5 text-xs font-semibold text-slate-900"
            >
              Reset Filter
            </button>
          </div>
        )}

        {/* Always-accessible Back + Menu + Audio controls */}
        <div
          style={
            rotatePortraitMobile
              ? { left: 'calc(var(--safe-top) + 0.875rem)' }
              : landscapeCompact
                ? { left: 'calc(var(--safe-left) + 0.875rem)', top: 'calc(var(--safe-top) + 0.75rem)' }
                : { top: 'calc(var(--safe-top) + 1.25rem)' }
          }
          className={
            landscapeCompact
              ? 'absolute left-3.5 top-3 z-30 flex items-center gap-1.5'
              : 'absolute left-6 top-5 z-30 flex items-center gap-2'
          }
        >
          <button
            type="button"
            onClick={handleExitJourney}
            aria-label="Back to Drama Ranking"
            title="Back to Drama Ranking"
            className={
              landscapeCompact
                ? 'inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-black/40 px-2.5 font-mono-num text-[10px] font-semibold uppercase tracking-[0.14em] text-white/90 backdrop-blur-sm transition hover:border-amber-300/60 hover:text-amber-200'
                : 'inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3 font-mono-num text-[11px] font-semibold uppercase tracking-[0.16em] text-white/90 backdrop-blur-sm transition hover:border-amber-300/60 hover:text-amber-200'
            }
          >
            <ChevronLeft className={landscapeCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Journey controls"
            title="Menu (Order, Genre, Lyrics, Audio)"
            className={
              landscapeCompact
                ? 'inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white/80 backdrop-blur-sm transition hover:border-white/40 hover:text-white'
                : 'inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white/80 backdrop-blur-sm transition hover:border-white/40 hover:text-white'
            }
          >
            <SlidersHorizontal className={landscapeCompact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (audioStatus.blocked) {
                journeyAudio.retryPlayback();
              } else if (audioStatus.mode === 'ambient' && activeScene?.music.youtubeId) {
                journeyAudio.retryPlayback();
              } else {
                journeyAudio.setMuted(!audioStatus.muted);
              }
            }}
            aria-label={
              audioStatus.blocked
                ? 'Tap to play song'
                : audioStatus.muted
                  ? 'Unmute song'
                  : 'Mute song'
            }
            title={
              audioStatus.blocked
                ? 'Autoplay blocked — tap to start song'
                : audioStatus.errorCode !== null
                  ? `Fallback audio (YouTube error ${audioStatus.errorCode}) — tap to retry`
                  : audioStatus.muted
                    ? 'Unmute song (M)'
                    : 'Mute song (M)'
            }
            className={
              landscapeCompact
                ? 'inline-flex h-8 items-center gap-1 px-2 text-white/80 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition hover:text-amber-200'
                : 'inline-flex h-9 items-center gap-1.5 px-2.5 text-white/80 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition hover:text-amber-200'
            }
          >
            {audioStatus.muted ? (
              <VolumeX className={landscapeCompact ? 'h-3.5 w-3.5 text-rose-300' : 'h-4 w-4 text-rose-300'} />
            ) : (
              <Volume2
                className={
                  landscapeCompact
                    ? `h-3.5 w-3.5 ${audioStatus.blocked ? 'animate-pulse text-amber-300' : 'text-amber-300'}`
                    : `h-4 w-4 ${audioStatus.blocked ? 'animate-pulse text-amber-300' : 'text-amber-300'}`
                }
              />
            )}
            <span className="font-mono-num text-[10.5px] uppercase tracking-[0.16em]">
              {audioStatus.blocked
                ? 'Tap Audio'
                : audioStatus.muted
                  ? 'Muted'
                  : audioStatus.mode === 'ambient' && activeScene?.music.youtubeId
                    ? audioStatus.errorCode !== null
                      ? `Retry (${audioStatus.errorCode})`
                      : 'Ambient'
                    : 'Sound'}
            </span>
          </button>

          {selectedGenre !== 'all' ? (
            <button
              type="button"
              onClick={() => applyGenre('all')}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-black/45 px-2.5 py-1 font-mono-num text-[10px] uppercase tracking-wider text-amber-200 backdrop-blur-sm hover:bg-black/70"
              title="Clear genre filter"
            >
              <span>{selectedGenre}</span>
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        {/* Bottom-Left Chapter Index Trigger */}
        <button
          type="button"
          onClick={() => setJumpOpen(true)}
          aria-label="Open drama chapter index"
          title="Jump to drama (J)"
          style={
            rotatePortraitMobile
              ? { left: 'calc(var(--safe-top) + 0.875rem)' }
              : landscapeCompact
                ? { left: 'calc(var(--safe-left) + 0.875rem)' }
                : undefined
          }
          className={
            landscapeCompact
              ? 'absolute bottom-3 left-3.5 z-30 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 font-mono-num text-[10px] tracking-[0.16em] text-white/85 backdrop-blur-md transition hover:border-amber-300/50 hover:text-amber-200'
              : 'absolute bottom-6 left-6 z-30 flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 font-mono-num text-[11px] tracking-[0.18em] text-white/85 backdrop-blur-md transition hover:border-amber-300/50 hover:text-amber-200'
          }
        >
          <Compass className="h-3.5 w-3.5 text-amber-300/90" />
          <span>
            Chapters{' '}
            {totalCount > 0
              ? `${String(activeIdx + 1).padStart(2, '0')} / ${String(totalCount).padStart(2, '0')}`
              : '00 / 00'}
          </span>
        </button>

        {/* Bottom-Right One-Tap Slide Stepper (Prev / Next) */}
        {totalSlides > 1 ? (
          <div
            style={
              rotatePortraitMobile
                ? { right: 'calc(var(--safe-bottom) + 1rem)' }
                : landscapeCompact
                  ? { right: 'calc(var(--safe-right) + 1rem)' }
                  : undefined
            }
            className={
              landscapeCompact
                ? 'absolute bottom-2.5 right-4 z-30 flex items-center gap-1.5'
                : 'absolute bottom-5 right-8 z-30 flex items-center gap-2'
            }
          >
            <button
              type="button"
              disabled={currentSlideIdx <= 0}
              onClick={() => jumpToSlide(currentSlideIdx - 1)}
              aria-label="Previous slide"
              title="Previous slide (Arrow Left / Up)"
              className={
                landscapeCompact
                  ? 'inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/85 backdrop-blur-sm transition hover:border-amber-300/60 hover:text-amber-200 disabled:opacity-30'
                  : 'inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/85 backdrop-blur-sm transition hover:border-amber-300/60 hover:text-amber-200 disabled:opacity-30'
              }
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono-num text-[10px] tracking-[0.14em] text-white/60">
              {String(currentSlideIdx + 1).padStart(2, '0')}/{String(totalSlides).padStart(2, '0')}
            </span>
            <button
              type="button"
              disabled={currentSlideIdx >= totalSlides - 1}
              onClick={() => jumpToSlide(currentSlideIdx + 1)}
              aria-label="Next slide"
              title="Next slide (Arrow Right / Down / Space)"
              className={
                landscapeCompact
                  ? 'inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/85 backdrop-blur-sm transition hover:border-amber-300/60 hover:text-amber-200 disabled:opacity-30'
                  : 'inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/85 backdrop-blur-sm transition hover:border-amber-300/60 hover:text-amber-200 disabled:opacity-30'
              }
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Right-Edge Minimal Hairline Chapter Ticks */}
        {totalCount > 1 ? (
          <nav
            aria-label="Chapter ticks"
            className="absolute right-2 top-1/2 z-30 flex -translate-y-1/2 flex-col items-end gap-1"
          >
            {journeyDramas.map((d, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => jumpToIndex(idx)}
                  title={d.title}
                  aria-label={`Jump to ${d.title}`}
                  className={`h-[2px] rounded-full transition-all duration-300 ${
                    active
                      ? landscapeCompact
                        ? 'w-3.5 bg-amber-300'
                        : 'w-5 bg-amber-300'
                      : landscapeCompact
                        ? 'w-1.5 bg-white/25 hover:w-3 hover:bg-white/70'
                        : 'w-2 bg-white/25 hover:w-3.5 hover:bg-white/70'
                  }`}
                />
              );
            })}
          </nav>
        ) : null}

        {/* Minimalist Popover Drawer (shown ONLY when toggled by the user) */}
        {menuOpen ? (
          <div
            className="absolute inset-0 z-40"
            onClick={() => setMenuOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Jump to Drama"
              onClick={(e) => e.stopPropagation()}
              className={
                landscapeCompact
                  ? 'animate-popover absolute left-3.5 top-12 max-h-[78%] w-72 space-y-2.5 overflow-y-auto rounded-2xl border border-white/15 bg-[#0e2225]/92 p-3 text-xs text-white shadow-2xl backdrop-blur-md'
                  : 'animate-popover absolute left-6 top-16 w-72 space-y-3.5 rounded-2xl border border-white/15 bg-[#0e2225]/92 p-4 text-xs text-white shadow-2xl backdrop-blur-md'
              }
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="font-display text-sm font-semibold">Journey</span>
                <Link
                  to="/"
                  onClick={() => unlockOrientation()}
                  className="inline-flex items-center gap-1 rounded-full border border-white/20 px-2.5 py-1 font-mono-num text-[10.5px] uppercase tracking-wider text-slate-200 hover:border-amber-300/60 hover:text-amber-200"
                >
                  <LayoutGrid className="h-3 w-3" />
                  <span>Classic</span>
                </Link>
              </div>

              <div>
                <label className="mb-1 block font-mono-num text-[10px] uppercase tracking-wider text-slate-400">
                  Order
                </label>
                <select
                  value={order}
                  onChange={(e) => applyOrder(e.target.value as JourneyOrder)}
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {ORDER_LABELS.map((item) => (
                    <option key={item.id} value={item.id} className="bg-[#133638] text-white">
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-mono-num text-[10px] uppercase tracking-wider text-slate-400">
                  Genre
                </label>
                <select
                  value={selectedGenre}
                  onChange={(e) => applyGenre(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="all" className="bg-[#133638] text-white">
                    All Genres ({totalCount})
                  </option>
                  {genreChoices.map((g) => (
                    <option key={g} value={g} className="bg-[#133638] text-white">
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIncludeWatchlist((v) => !v);
                    window.scrollTo({ top: 0 });
                    setScrollFraction(0);
                  }}
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-center font-medium transition ${
                    includeWatchlist
                      ? 'border-amber-300/55 bg-amber-300/15 text-amber-100'
                      : 'border-white/15 bg-black/30 text-slate-200'
                  }`}
                >
                  {includeWatchlist ? '+ Watchlist On' : 'Watched Only'}
                </button>

                <button
                  type="button"
                  onClick={() => journeyAudio.setMuted(!audioStatus.muted)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-slate-200 hover:border-white/35"
                >
                  {audioStatus.muted ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-300" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  <span>{audioStatus.muted ? 'Muted' : 'Sound'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setShowLyrics((v) => !v)}
                  className="text-[11px] text-slate-300 hover:text-white"
                >
                  Lyrics: <span className="font-semibold text-amber-200">{showLyrics ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setJumpOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
                >
                  <Compass className="h-3 w-3" />
                  <span>Index ({totalCount})</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Minimal Chapter Jump Index Modal */}
        {jumpOpen ? (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
            onClick={() => setJumpOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Jump to Drama"
              onClick={(e) => e.stopPropagation()}
              className={
                landscapeCompact
                  ? 'animate-modal-in flex max-h-[90%] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e2225]/95 text-white shadow-2xl'
                  : 'animate-modal-in flex max-h-[75%] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e2225]/95 text-white shadow-2xl'
              }
            >
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-amber-300" />
                  <span className="font-display text-sm font-semibold">Jump to Drama</span>
                </div>
                <button
                  type="button"
                  onClick={() => setJumpOpen(false)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 border-b border-white/10 p-2.5">
                <input
                  type="text"
                  value={jumpQuery}
                  onChange={(e) => setJumpQuery(e.target.value)}
                  placeholder="Search title..."
                  autoFocus={!landscapeCompact}
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-amber-300/60 focus:outline-none"
                />
                {curatedCount > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setJumpFilter('all')}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        jumpFilter === 'all'
                          ? 'bg-amber-300/20 text-amber-200'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      All ({journeyDramas.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setJumpFilter('curated')}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                        jumpFilter === 'curated'
                          ? 'bg-amber-300/20 text-amber-200'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      Curated Worlds ({curatedCount})
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="flex-1 overflow-y-auto p-2">
                {filteredJumpDramas.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-slate-400">
                    No matching dramas.
                  </div>
                ) : (
                  filteredJumpDramas.map(({ drama, idx, isCustom, frameCount }) => {
                    const isCurrent = idx === activeIdx;
                    const rank = rankNumberMap.get(drama.id);
                    return (
                      <button
                        key={drama.id}
                        type="button"
                        onClick={() => {
                          setJumpOpen(false);
                          jumpToIndex(idx);
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition ${
                          isCurrent ? 'bg-amber-300/20 text-amber-100' : 'text-slate-200 hover:bg-white/8'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">{drama.title}</span>
                            {isCustom ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/35 bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                                <Sparkles className="h-2.5 w-2.5" />
                                {frameCount > 1 ? `${frameCount} scenes` : 'Curated'}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono-num text-[10px] text-slate-400">
                            {rank !== undefined ? <span>Rank #{rank}</span> : null}
                            {drama.watch_order !== null ? <span>Order #{drama.watch_order}</span> : null}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
