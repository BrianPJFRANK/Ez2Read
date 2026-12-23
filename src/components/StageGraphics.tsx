"use client";

import { useEffect, useRef } from "react";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function AnalysisIcon({ className = "h-16 w-16" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path {...stroke} d="M14 10h24l10 10v30H14z" />
      <path {...stroke} d="M38 10v10h10" />
      <path {...stroke} d="M20 28h16M20 34h12M20 40h10" />
      <circle {...stroke} cx="40" cy="42" r="8" />
      <path {...stroke} d="M46 48l8 8" />
    </svg>
  );
}

export function NotesIcon({ className = "h-16 w-16" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path {...stroke} d="M12 12h26l10 10v30H12z" />
      <path {...stroke} d="M38 12v10h10" />
      <path {...stroke} d="M18 30h14M18 36h10" />
      <path {...stroke} d="M34 46l16-16 4 4-16 16-6 2z" />
      <path {...stroke} d="M46 34l4 4" />
    </svg>
  );
}

export function ArticleLoadingIcon({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg className={`${className} animate-pulse`} viewBox="0 0 80 80" aria-hidden="true">
      <path {...stroke} d="M20 10h28l14 14v46H20z" />
      <path {...stroke} d="M48 10v14h14" />
      <path {...stroke} d="M28 36h24M28 44h24M28 52h16" />
    </svg>
  );
}

type Particle = { x: number; y: number; vx: number; vy: number };

export function MoleculeLoader({ className = "h-24 w-24" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const size = 112;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles: Particle[] = Array.from({ length: 14 }, () => ({
      x: 16 + Math.random() * (size - 32),
      y: 16 + Math.random() * (size - 32),
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
    }));

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const paint = () => {
      const color = getComputedStyle(canvas).color;
      context.clearRect(0, 0, size, size);
      context.strokeStyle = color;
      context.fillStyle = color;
      context.lineWidth = 1;

      if (!reduceMotion) {
        for (const particle of particles) {
          particle.x += particle.vx;
          particle.y += particle.vy;
          if (particle.x < 10 || particle.x > size - 10) particle.vx *= -1;
          if (particle.y < 10 || particle.y > size - 10) particle.vy *= -1;
          particle.x = Math.min(size - 10, Math.max(10, particle.x));
          particle.y = Math.min(size - 10, Math.max(10, particle.y));
        }
      }

      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const distance = Math.hypot(dx, dy);
          if (distance < 38) {
            context.globalAlpha = 1 - distance / 38;
            context.beginPath();
            context.moveTo(particles[i].x, particles[i].y);
            context.lineTo(particles[j].x, particles[j].y);
            context.stroke();
          }
        }
      }

      context.globalAlpha = 1;
      for (const particle of particles) {
        context.beginPath();
        context.arc(particle.x, particle.y, 2.1, 0, Math.PI * 2);
        context.fill();
      }

      if (!reduceMotion) raf = window.requestAnimationFrame(paint);
    };

    paint();
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className={`${className} text-neutral-900 dark:text-neutral-100`} aria-hidden="true" />;
}
