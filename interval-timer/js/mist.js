/*
 * Arena mist: a few soft blobs drifting on a tiny canvas that CSS blurs up.
 * Same effect as the Hockey Prep countdown hero. No assets, near-zero battery.
 */
import { reducedMotion } from './ui-kit.js';

let raf = 0;

function accentRGB() {
  try {
    const hex = getComputedStyle(document.documentElement).getPropertyValue('--ice').trim();
    const m = hex.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  } catch (e) { /* fall through */ }
  return [212, 83, 111];
}

export function stopMist() {
  cancelAnimationFrame(raf);
  raf = 0;
}

export function startMist(canvas) {
  stopMist();
  if (!canvas || reducedMotion()) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = (canvas.width = 200);
  const H = (canvas.height = Math.max(50, Math.round((200 * canvas.offsetHeight) / Math.max(1, canvas.offsetWidth))));
  const [r, g, b] = accentRGB();
  const blobs = Array.from({ length: 7 }, () => ({
    x: Math.random() * W, y: Math.random() * H, rad: 26 + Math.random() * 38,
    vx: 0.06 + Math.random() * 0.12, vy: (Math.random() - 0.5) * 0.03, o: 0.05 + Math.random() * 0.06,
  }));
  const loop = () => {
    ctx.clearRect(0, 0, W, H);
    for (const p of blobs) {
      p.x += p.vx; p.y += p.vy;
      if (p.x - p.rad > W) p.x = -p.rad;
      if (p.y < -p.rad) p.y = H + p.rad; else if (p.y - p.rad > H) p.y = -p.rad;
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.rad);
      grad.addColorStop(0, `rgba(${r},${g},${b},${p.o})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.rad, 0, 6.2832);
      ctx.fill();
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
