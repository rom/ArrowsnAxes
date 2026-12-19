// Shared canvas painting helpers: textures, glows, shapes, text.
import { rng, shade, rgba, TAU } from '../core/util.js';

const texCache = new Map();
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}

// Wood grain texture (tileable-ish) used for planks, boards, bars and handles.
export function woodTexture(base, w = 512, h = 512, seed = 1, vertical = false) {
  const key = `wood:${base}:${w}:${h}:${seed}:${vertical}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(w, h), g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const L = vertical ? h : w, S = vertical ? w : h;
  for (let i = 0; i < 140; i++) {
    const y = r() * S, amp = 2 + r() * 8, freq = 0.004 + r() * 0.01, ph = r() * TAU;
    g.strokeStyle = r() < 0.5 ? rgba(shade(base, -0.35), 0.18 + r() * 0.25) : rgba(shade(base, 0.25), 0.1 + r() * 0.15);
    g.lineWidth = 0.6 + r() * 2.2;
    g.beginPath();
    for (let x = 0; x <= L; x += 8) {
      const yy = y + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.3;
      if (vertical) (x ? g.lineTo(yy, x) : g.moveTo(yy, x)); else (x ? g.lineTo(x, yy) : g.moveTo(x, yy));
    }
    g.stroke();
  }
  // knots
  for (let k = 0; k < 3; k++) {
    const kx = r() * w, ky = r() * h, kr = 6 + r() * 14;
    for (let j = 6; j > 0; j--) {
      g.strokeStyle = rgba(shade(base, -0.45), 0.25); g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(kx, ky, kr * j / 3 * (vertical ? 0.6 : 1.6), kr * j / 3 * (vertical ? 1.6 : 0.6), 0, 0, TAU); g.stroke();
    }
    g.fillStyle = rgba(shade(base, -0.6), 0.7); g.beginPath(); g.ellipse(kx, ky, kr * 0.5, kr * 0.35, 0, 0, TAU); g.fill();
  }
  // fine noise
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
  texCache.set(key, c);
  return c;
}

export function noiseTexture(w, h, seed, amount = 30, base = null) {
  const key = `noise:${w}:${h}:${seed}:${amount}:${base}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(w, h), g = c.getContext('2d'), r = rng(seed);
  if (base) { g.fillStyle = base; g.fillRect(0, 0, w, h); }
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    if (base) { d[i] += n; d[i + 1] += n; d[i + 2] += n; } else { d[i] = d[i + 1] = d[i + 2] = n > 0 ? 255 : 0; d[i + 3] = Math.abs(n) * 2; }
  }
  g.putImageData(id, 0, 0);
  texCache.set(key, c);
  return c;
}

export function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
export function glow(g, x, y, r, color, alpha = 1) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, alpha)); gr.addColorStop(0.35, rgba(color, alpha * 0.35)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
export function shadowEllipse(g, x, y, rx, ry, a = 0.35) {
  const gr = g.createRadialGradient(x, y, 0, x, y, rx);
  gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, TAU); g.fill(); g.restore();
}
export function vgrad(g, y0, y1, stops) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  stops.forEach(([o, c]) => gr.addColorStop(o, c));
  return gr;
}
export function outlinedText(g, text, x, y, { size = 40, font = 'Georgia, serif', weight = '700', fill = '#fff', stroke = '#000', lw = 6, align = 'center', base = 'middle' } = {}) {
  g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = base;
  g.lineJoin = 'round'; g.strokeStyle = stroke; g.lineWidth = lw; g.strokeText(text, x, y);
  g.fillStyle = fill; g.fillText(text, x, y);
}
// Bulb string light catenary between two points.
export function stringLights(g, x1, y1, x2, y2, sag, n, colors, t, seed = 1) {
  const r = rng(seed);
  g.strokeStyle = '#1a1a1a'; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i <= 30; i++) {
    const u = i / 30, x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u + Math.sin(u * Math.PI) * sag;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  for (let i = 1; i < n; i++) {
    const u = i / n, x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u + Math.sin(u * Math.PI) * sag + 6;
    const col = colors[i % colors.length], tw = 0.75 + 0.25 * Math.sin(t * 3 + r() * 10);
    glow(g, x, y, 26, col, 0.55 * tw);
    g.fillStyle = shade(col, 0.5); g.beginPath(); g.ellipse(x, y, 4.5, 6, 0, 0, TAU); g.fill();
  }
}
