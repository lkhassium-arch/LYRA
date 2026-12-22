import { useEffect, useRef } from 'react';
import { hexToRgb, lerpRgb, rgbToCss } from '../engine/vibeThemes';
import type { VibeMetrics, VibeTheme } from '../engine/vibeTypes';

interface VibeCanvasProps {
  theme: VibeTheme;
  metricsRef: React.MutableRefObject<VibeMetrics>;
  showSpectrum: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

const PARTICLE_COUNT = 54;

export function VibeCanvas({ theme, metricsRef, showSpectrum }: VibeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef<VibeTheme>(theme);
  const showSpectrumRef = useRef<boolean>(showSpectrum);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    showSpectrumRef.current = showSpectrum;
  }, [showSpectrum]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Pre-generate subtle grain tile once for tactile depth
    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = 128;
    grainCanvas.height = 128;
    const gctx = grainCanvas.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 14;
      }
      gctx.putImageData(img, 0, 0);
    }
    const grainPattern = ctx.createPattern(grainCanvas, 'repeat');

    // Initialize particles
    const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.25,
      size: 1 + Math.random() * 2.4,
      alpha: 0.14 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
    }));

    // Smoothly interpolated RGB states
    let curBase = hexToRgb(themeRef.current.palette.base);
    let curOrb1 = hexToRgb(themeRef.current.palette.orbPrimary);
    let curOrb2 = hexToRgb(themeRef.current.palette.orbSecondary);
    let curOrb3 = hexToRgb(themeRef.current.palette.orbTertiary);
    let curAccent = hexToRgb(themeRef.current.palette.accent);

    let rafId = 0;
    let t = 0;

    const render = () => {
      rafId = requestAnimationFrame(render);

      const target = themeRef.current;
      const metrics = metricsRef.current;
      const lerpFactor = reducedMotion ? 0.15 : 0.035;

      curBase = lerpRgb(curBase, hexToRgb(target.palette.base), lerpFactor);
      curOrb1 = lerpRgb(curOrb1, hexToRgb(target.palette.orbPrimary), lerpFactor);
      curOrb2 = lerpRgb(curOrb2, hexToRgb(target.palette.orbSecondary), lerpFactor);
      curOrb3 = lerpRgb(curOrb3, hexToRgb(target.palette.orbTertiary), lerpFactor);
      curAccent = lerpRgb(curAccent, hexToRgb(target.palette.accent), lerpFactor);

      const motion = reducedMotion ? 0 : target.motionScale;
      t += 0.008 * (0.7 + metrics.energy * 0.9) * Math.max(0.2, motion);

      // Base fill
      ctx.fillStyle = rgbToCss(curBase);
      ctx.fillRect(0, 0, width, height);

      // Fluid organic gradient orbs
      const maxDim = Math.max(width, height);
      const orbConfigs: Array<{
        x: number;
        y: number;
        r: number;
        color: [number, number, number];
        alpha: number;
      }> = [
        {
          x: width * (0.28 + Math.sin(t * 0.9) * 0.11),
          y: height * (0.34 + Math.cos(t * 0.7) * 0.1),
          r: maxDim * (0.38 + metrics.bass * 0.16 + metrics.beat * 0.05),
          color: curOrb1,
          alpha: target.isLight ? 0.52 : 0.58 + metrics.bass * 0.18,
        },
        {
          x: width * (0.74 + Math.cos(t * 0.65) * 0.1),
          y: height * (0.66 + Math.sin(t * 0.8) * 0.11),
          r: maxDim * (0.42 + metrics.mid * 0.14),
          color: curOrb2,
          alpha: target.isLight ? 0.48 : 0.52 + metrics.mid * 0.16,
        },
        {
          x: width * (0.5 + Math.sin(t * 0.5 + 1.8) * 0.16),
          y: height * (0.18 + Math.cos(t * 0.6 + 0.9) * 0.09),
          r: maxDim * (0.32 + metrics.treble * 0.14),
          color: curOrb3,
          alpha: target.isLight ? 0.44 : 0.46 + metrics.treble * 0.16,
        },
      ];

      for (const orb of orbConfigs) {
        const grad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
        grad.addColorStop(0, rgbToCss(orb.color, orb.alpha));
        grad.addColorStop(0.55, rgbToCss(orb.color, orb.alpha * 0.34));
        grad.addColorStop(1, rgbToCss(orb.color, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Theme-matched ambient physics
      if (!reducedMotion) {
        const style = target.particleStyle;

        if (style === 'waves') {
          ctx.save();
          ctx.strokeStyle = rgbToCss(curAccent, 0.12 + metrics.beat * 0.16);
          ctx.lineWidth = 1.4;
          const ringCount = 3;
          for (let i = 0; i < ringCount; i++) {
            const radius =
              maxDim * (0.14 + i * 0.11) +
              metrics.bass * 36 +
              Math.sin(t * 2 + i * 1.4) * 14;
            ctx.beginPath();
            ctx.ellipse(width * 0.5, height * 0.5, radius * 1.35, radius * 0.85, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        } else if (style === 'rain') {
          ctx.save();
          ctx.strokeStyle = rgbToCss(curAccent, 0.18 + metrics.treble * 0.18);
          ctx.lineWidth = 1;
          for (const p of particles) {
            p.x -= 0.7 * motion;
            p.y += (3.8 + metrics.energy * 3.5) * p.size * 0.48 * motion;
            if (p.y > height + 30) {
              p.y = -25;
              p.x = Math.random() * (width + 120);
            }
            if (p.x < -30) {
              p.x = width + 20;
            }
            const len = 10 + p.size * 7 + metrics.treble * 10;
            ctx.globalAlpha = p.alpha * 0.65;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - len * 0.18, p.y + len);
            ctx.stroke();
          }
          ctx.restore();
        } else if (style === 'embers') {
          ctx.save();
          for (const p of particles) {
            p.y -= (0.45 + metrics.energy * 1.9) * (0.5 + p.size * 0.35);
            p.x += Math.sin(t * 2.2 + p.phase) * 0.4;
            if (p.y < -15) {
              p.y = height + 15;
              p.x = Math.random() * width;
            }
            ctx.globalAlpha = p.alpha * (0.45 + metrics.beat * 0.4);
            ctx.fillStyle = rgbToCss(curAccent);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.8 + metrics.bass * 0.5), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (style === 'mist') {
          ctx.save();
          for (let i = 0; i < 16; i++) {
            const p = particles[i];
            p.x += 0.22 * (0.6 + p.size * 0.2);
            if (p.x > width + 240) p.x = -240;
            const r = 120 + p.size * 48 + metrics.mid * 30;
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, rgbToCss(curOrb1, 0.18));
            g.addColorStop(1, rgbToCss(curOrb1, 0));
            ctx.fillStyle = g;
            ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
          }
          ctx.restore();
        } else {
          // aurora & dust: serene floating luminous particles
          ctx.save();
          for (const p of particles) {
            p.x += (p.vx + Math.sin(t + p.phase) * 0.14) * (0.6 + metrics.energy);
            p.y += (p.vy + Math.cos(t * 0.9 + p.phase) * 0.12) * (0.6 + metrics.energy);
            if (p.x < -10) p.x = width + 10;
            if (p.x > width + 10) p.x = -10;
            if (p.y < -10) p.y = height + 10;
            if (p.y > height + 10) p.y = -10;
            ctx.globalAlpha = p.alpha * (0.4 + metrics.treble * 0.5 + metrics.beat * 0.25);
            ctx.fillStyle = rgbToCss(curAccent);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.7 + metrics.bass * 0.4), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Subtle horizon audio spectrum (bottom center, behind dock)
      if (showSpectrumRef.current) {
        const bins = metrics.spectrum;
        const count = bins.length;
        const totalWidth = Math.min(width * 0.68, 680);
        const startX = (width - totalWidth) / 2;
        const gap = totalWidth / count;
        const barW = Math.max(2, gap * 0.42);
        const baseY = height - 102;

        ctx.save();
        ctx.fillStyle = rgbToCss(curAccent, target.isLight ? 0.28 : 0.34);
        for (let i = 0; i < count; i++) {
          const v = bins[i];
          const barH = Math.max(3, v * 58);
          const x = startX + i * gap + (gap - barW) / 2;
          ctx.beginPath();
          ctx.roundRect(x, baseY - barH, barW, barH, barW / 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Subtle tactile film grain overlay
      if (grainPattern) {
        ctx.save();
        ctx.globalAlpha = target.isLight ? 0.32 : 0.42;
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [metricsRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 h-full w-full pointer-events-none select-none z-0"
    />
  );
}
