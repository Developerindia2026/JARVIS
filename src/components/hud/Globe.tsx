'use client';

import { useEffect, useRef } from 'react';
import type { WidgetPhase } from '../JarvisWidget';
import { buildGlobe } from './sphere';

/** Turns per second, and how far the top flies apart */
const MOTION: Record<WidgetPhase, { spin: number; burst: number }> = {
  off: { spin: 0, burst: 0.8 },
  listening: { spin: 0.04, burst: 0.95 },
  processing: { spin: 0.22, burst: 1.3 },
  speaking: { spin: 0.08, burst: 1 },
};
const FRAME_MS = 1000 / 30;
const INTRO_MS = 1_400;
const BURST_FROM = 0.45;
const TILT = 0.32;

/** The wireframe globe. It moves only while Jarvis does something; otherwise it is a still picture. */
export default function Globe({ phase, className = '' }: { phase: WidgetPhase; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(phase);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    phaseRef.current = phase;
    wakeRef.current();
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const paint = canvas?.getContext('2d');
    if (!canvas || !paint) return;

    const weak = (navigator.hardwareConcurrency || 4) <= 4;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { points, edges } = buildGlobe(weak ? 2 : 3);
    const total = points.length / 3;
    const noise = Float32Array.from({ length: points.length }, (_, i) => Math.sin(i * 127.1 + 311.7) * 43758.5 % 1);
    const [x, y, z] = [new Float32Array(total), new Float32Array(total), new Float32Array(total)];
    let size = 0;
    let turn = 0.4;
    let burst = calm ? MOTION.off.burst : 2.4;
    let request = 0;
    let last = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const radius = size * 0.4;
      const center = size / 2;
      const [cos, sin, tiltCos, tiltSin] = [Math.cos(turn), Math.sin(turn), Math.cos(TILT), Math.sin(TILT)];
      const pulse = phaseRef.current === 'speaking' ? 1 + Math.sin(now / 110) * 0.35 : 1;
      for (let i = 0; i < total; i += 1) {
        const [px, py, pz] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
        const x1 = px * cos - pz * sin;
        const z1 = px * sin + pz * cos;
        const up = py * tiltCos + z1 * tiltSin;
        // The top dissolves into loose lines
        const loose = Math.max(0, up - BURST_FROM) * burst * pulse;
        x[i] = center + (x1 + noise[i * 3] * loose * 0.5) * radius;
        y[i] = center * 1.06 - (up + noise[i * 3 + 1] * loose * 0.45) * radius;
        z[i] = z1 * tiltCos - py * tiltSin;
      }
      const color = paint.createLinearGradient(0, center - radius, 0, center + radius);
      color.addColorStop(0, '#ff7433');
      color.addColorStop(0.55, '#c9470f');
      color.addColorStop(1, '#ff8a4c');
      paint.clearRect(0, 0, size, size);
      paint.strokeStyle = color;
      paint.fillStyle = '#ffa36b';
      // All lines of one side in one stroke: this is what makes it cheap
      for (const front of [false, true]) {
        paint.beginPath();
        for (let i = 0; i < edges.length; i += 2) {
          const [a, b] = [edges[i], edges[i + 1]];
          if (z[a] + z[b] > 0 !== front) continue;
          paint.moveTo(x[a], y[a]);
          paint.lineTo(x[b], y[b]);
        }
        paint.globalAlpha = front ? 0.85 : 0.2;
        paint.lineWidth = Math.max(0.6, size / 620);
        paint.stroke();
      }
      const dot = Math.max(1, size / 260);
      for (let i = 0; i < total; i += 1) if (z[i] > 0) paint.fillRect(x[i] - dot / 2, y[i] - dot / 2, dot, dot);
      paint.globalAlpha = 1;
    };

    const step = (now: number) => {
      request = 0;
      const { spin, burst: wanted } = MOTION[phaseRef.current];
      const intro = Math.max(0, 1 - (now - start) / INTRO_MS);
      const moving = !calm && (spin > 0 || intro > 0 || Math.abs(burst - wanted) > 0.02);
      if (moving) request = requestAnimationFrame(step);
      if (moving && now - last < FRAME_MS - 4) return;
      const passed = Math.min(100, now - last);
      last = now;
      if (!calm) {
        turn += (spin + intro * 0.25) * (passed / 1000) * 2 * Math.PI;
        burst += (wanted - burst) * Math.min(1, passed / 220);
      }
      draw(now);
    };
    const wake = () => {
      if (!request && size) request = requestAnimationFrame(step);
    };
    wakeRef.current = wake;

    const resized = new ResizeObserver(([{ contentRect }]) => {
      const next = Math.round(contentRect.width * Math.min(window.devicePixelRatio || 1, weak ? 1 : 1.5));
      if (!next || next === size) return;
      size = next;
      canvas.width = next;
      canvas.height = next;
      wake();
    });
    resized.observe(canvas);
    return () => {
      wakeRef.current = () => {};
      resized.disconnect();
      cancelAnimationFrame(request);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className={`aspect-square ${className}`} />;
}
