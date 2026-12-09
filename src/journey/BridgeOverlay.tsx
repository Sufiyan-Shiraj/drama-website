import type { BridgeKind, TransitionEffect } from './types';

interface BridgeOverlayProps {
  entranceBridge: BridgeKind;
  exitBridge: BridgeKind;
  nextEntranceBridge?: BridgeKind;
  entranceEffect: TransitionEffect;
  exitEffect: TransitionEffect;
  sceneProgress: number; // 0..1 within this drama's scroll span
  isFirstScene: boolean;
  isLastScene: boolean;
}

const BRIDGE_RGB: Record<BridgeKind, [number, number, number]> = {
  white: [239, 246, 252],
  black: [7, 11, 13],
  mist: [22, 53, 55],
  gold: [231, 181, 107],
};

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `${r}, ${g}, ${bl}`;
}

export function BridgeOverlay({
  entranceBridge,
  exitBridge,
  nextEntranceBridge,
  entranceEffect,
  exitEffect,
  sceneProgress,
  isFirstScene,
  isLastScene,
}: BridgeOverlayProps) {
  let rgb = '7, 11, 13';
  let opacity = 0;
  let effect: TransitionEffect = 'fade';

  // Entrance window: 0.00 -> 0.16
  if (sceneProgress < 0.16) {
    const t = 1 - sceneProgress / 0.16;
    opacity = isFirstScene ? t * 0.45 : Math.pow(Math.max(0, t), 1.35);
    rgb = BRIDGE_RGB[entranceBridge].join(', ');
    effect = entranceEffect;
  } else if (sceneProgress > 0.84 && !isLastScene) {
    // Exit window: 0.84 -> 1.00; cross-dissolve mismatched exit/entrance bridge colors over 0.92..1.00
    const t = (sceneProgress - 0.84) / 0.16;
    opacity = Math.pow(Math.max(0, Math.min(1, t)), 1.35);
    const blend =
      nextEntranceBridge && nextEntranceBridge !== exitBridge
        ? Math.max(0, Math.min(1, (sceneProgress - 0.92) / 0.08))
        : 0;
    rgb = mixRgb(
      BRIDGE_RGB[exitBridge],
      BRIDGE_RGB[nextEntranceBridge ?? exitBridge],
      blend
    );
    effect = exitEffect;
  }

  if (opacity <= 0.005) return null;

  if (effect === 'blizzard-whiteout' || effect === 'snow-burial') {
    const clearRadius = Math.round((1 - opacity) * 85);
    return (
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          background: `radial-gradient(circle at 50% 48%, rgba(${rgb}, ${Math.min(1, opacity * 0.9).toFixed(3)}) ${Math.max(0, clearRadius - 12)}%, rgba(${rgb}, ${Math.min(1, opacity * 1.15).toFixed(3)}) 100%)`,
        }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20"
      style={{
        backgroundColor: `rgba(${rgb}, ${Math.min(1, Math.max(0, opacity)).toFixed(3)})`,
      }}
      aria-hidden="true"
    />
  );
}
