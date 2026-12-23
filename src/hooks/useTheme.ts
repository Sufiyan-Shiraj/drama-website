import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { getAndroidBridge } from '../platform/tauri';

export type PaletteId = 'jade' | 'matcha';

const PALETTE_KEY = 'drama-ranking-palette';
const THEME_EVENT = 'drama-theme-change';

export function getSavedPalette(): PaletteId {
  try {
    const saved = localStorage.getItem(PALETTE_KEY);
    return saved === 'matcha' ? 'matcha' : 'jade';
  } catch {
    return 'jade';
  }
}

export function applyPaletteDom(palette: PaletteId, options?: { forceDarkSystemBars?: boolean }) {
  document.documentElement.setAttribute('data-theme', palette);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute(
      'content',
      options?.forceDarkSystemBars ? '#0e2225' : palette === 'matcha' ? '#e8efe7' : '#133638'
    );
  }
  getAndroidBridge()?.setSystemBarLight?.(options?.forceDarkSystemBars ? false : palette === 'matcha');
  try {
    localStorage.setItem(PALETTE_KEY, palette);
  } catch {
    // Ignore storage quota errors
  }
}

let transitionTimer: number | null = null;

export function useTheme(options?: { forceDarkSystemBars?: boolean }) {
  const forceDarkSystemBars = Boolean(options?.forceDarkSystemBars);
  const [palette, setPaletteState] = useState<PaletteId>(() => getSavedPalette());

  useEffect(() => {
    applyPaletteDom(palette, { forceDarkSystemBars });
    return () => {
      if (forceDarkSystemBars) {
        applyPaletteDom(getSavedPalette());
      }
    };
  }, [palette, forceDarkSystemBars]);

  useEffect(() => {
    function syncFromOther() {
      setPaletteState(getSavedPalette());
    }
    window.addEventListener(THEME_EVENT, syncFromOther);
    window.addEventListener('storage', syncFromOther);
    return () => {
      window.removeEventListener(THEME_EVENT, syncFromOther);
      window.removeEventListener('storage', syncFromOther);
    };
  }, []);

  const setPalette = useCallback((next: PaletteId) => {
    if (next === getSavedPalette()) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const commit = () => {
      applyPaletteDom(next);
      setPaletteState(next);
      window.dispatchEvent(new Event(THEME_EVENT));
    };

    if (prefersReduced) {
      commit();
      return;
    }

    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => {
        ready?: Promise<void>;
        finished: Promise<void>;
      };
    };

    if (typeof docWithVT.startViewTransition === 'function') {
      document.documentElement.classList.add('theme-vt-capture');
      try {
        const vt = docWithVT.startViewTransition(() => {
          flushSync(() => {
            commit();
          });
        });
        (vt.ready ?? vt.finished)
          .catch(() => {})
          .finally(() => {
            document.documentElement.classList.remove('theme-vt-capture');
          });
      } catch {
        document.documentElement.classList.remove('theme-vt-capture');
        commit();
      }
      return;
    }

    if (transitionTimer !== null) {
      window.clearTimeout(transitionTimer);
    }
    document.documentElement.classList.add('theme-transitioning');
    commit();
    transitionTimer = window.setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
      transitionTimer = null;
    }, 900);
  }, []);

  return { palette, setPalette };
}
