import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';
import { App } from './App';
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
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
