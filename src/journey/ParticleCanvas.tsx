import { memo, useEffect, useRef, type RefObject } from 'react';
import type { ParticleKind } from './types';

interface ParticleCanvasProps {
  kind: ParticleKind;
  intensity?: number;
  stormBoost?: number; // 0..1 extra density/wind during whiteout/snow-burial
  pointerRef?: RefObject<{ x: number; y: number }>;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  rot: number;
  vRot: number;
  depth: number;
}

function makeParticle(kind: ParticleKind, w: number, h: number, randomY: boolean): Particle {
  const depth = 0.4 + Math.random() * 0.9;
  const x = Math.random() * w;
  const y = randomY ? Math.random() * h : kind === 'embers' ? h + 20 : -20;

  if (kind === 'rain') {
    return {
      x,
      y,
      vx: -2.2 * depth,
      vy: (11 + Math.random() * 7) * depth,
      size: 14 + Math.random() * 14,
      alpha: 0.22 + Math.random() * 0.3,
      phase: Math.random() * Math.PI * 2,
      rot: 0,
      vRot: 0,
      depth,
    };
  }
  if (kind === 'embers') {
    return {
      x,
      y: randomY ? Math.random() * h : h + 15,
      vx: (Math.random() - 0.45) * 0.8,
      vy: -(0.8 + Math.random() * 1.4) * depth,
      size: 1.8 + Math.random() * 2.8,
      alpha: 0.35 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      rot: 0,
      vRot: 0,
      depth,
    };
  }
  if (kind === 'fireflies') {
    return {
      x,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      size: 2.2 + Math.random() * 3.2,
      alpha: 0.25 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      rot: 0,
      vRot: 0,
      depth,
    };
  }
  if (kind === 'petals') {
    return {
      x,
      y,
      vx: 0.5 + Math.random() * 0.8,
      vy: (0.9 + Math.random() * 1.2) * depth,
      size: 4.5 + Math.random() * 5,
      alpha: 0.4 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.04,
      depth,
    };
  }

  // Snow
  return {
    x,
    y,
    vx: (Math.random() - 0.35) * 0.8,
    vy: (0.75 + Math.random() * 1.55) * depth,
    size: 1.6 + Math.random() * 3.4,
    alpha: 0.35 + Math.random() * 0.55,
    phase: Math.random() * Math.PI * 2,
    rot: 0,
    vRot: 0,
    depth,
  };
}

function createGlowSprite(innerRgb: string, outerRgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const gctx = c.getContext('2d');
  if (gctx) {
    const grad = gctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    grad.addColorStop(0, `rgba(${innerRgb}, 1)`);
    grad.addColorStop(0.45, `rgba(${outerRgb}, 0.45)`);
    grad.addColorStop(1, `rgba(${outerRgb}, 0)`);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 48, 48);
  }
  return c;
}

export const ParticleCanvas = memo(function ParticleCanvas({
  kind,
  intensity = 0.8,
  stormBoost = 0,
  pointerRef,
}: ParticleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ stormBoost, intensity });
  stateRef.current = { stormBoost, intensity };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || kind === 'none') return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];

    const glowSprite =
      kind === 'fireflies'
        ? createGlowSprite('253, 224, 140', '240, 188, 110')
        : kind === 'embers'
          ? createGlowSprite('255, 224, 150', '249, 115, 22')
          : null;

    function resize() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const rect = canvas.getBoundingClientRect();
      // clientWidth/clientHeight stay unswapped inside CSS-rotated 90deg containers
      width = Math.max(320, canvas.clientWidth || rect.width);
      height = Math.max(220, canvas.clientHeight || rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const baseCount = kind === 'fireflies' ? 34 : kind === 'embers' ? 40 : kind === 'rain' ? 78 : 68;
      const count = Math.round(baseCount * Math.max(0.35, stateRef.current.intensity));
      particles = Array.from({ length: count }, () => makeParticle(kind, width, height, true));
    }

    resize();
    window.addEventListener('resize', resize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let tick = 0;
    function frame() {
      if (!ctx) return;
      if (document.hidden) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }
      tick += 0.016;
      const { stormBoost: boost } = stateRef.current;
      const ptr = pointerRef?.current;
      const px = ptr ? -ptr.x * 46 : 0;
      const py = ptr ? -ptr.y * 28 : 0;

      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const wind = kind === 'snow' ? boost * 4.5 + Math.sin(tick * 1.4 + p.phase) * 0.45 : Math.sin(tick + p.phase) * 0.25;
        p.x += p.vx + wind;
        p.y += p.vy * (1 + boost * 1.1);
        p.rot += p.vRot;

        if (kind === 'embers') {
          if (p.y < -25 || p.x < -30 || p.x > width + 30) {
            particles[i] = makeParticle(kind, width, height, false);
            continue;
          }
        } else if (kind === 'fireflies') {
          if (p.x < -20) p.x = width + 20;
          if (p.x > width + 20) p.x = -20;
          if (p.y < -20) p.y = height + 20;
          if (p.y > height + 20) p.y = -20;
        } else if (p.y > height + 30 || p.x > width + 40 || p.x < -40) {
          particles[i] = makeParticle(kind, width, height, false);
          continue;
        }

        const drawX = p.x + px * p.depth;
        const drawY = p.y + py * p.depth;
        const pulse =
          kind === 'fireflies' ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tick * 2.2 + p.phase)) : 1;
        const alpha = Math.min(1, p.alpha * pulse * (1 + boost * 0.55));

        if (kind === 'rain') {
          ctx.strokeStyle = `rgba(186, 230, 253, ${alpha})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(drawX, drawY);
          ctx.lineTo(drawX - 4 * p.depth, drawY + p.size);
          ctx.stroke();
        } else if ((kind === 'embers' || kind === 'fireflies') && glowSprite) {
          const r = p.size * (kind === 'fireflies' ? 4 : 3.2);
          ctx.globalAlpha = alpha;
          ctx.drawImage(glowSprite, drawX - r, drawY - r, r * 2, r * 2);
        } else if (kind === 'petals') {
          ctx.save();
          ctx.translate(drawX, drawY);
          ctx.rotate(p.rot);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#fbcfe8';
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          const radius = p.size * (1 + boost * 0.65);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = '#f1f8ff';
          ctx.beginPath();
          ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(frame);
    }

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ro?.disconnect();
    };
  }, [kind, pointerRef]);

  if (kind === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    />
  );
});
