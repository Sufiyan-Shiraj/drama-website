import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { journeyAudio } from './audioEngine';
import { getActiveLrcIndex, getLrcLoopDuration, parseLrc } from './lrcParser';

interface LyricsRailProps {
  rawLrc: string | null;
  visible: boolean;
  landscapeCompact?: boolean;
}

function glyphOpacity(index: number, total: number, p: number): number {
  if (total <= 0) return 1;
  const pos = index / Math.max(1, total);
  const wave = (p * 1.12 - pos) * 4.5 + 0.35;
  const t = Math.max(0, Math.min(1, wave));
  return 0.32 + 0.68 * t;
}

export const LyricsRail = memo(function LyricsRail({
  rawLrc,
  visible,
  landscapeCompact = false,
}: LyricsRailProps) {
  const lines = useMemo(() => parseLrc(rawLrc), [rawLrc]);
  const [activeIdx, setActiveIdx] = useState(0);
  const activeIdxRef = useRef(0);
  const zhSpanRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const enSpanRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    setActiveIdx(0);
    activeIdxRef.current = 0;
  }, [rawLrc]);

  const safeIdx = Math.max(0, Math.min(Math.max(0, lines.length - 1), activeIdx));
  const active = lines[safeIdx];
  const zhChars = useMemo(() => (active ? Array.from(active.zh) : []), [active]);
  const enWords = useMemo(
    () => (active?.en ? active.en.split(/\s+/).filter(Boolean) : []),
    [active]
  );

  useEffect(() => {
    if (!visible || lines.length === 0) return;

    let rafId = 0;
    let lastPaint = 0;
    const loopDuration = getLrcLoopDuration(lines);

    const tick = (now: number) => {
      if (now - lastPaint >= 45) {
        lastPaint = now;
        const sec = journeyAudio.getPlaybackTimeSec();
        const idx = Math.max(0, getActiveLrcIndex(lines, sec));

        if (idx !== activeIdxRef.current) {
          activeIdxRef.current = idx;
          setActiveIdx(idx);
        } else {
          const effectiveSec = sec % loopDuration;
          const curStart = lines[idx]?.timeSec ?? 0;
          const nextStart =
            idx + 1 < lines.length ? lines[idx + 1].timeSec : loopDuration;
          const span = Math.max(1.8, Math.min(10, nextStart - curStart));
          const p = Math.max(0, Math.min(1, (effectiveSec - curStart) / span));

          const zLen = zhChars.length;
          for (let i = 0; i < zLen; i += 1) {
            const el = zhSpanRefs.current[i];
            if (el) el.style.opacity = glyphOpacity(i, zLen, p).toFixed(2);
          }
          const eLen = enWords.length;
          for (let i = 0; i < eLen; i += 1) {
            const el = enSpanRefs.current[i];
            if (el) el.style.opacity = glyphOpacity(i, eLen, p).toFixed(2);
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [lines, visible, zhChars.length, enWords.length]);

  if (!visible || lines.length === 0 || !active) return null;

  zhSpanRefs.current.length = zhChars.length;
  enSpanRefs.current.length = enWords.length;

  return (
    <>
      {/* Vertical calligraphic Chinese characters flowing smoothly via direct DOM opacity */}
      <aside
        aria-label="Vertical calligraphic lyrics"
        className={
          landscapeCompact
            ? 'pointer-events-none absolute right-5 top-8 z-20 flex max-h-[66%] items-start overflow-hidden'
            : 'pointer-events-none absolute right-9 top-20 z-20 flex items-start'
        }
      >
        <div
          key={`zh-${safeIdx}`}
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
            textShadow: '0 2px 14px rgba(0,0,0,0.92)',
          }}
          className={
            landscapeCompact
              ? 'animate-lyric-line font-handwriting-zh flex flex-wrap text-lg font-bold tracking-[0.16em] text-white'
              : 'animate-lyric-line font-handwriting-zh flex flex-wrap text-3xl font-bold tracking-[0.22em] text-white md:text-4xl'
          }
        >
          {zhChars.map((ch, idx) => (
            <span
              key={`${safeIdx}-${idx}`}
              ref={(el) => {
                zhSpanRefs.current[idx] = el;
              }}
              style={{ opacity: 0.34 }}
              className="inline-block will-change-[opacity]"
            >
              {ch}
            </span>
          ))}
        </div>
      </aside>

      {/* Bottom English translation in fixed layout so centered words never jump sideways */}
      {enWords.length > 0 ? (
        <div
          key={`en-${safeIdx}`}
          aria-label="Translated lyrics"
          className={
            landscapeCompact
              ? 'pointer-events-none absolute inset-x-24 bottom-3 z-20 flex justify-center text-center'
              : 'pointer-events-none absolute inset-x-40 bottom-11 z-20 flex justify-center text-center'
          }
        >
          <p
            style={{
              textShadow: '0 2px 14px rgba(0,0,0,0.94)',
            }}
            className={
              landscapeCompact
                ? 'animate-lyric-line font-handwriting-en max-w-xl text-sm font-bold leading-snug tracking-wide text-white'
                : 'animate-lyric-line font-handwriting-en max-w-3xl text-xl font-bold leading-tight tracking-wide text-white md:text-2xl'
            }
          >
            {enWords.map((word, idx) => (
              <span
                key={`${safeIdx}-w-${idx}`}
                ref={(el) => {
                  enSpanRefs.current[idx] = el;
                }}
                style={{ opacity: 0.34 }}
                className="mr-1.5 inline-block will-change-[opacity] last:mr-0"
              >
                {word}
              </span>
            ))}
          </p>
        </div>
      ) : null}
    </>
  );
});
