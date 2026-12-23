import { useEffect, useRef, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { CachedImg } from '../components/CachedImg';
import { extractNotePlainText } from '../lib/formatters';
import type { Drama, DramaOption } from '../lib/types';
import { BridgeOverlay } from './BridgeOverlay';
import { CharacterCutouts } from './CharacterCutouts';
import { LyricsRail } from './LyricsRail';
import { ParticleCanvas } from './ParticleCanvas';
import type { ResolvedScene, SpatialAnchor } from './types';

interface JourneyStageProps {
  drama: Drama;
  scene: ResolvedScene;
  nextEntranceBridge?: ResolvedScene['entrance']['bridge'];
  rankNumber?: number;
  sceneProgress: number; // 0..1 across this drama's scroll window
  isFirstScene: boolean;
  isLastScene: boolean;
  optionsMap: Map<string, DramaOption>;
  showLyrics: boolean;
  landscapeCompact?: boolean;
  onSelectGenre: (genre: string) => void;
}

function getAnchorSurfaceStyle(surface: SpatialAnchor['surface']): CSSProperties {
  switch (surface) {
    case 'wood':
      return {
        color: '#fdf0d5',
        textShadow: '0 3px 20px rgba(8, 4, 2, 0.96), 0 1px 4px rgba(0, 0, 0, 0.95)',
      };
    case 'glass':
      return {
        color: '#f4fbfc',
        textShadow: '0 3px 22px rgba(4, 12, 18, 0.98), 0 1px 4px rgba(0, 0, 0, 0.96)',
      };
    case 'stone':
      return {
        color: '#f8fafc',
        textShadow: '0 3px 20px rgba(6, 10, 16, 0.98), 0 1px 4px rgba(0, 0, 0, 0.96)',
      };
    case 'paper':
      return {
        color: '#fff8ec',
        textShadow: '0 3px 20px rgba(10, 8, 6, 0.96), 0 1px 4px rgba(0, 0, 0, 0.94)',
      };
    default:
      return {
        color: '#ffffff',
        textShadow: '0 3px 22px rgba(2, 8, 12, 0.98), 0 1px 5px rgba(0, 0, 0, 0.96)',
      };
  }
}

function getDiegeticAccentColor(surface: SpatialAnchor['surface']): string {
  switch (surface) {
    case 'wood':
      return '#fde6b8';
    case 'stone':
      return '#e2e8f0';
    case 'glass':
      return '#cffafe';
    case 'paper':
      return '#fef3c7';
    default:
      return '#f8fafc';
  }
}

export function JourneyStage({
  drama,
  scene,
  nextEntranceBridge,
  rankNumber,
  sceneProgress,
  isFirstScene,
  isLastScene,
  showLyrics,
  landscapeCompact = false,
  onSelectGenre,
}: JourneyStageProps) {
  const pointerRef = useRef({ x: 0, y: 0 });
  const bgLayerRef = useRef<HTMLDivElement>(null);
  const tintLayerRef = useRef<HTMLDivElement>(null);
  const anchorRefs = useRef<Record<string, HTMLElement | null>>({});

  const frames = scene.frames;
  const frameCount = Math.max(1, frames.length);
  const clamped = Math.max(0, Math.min(0.9999, sceneProgress));
  const frameIdx = Math.min(frameCount - 1, Math.max(0, Math.floor(clamped * frameCount)));
  const frameLocalProgress = clamped * frameCount - frameIdx;
  const activeFrame = frames[frameIdx] || frames[0];

  const backdropSrc = activeFrame?.backdrop || drama.cover_path || drama.cover_thumb_path || '';
  const shown = new Set(activeFrame?.dataShown || ['rank', 'title', 'genres', 'tags', 'note']);
  const noteText = extractNotePlainText(drama.note);

  const vanishing = activeFrame?.vanishingPoint || { x: 50, y: 50 };
  const anchors = activeFrame?.anchors || {};

  const titleAnchor: SpatialAnchor = anchors.title || {
    x: 28,
    y: 25,
    z: 0.6,
    rotateY: 8,
    surface: 'mist',
  };
  const genresAnchor: SpatialAnchor = anchors.genres || {
    x: 24,
    y: 58,
    z: 0.88,
    rotateY: 11,
    surface: 'glass',
  };
  const tagsAnchor: SpatialAnchor = anchors.tags || {
    x: 74,
    y: 58,
    z: 0.84,
    rotateY: -11,
    surface: 'stone',
  };
  const castAnchor: SpatialAnchor = anchors.cast || {
    x: 74,
    y: 35,
    z: 0.72,
    rotateY: -9,
    surface: 'glass',
  };
  const noteAnchor: SpatialAnchor = anchors.note || {
    x: 48,
    y: 74,
    z: 1.0,
    rotateX: 4,
    surface: 'mist',
  };

  function buildSpatialTransform(anchor: SpatialAnchor, px: number, py: number): string {
    const z = anchor.z;
    const centerPullX = (vanishing.x - anchor.x) * 0.24 * z;
    const centerPullY = (vanishing.y - anchor.y) * 0.16 * z;
    const moveX = -px * 22 * z + px * centerPullX;
    const moveY = -py * 14 * z + py * centerPullY;
    const ry = (anchor.rotateY ?? 0) + px * 3.5 * z;
    const rx = (anchor.rotateX ?? 0) - py * 2.5 * z;
    return `translate(-50%, -50%) translate3d(${moveX.toFixed(1)}px, ${moveY.toFixed(1)}px, 0) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg)`;
  }

  const latestRef = useRef({ sceneProgress, buildSpatialTransform, titleAnchor, genresAnchor, tagsAnchor, castAnchor, noteAnchor });
  latestRef.current = { sceneProgress, buildSpatialTransform, titleAnchor, genresAnchor, tagsAnchor, castAnchor, noteAnchor };

  // Pre-decode all frames in this scene so frame-switching on scroll never stalls
  useEffect(() => {
    for (const f of scene.frames) {
      if (!f.backdrop) continue;
      const img = new Image();
      img.src = f.backdrop;
      img.decode?.().catch(() => {});
    }
  }, [scene]);

  // Zero-re-render GPU compositor parallax loop via direct DOM refs (desktop only to keep mobile crisp & light)
  useEffect(() => {
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;
    let hasPointerMoved = false;
    let lastIdleTick = 0;
    const startTime = performance.now();

    function onMouseMove(e: MouseEvent) {
      hasPointerMoved = true;
      targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    }

    function onOrientation(e: DeviceOrientationEvent) {
      if (hasPointerMoved) return;
      if (e.gamma !== null && e.beta !== null) {
        targetX = Math.max(-1, Math.min(1, e.gamma / 28));
        targetY = Math.max(-1, Math.min(1, (e.beta - 45) / 28));
      }
    }

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    function animate(now: number) {
      if (prefersReduced || landscapeCompact) {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
        if (bgLayerRef.current) {
          bgLayerRef.current.style.transform = `translate3d(0px, 0px, 0) scale(${((landscapeCompact ? 1.01 : 1.06) + latestRef.current.sceneProgress * 0.035).toFixed(4)})`;
        }
        return;
      }
      if (!document.hidden) {
        if (!hasPointerMoved && now - lastIdleTick >= 32) {
          lastIdleTick = now;
          const elapsed = (now - startTime) / 1000;
          targetX = Math.sin(elapsed * 0.35) * 0.35;
          targetY = Math.cos(elapsed * 0.25) * 0.24;
        }
        curX += (targetX - curX) * 0.08;
        curY += (targetY - curY) * 0.08;
        pointerRef.current.x = curX;
        pointerRef.current.y = curY;

        const { sceneProgress: sp, buildSpatialTransform: bst, titleAnchor: ta, genresAnchor: ga, tagsAnchor: tga, castAnchor: ca, noteAnchor: na } = latestRef.current;
        if (bgLayerRef.current) {
          bgLayerRef.current.style.transform = `translate3d(${(-curX * 14).toFixed(1)}px, ${(-curY * 9).toFixed(1)}px, 0) scale(${(1.06 + sp * 0.045).toFixed(4)})`;
        }
        if (tintLayerRef.current) {
          tintLayerRef.current.style.transform = `translate3d(${(-curX * 22).toFixed(1)}px, ${(-curY * 14).toFixed(1)}px, 0)`;
        }
        const pairs: Array<[string, SpatialAnchor]> = [
          ['title', ta],
          ['genres', ga],
          ['tags', tga],
          ['cast', ca],
          ['note', na],
        ];
        for (const [key, anc] of pairs) {
          const el = anchorRefs.current[key];
          if (el) el.style.transform = bst(anc, curX, curY);
        }
      }
      rafId = window.requestAnimationFrame(animate);
    }

    rafId = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [landscapeCompact]);

  const stormBoost =
    (scene.entrance.effect === 'blizzard-whiteout' && sceneProgress < 0.2) ||
    (scene.exit.effect === 'snow-burial' && sceneProgress > 0.8 && !isLastScene)
      ? sceneProgress < 0.2
        ? 1 - sceneProgress / 0.2
        : (sceneProgress - 0.8) / 0.2
      : 0;

  const titlePos = {
    x: titleAnchor.x,
    y: landscapeCompact && titleAnchor.x < 50 ? Math.max(33, titleAnchor.y) : titleAnchor.y,
  };
  const genresPos = { x: genresAnchor.x, y: genresAnchor.y };
  const tagsPos = { x: tagsAnchor.x, y: tagsAnchor.y };
  const castPos = { x: castAnchor.x, y: castAnchor.y };
  const notePos = {
    x: noteAnchor.x,
    y: landscapeCompact ? Math.min(70, noteAnchor.y) : noteAnchor.y,
  };
  const edgePad = landscapeCompact ? 125 : 185;

  return (
    <div
      style={{ backgroundColor: scene.palette[0] }}
      className="relative h-full w-full overflow-hidden select-none"
    >
      {/* Layer 1: Full-Bleed Widescreen Cinema Plane */}
      <div
        ref={bgLayerRef}
        className={landscapeCompact ? 'absolute inset-0 will-change-transform' : 'absolute -inset-[6%] will-change-transform'}
        style={{
          transform: `translate3d(${(-pointerRef.current.x * 14).toFixed(1)}px, ${(-pointerRef.current.y * 9).toFixed(1)}px, 0) scale(${((landscapeCompact ? 1.01 : 1.06) + sceneProgress * 0.035).toFixed(4)})`,
        }}
      >
        {frames.length > 0 && frames.some((f) => f.backdrop) ? (
          frames.map((frame, idx) =>
            frame.backdrop ? (
              <CachedImg
                key={`${frame.backdrop}-${idx}`}
                src={frame.backdrop}
                alt={drama.title}
                decoding="async"
                style={{ opacity: idx === frameIdx ? 1 : 0 }}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300"
              />
            ) : null
          )
        ) : backdropSrc ? (
          <CachedImg
            src={backdropSrc}
            alt={drama.title}
            decoding="async"
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div
            style={{
              background: `linear-gradient(155deg, ${scene.palette[0]} 0%, ${scene.palette[1]} 100%)`,
            }}
            className="h-full w-full"
          />
        )}
      </div>

      {/* Layer 2: World Atmosphere Wash */}
      <div
        className="pointer-events-none absolute -inset-[5%]"
        style={{
          backgroundColor: scene.overlay.color,
          opacity: Math.min(0.2, scene.overlay.opacity * 0.72),
        }}
      />
      {activeFrame?.midgroundTint ? (
        <div
          ref={tintLayerRef}
          className="pointer-events-none absolute -inset-[5%] will-change-transform"
          style={{
            background: activeFrame.midgroundTint,
            transform: landscapeCompact
              ? 'none'
              : `translate3d(${(-pointerRef.current.x * 22).toFixed(1)}px, ${(-pointerRef.current.y * 14).toFixed(1)}px, 0)`,
          }}
        />
      ) : null}

      {/* Gentle lens perimeter depth shadow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(5, 12, 14, 0.68) 100%), linear-gradient(to top, rgba(5, 12, 14, 0.68) 0%, transparent 32%)',
        }}
      />

      {/* Layer 3: Extracted Photographic Character Cutout Plane */}
      <CharacterCutouts
        characters={activeFrame?.characters || []}
        frameProgress={frameLocalProgress}
      />

      {/* Layer 4: Atmospheric Weather Particles */}
      <div className="pointer-events-none absolute -inset-[5%]">
        <ParticleCanvas
          kind={scene.particles}
          intensity={landscapeCompact ? Math.min(0.62, scene.particleIntensity) : scene.particleIntensity}
          stormBoost={stormBoost}
          pointerRef={pointerRef}
        />
      </div>

      {/* Layer 5: Diegetic In-World Spatial Objects (desktop & mobile widescreen) */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{ perspective: '1100px' }}
      >
        {/* Title & Rank anchored cleanly in open space without boxed borders */}
        {shown.has('title') ? (
          <div
            ref={(el) => {
              anchorRefs.current.title = el;
            }}
            style={{
              left:
                titlePos.x <= 24
                  ? `max(${edgePad}px, ${titlePos.x}%)`
                  : titlePos.x >= 76
                    ? `min(calc(100% - ${edgePad}px), ${titlePos.x}%)`
                    : `${titlePos.x}%`,
              top: `${titlePos.y}%`,
              transform: buildSpatialTransform(titleAnchor, pointerRef.current.x, pointerRef.current.y),
              background: 'radial-gradient(ellipse at 35% 50%, rgba(4, 10, 16, 0.46) 0%, transparent 72%)',
              ...getAnchorSurfaceStyle(titleAnchor.surface),
            }}
            className={
              landscapeCompact
                ? 'pointer-events-auto absolute max-w-[230px] px-2.5 py-1.5 text-left will-change-transform'
                : 'pointer-events-auto absolute max-w-[270px] px-4 py-3 text-left will-change-transform sm:max-w-[330px]'
            }
          >
            <div
              className={
                landscapeCompact
                  ? 'flex items-center gap-1.5 whitespace-nowrap font-mono-num text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-200'
                  : 'flex items-center gap-2.5 whitespace-nowrap font-mono-num text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-200'
              }
            >
              <span className={landscapeCompact ? 'inline-block h-px w-3.5 bg-amber-300/80' : 'inline-block h-px w-5 bg-amber-300/80'} />
              {rankNumber !== undefined ? <span>No. {String(rankNumber).padStart(2, '0')}</span> : null}
              {drama.rating !== null ? <span>· ★ {drama.rating}/10</span> : null}
            </div>
            <h2
              className={
                landscapeCompact
                  ? 'font-display mt-0.5 text-xl font-bold leading-tight tracking-tight'
                  : 'font-display mt-1 text-3xl font-bold tracking-tight sm:text-4xl'
              }
            >
              {drama.title}
            </h2>
            <Link
              to={`/drama/${drama.id}`}
              className={
                landscapeCompact
                  ? 'mt-1 inline-flex items-center gap-0.5 border-b border-white/55 pb-0.5 font-mono-num text-[9px] font-semibold uppercase tracking-[0.14em] text-white/95 transition hover:border-amber-300 hover:text-amber-200'
                  : 'mt-2 inline-flex items-center gap-1 border-b border-white/55 pb-0.5 font-mono-num text-[11px] font-semibold uppercase tracking-[0.18em] text-white/95 transition hover:border-amber-300 hover:text-amber-200'
              }
            >
              <span>Archive</span>
              <ArrowUpRight className={landscapeCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
            </Link>
          </div>
        ) : null}

        {/* Genres as crisp borderless editorial labels with hairline underline */}
        {shown.has('genres') && drama.genres.length > 0 ? (
          <div
            ref={(el) => {
              anchorRefs.current.genres = el;
            }}
            style={{
              left: landscapeCompact && genresPos.x <= 22 ? `max(115px, ${genresPos.x}%)` : `${genresPos.x}%`,
              top: `${genresPos.y}%`,
              transform: buildSpatialTransform(genresAnchor, pointerRef.current.x, pointerRef.current.y),
              background: 'radial-gradient(ellipse at center, rgba(4, 10, 16, 0.48) 0%, transparent 74%)',
            }}
            className={
              landscapeCompact
                ? 'pointer-events-auto absolute flex max-w-[215px] flex-wrap items-center gap-x-2.5 gap-y-1 px-2 py-1 will-change-transform'
                : 'pointer-events-auto absolute flex max-w-[300px] flex-wrap items-center gap-x-3.5 gap-y-2 px-3 py-2 will-change-transform'
            }
          >
            {drama.genres.slice(0, 5).map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => onSelectGenre(genre)}
                style={{
                  color: getDiegeticAccentColor(genresAnchor.surface),
                  textShadow: '0 2px 12px rgba(2, 8, 14, 0.96)',
                }}
                title={`Walk only ${genre}`}
                className={
                  landscapeCompact
                    ? 'cursor-pointer border-b border-amber-200/55 pb-0.5 font-mono-num text-[9.5px] font-semibold uppercase tracking-[0.1em] transition hover:border-amber-300 hover:text-amber-200'
                    : 'cursor-pointer border-b border-amber-200/55 pb-0.5 font-mono-num text-[11.5px] font-semibold uppercase tracking-[0.14em] transition hover:scale-105 hover:border-amber-300 hover:text-amber-200 sm:text-xs'
                }
              >
                {genre}
              </button>
            ))}
          </div>
        ) : null}

        {/* Trope tags as crisp borderless slash/hairline typographic motifs */}
        {shown.has('tags') && drama.tags.length > 0 ? (
          <div
            ref={(el) => {
              anchorRefs.current.tags = el;
            }}
            style={{
              left: landscapeCompact && tagsPos.x >= 72 ? `min(calc(100% - 125px), ${tagsPos.x}%)` : `${tagsPos.x}%`,
              top: `${tagsPos.y}%`,
              transform: buildSpatialTransform(tagsAnchor, pointerRef.current.x, pointerRef.current.y),
              background: 'radial-gradient(ellipse at center, rgba(4, 10, 16, 0.48) 0%, transparent 74%)',
            }}
            className={
              landscapeCompact
                ? 'pointer-events-none absolute flex max-w-[225px] flex-wrap items-center justify-end gap-x-2 gap-y-1 px-2 py-1 will-change-transform'
                : 'pointer-events-none absolute flex max-w-[320px] flex-wrap items-center justify-end gap-x-3.5 gap-y-2 px-3 py-2 will-change-transform'
            }
          >
            {drama.tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                style={{
                  color: getDiegeticAccentColor(tagsAnchor.surface),
                  textShadow: '0 2px 12px rgba(2, 8, 14, 0.96)',
                }}
                className={
                  landscapeCompact
                    ? 'border-l-2 border-amber-200/75 pl-1.5 font-mono-num text-[9.5px] font-semibold tracking-wide'
                    : 'border-l-2 border-amber-200/75 pl-2 font-mono-num text-[11.5px] font-semibold tracking-wide sm:text-xs'
                }
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}

        {/* Cast names inscribed directly in frame space */}
        {shown.has('cast') && drama.cast.length > 0 ? (
          <div
            ref={(el) => {
              anchorRefs.current.cast = el;
            }}
            style={{
              left: `${castPos.x}%`,
              top: `${castPos.y}%`,
              transform: buildSpatialTransform(castAnchor, pointerRef.current.x, pointerRef.current.y),
              background: 'radial-gradient(ellipse at center, rgba(4, 10, 16, 0.44) 0%, transparent 74%)',
              ...getAnchorSurfaceStyle(castAnchor.surface),
            }}
            className={
              landscapeCompact
                ? 'pointer-events-none absolute max-w-[215px] px-2.5 py-1 text-center will-change-transform'
                : 'pointer-events-none absolute max-w-[290px] px-4 py-2 text-center will-change-transform'
            }
          >
            <div
              className={
                landscapeCompact
                  ? 'font-mono-num text-[8.5px] font-semibold uppercase tracking-[0.2em] text-amber-200'
                  : 'font-mono-num text-[10.5px] font-semibold uppercase tracking-[0.26em] text-amber-200'
              }
            >
              Starring
            </div>
            <div
              className={
                landscapeCompact
                  ? 'font-display mt-0.5 text-xs font-semibold tracking-wide text-white'
                  : 'font-display mt-0.5 text-base font-semibold tracking-wide text-white sm:text-lg'
              }
            >
              {drama.cast.join(' · ')}
            </div>
          </div>
        ) : null}

        {/* Short memory/note floating cleanly without box borders */}
        {shown.has('note') && noteText ? (
          <div
            ref={(el) => {
              anchorRefs.current.note = el;
            }}
            style={{
              left: `${notePos.x}%`,
              top: `${notePos.y}%`,
              transform: buildSpatialTransform(noteAnchor, pointerRef.current.x, pointerRef.current.y),
              background: 'radial-gradient(ellipse at center, rgba(4, 10, 16, 0.56) 0%, transparent 75%)',
              textShadow: '0 2px 12px rgba(0, 0, 0, 0.95)',
            }}
            className={
              landscapeCompact
                ? 'pointer-events-none absolute w-[235px] px-2.5 py-1 text-center text-[10px] font-medium italic leading-snug text-white will-change-transform'
                : 'pointer-events-none absolute max-w-md px-5 py-2 text-center text-xs font-medium italic leading-relaxed text-white will-change-transform sm:text-sm'
            }
          >
            <p className={landscapeCompact ? 'line-clamp-2' : ''}>“{noteText}”</p>
          </div>
        ) : null}
      </div>

      {/* Vertical Bold White Calligraphic Chinese + Bottom English Handwriting Lyrics */}
      <LyricsRail
        rawLrc={scene.lyricsRaw}
        visible={showLyrics}
        landscapeCompact={landscapeCompact}
      />

      {/* Entrance & Exit Bridges */}
      <BridgeOverlay
        entranceBridge={scene.entrance.bridge}
        exitBridge={scene.exit.bridge}
        nextEntranceBridge={nextEntranceBridge}
        entranceEffect={scene.entrance.effect}
        exitEffect={scene.exit.effect}
        sceneProgress={sceneProgress}
        isFirstScene={isFirstScene}
        isLastScene={isLastScene}
      />
    </div>
  );
}
