import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';
import { App } from './App';
import { isTauriRuntime } from './platform';
import { getAndroidBridge } from './platform/tauri';

interface NativeSafeInsets {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

function applyNativeSafeInsets(insets: NativeSafeInsets | null | undefined) {
  if (!insets || typeof document === 'undefined') return;
  const root = document.documentElement.style;
  root.setProperty('--native-safe-top', `${Math.max(0, Number(insets.top) || 0)}px`);
  root.setProperty('--native-safe-bottom', `${Math.max(0, Number(insets.bottom) || 0)}px`);
  root.setProperty('--native-safe-left', `${Math.max(0, Number(insets.left) || 0)}px`);
  root.setProperty('--native-safe-right', `${Math.max(0, Number(insets.right) || 0)}px`);
}

if (typeof window !== 'undefined') {
  const win = window as unknown as {
    __applyNativeSafeInsets?: (insets: NativeSafeInsets) => void;
  };
  win.__applyNativeSafeInsets = applyNativeSafeInsets;

  const bridge = getAndroidBridge();
  if (bridge?.getSafeAreaInsets) {
    try {
      const parsed = JSON.parse(bridge.getSafeAreaInsets()) as NativeSafeInsets;
      applyNativeSafeInsets(parsed);
    } catch {
      // Ignore malformed insets JSON
    }
  }

  if ('serviceWorker' in navigator) {
    if (isTauriRuntime()) {
      navigator.serviceWorker
        .getRegistrations()
        .then(async (regs) => {
          if (regs.length === 0) return;
          const hadController = Boolean(navigator.serviceWorker.controller);
          await Promise.all(regs.map((r) => r.unregister()));
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(
              keys
                .filter((k) => k.startsWith('workbox-precache'))
                .map((k) => caches.delete(k))
            );
          }
          if (hadController && !sessionStorage.getItem('tauri-sw-cleaned')) {
            sessionStorage.setItem('tauri-sw-cleaned', '1');
            window.location.reload();
          }
        })
        .catch(() => {});
    } else if (import.meta.env.PROD) {
      window.addEventListener('load', () => {
        const hadController = Boolean(navigator.serviceWorker.controller);
        let prompted = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (hadController && !prompted) {
            prompted = true;
            window.dispatchEvent(new CustomEvent('pwa-update-available'));
          }
        });
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      });
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
