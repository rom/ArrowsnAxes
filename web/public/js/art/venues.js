// Venue backdrops. A static layer is painted once per size into an offscreen
// canvas; an animated layer (lights, crowd, rides, weather) is drawn per frame.
import { TAU, rng, shade, rgba, lerp } from '../core/util.js';
import { makeCanvas, woodTexture, noiseTexture, rrect, glow, shadowEllipse, stringLights, vgrad } from './paint.js';

export const VENUES = {
  pub: { name: 'The Rusty Anchor Pub', short: 'Pub', outdoor: false, crowd: '#2a1a10', light: '#ffb45a' },
  tivoli: { name: 'Tivoli Gardens at Night', short: 'Tivoli', outdoor: true, crowd: '#1a0d22', light: '#ffd27a' },
  park: { name: 'Thunder Bay Amusement Park', short: 'Amusement park', outdoor: true, crowd: '#2a3a5a', light: '#ffffff' },
  club: { name: 'Club Bullseye', short: 'Club', outdoor: false, crowd: '#0b0716', light: '#ff3fd2' },
  barn: { name: 'Hollis Family Barn', short: 'Barn', outdoor: false, crowd: '#2a1a0c', light: '#ffd08a' },
  range: { name: 'Pine Ridge Target Range', short: 'Target range', outdoor: true, crowd: '#1a2a1a', light: '#fff6dc' },
  arena: { name: 'The Grand Arena of Champions', short: 'Grand arena', outdoor: false, crowd: '#14101e', light: '#ffd27a' },
};

const cache = new Map();
export function venueStatic(id, w, h, L) {
  const key = `${id}:${Math.round(w)}:${Math.round(h)}:${L.view}`;
  if (cache.has(key)) return cache.get(key);
  if (cache.size > 12) cache.clear();
  const c = makeCanvas(w, h), g = c.getContext('2d');
  (STATIC[id] || STATIC.pub)(g, w, h, L);
  // floor perspective & vignette
  if (L.view !== '2d') drawLane(g, w, h, L, id);
  const vg = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.5, Math.max(w, h) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  cache.set(key, c);
  return c;
}
export function venueAnimated(id, g, w, h, t, L, q) { (ANIM[id] || (() => {}))(g, w, h, t, L, q); }

// throwing lane / oche drawn in perspective toward the target
function drawLane(g, w, h, L, id) {
  const vx = L.tx, vy = L.ty + L.R * 0.6, fy = L.floorY;
  if (id === 'pub' || id === 'club' || id === 'arena') {
    // mat
    g.save(); g.globalAlpha = 0.85;
    g.fillStyle = id === 'club' ? '#1a1030' : id === 'arena' ? '#5a0a14' : '#3a2a1a';
    g.beginPath(); g.moveTo(vx - L.R * 0.5, fy + 2); g.lineTo(vx + L.R * 0.5, fy + 2); g.lineTo(vx + w * 0.42, h); g.lineTo(vx - w * 0.42, h); g.closePath(); g.fill();
    g.strokeStyle = id === 'club' ? '#2ef2ff' : '#d8b15a'; g.lineWidth = 3; g.stroke();
    // oche line
    g.fillStyle = id === 'club' ? '#ff3fd2' : '#c9a55a';
    const oy = lerp(fy, h, 0.72); const ow = lerp(L.R * 0.5, w * 0.42, 0.72);
    g.fillRect(vx - ow * 0.8, oy, ow * 1.6, Math.max(4, h * 0.012));
    g.restore();
  }
  void vy;
}

const STATIC = {
  pub(g, w, h, L) {
    const fy = L.floorY;
    // wood panelled wall + wallpaper top
    g.fillStyle = vgrad(g, 0, fy, [[0, '#3a2414'], [1, '#22140a']]); g.fillRect(0, 0, w, fy);
    const wp = '#4a2a20';
    g.fillStyle = wp; g.fillRect(0, 0, w, fy * 0.55);
    g.save(); g.globalAlpha = 0.18; g.fillStyle = '#d8a060';
    for (let x = 0; x < w; x += 60) for (let y = 0; y < fy * 0.55; y += 60) { g.beginPath(); g.moveTo(x + 30, y + 8); g.lineTo(x + 44, y + 30); g.lineTo(x + 30, y + 52); g.lineTo(x + 16, y + 30); g.closePath(); g.fill(); }
    g.restore();
    const panel = woodTexture('#5a3418', 512, 256, 4);
    for (let x = 0; x < w; x += 300) { g.drawImage(panel, x, fy * 0.55, 300, fy * 0.45); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 4; g.strokeRect(x + 20, fy * 0.6, 260, fy * 0.33); }
    g.fillStyle = '#2a1608'; g.fillRect(0, fy * 0.53, w, fy * 0.03);
    // shelves of bottles on left & right
    const r = rng(3);
    for (const side of [0, 1]) {
      const sx = side ? w * 0.78 : w * 0.02, sw = w * 0.2;
      for (let s = 0; s < 3; s++) {
        const sy = fy * (0.18 + s * 0.13);
        g.fillStyle = '#3a200c'; g.fillRect(sx, sy, sw, 8);
        for (let b = 0; b < 9; b++) {
          const bx = sx + 8 + b * (sw / 9.5), bh = 40 + r() * 34, col = r.pick(['#2a6a2a', '#7a3a10', '#c8a040', '#3a1a5a', '#6aa0c0', '#a02a2a']);
          const bg = g.createLinearGradient(bx, 0, bx + 16, 0); bg.addColorStop(0, shade(col, -0.4)); bg.addColorStop(0.3, shade(col, 0.4)); bg.addColorStop(1, shade(col, -0.5));
          g.fillStyle = bg; rrect(g, bx, sy - bh, 16, bh, 4); g.fill();
          g.fillRect(bx + 5, sy - bh - 16, 6, 18);
          g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(bx + 2, sy - bh * 0.6, 12, bh * 0.25);
        }
      }
    }
    // framed pictures & mirror ad
    for (const [px, py, pw, ph] of [[w * 0.27, fy * 0.12, 120, 90], [w * 0.66, fy * 0.1, 100, 130]]) {
      g.fillStyle = '#c9a55a'; g.fillRect(px - 8, py - 8, pw + 16, ph + 16);
      g.fillStyle = vgrad(g, py, py + ph, [[0, '#6a8aa0'], [1, '#2a3a2a']]); g.fillRect(px, py, pw, ph);
      g.fillStyle = '#1a2a1a'; g.beginPath(); g.moveTo(px, py + ph); g.lineTo(px + pw * 0.4, py + ph * 0.4); g.lineTo(px + pw, py + ph); g.fill();
    }
    // window with rain
    const wx = w * 0.12, wy = fy * 0.6, ww = w * 0.12, wh = fy * 0.28;
    g.fillStyle = vgrad(g, wy, wy + wh, [[0, '#0a1424'], [1, '#1a2a3a']]); g.fillRect(wx, wy, ww, wh);
    g.strokeStyle = '#2a1608'; g.lineWidth = 8; g.strokeRect(wx, wy, ww, wh); g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2); g.stroke();
    // floorboards
    g.fillStyle = vgrad(g, fy, h, [[0, '#3a2414'], [1, '#5a361a']]); g.fillRect(0, fy, w, h - fy);
    const fb = woodTexture('#5a361a', 512, 512, 9);
    g.save(); g.globalAlpha = 0.6; g.drawImage(fb, 0, fy, w, h - fy); g.restore();
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2;
    for (let i = -14; i <= 14; i++) { g.beginPath(); g.moveTo(L.tx + i * 30, fy); g.lineTo(L.tx + i * w * 0.12, h); g.stroke(); }
    // bar counter on the right foreground side
    g.fillStyle = '#2a1608'; g.fillRect(w * 0.84, fy - 30, w * 0.16, 34);
    g.drawImage(woodTexture('#6a3a18', 256, 128, 12), w * 0.84, fy + 4, w * 0.16, h * 0.18);
    for (let i = 0; i < 3; i++) { const tx = w * 0.87 + i * 34; g.fillStyle = '#d8b15a'; g.fillRect(tx, fy - 90, 10, 60); g.fillStyle = ['#1a1a1a', '#c02a2a', '#2a6a2a'][i]; rrect(g, tx - 6, fy - 120, 22, 34, 6); g.fill(); }
  },
  tivoli(g, w, h, L) {
    const fy = L.floorY, r = rng(21);
    g.fillStyle = vgrad(g, 0, fy, [[0, '#0a0620'], [0.6, '#2a1040'], [1, '#5a2050']]); g.fillRect(0, 0, w, fy);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.8})`; g.fillRect(r() * w, r() * fy * 0.6, 1.5, 1.5); }
    // moon
    glow(g, w * 0.82, fy * 0.15, 120, '#fff4c8', 0.5); g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(w * 0.82, fy * 0.15, 34, 0, TAU); g.fill();
    // distant pagoda / pleasure garden silhouettes
    g.fillStyle = '#1a0a24';
    for (let i = 0; i < 9; i++) { const x = r() * w, s = 60 + r() * 120; g.beginPath(); g.arc(x, fy * 0.82, s, Math.PI, TAU); g.fill(); }
    g.fillStyle = '#120818'; g.fillRect(0, fy * 0.8, w, fy * 0.2);
    // pagoda tower
    const px = w * 0.2;
    for (let i = 0; i < 5; i++) { const pw = 120 - i * 18, py = fy * 0.78 - i * 55; g.fillStyle = '#2a1030'; g.fillRect(px - pw / 2, py - 40, pw, 40); g.fillStyle = '#3a1a40'; g.beginPath(); g.moveTo(px - pw / 2 - 26, py - 40); g.quadraticCurveTo(px, py - 70, px + pw / 2 + 26, py - 40); g.fill(); }
    // booth: striped awning and wooden counter framing the target
    const bx = L.tx - L.R * 2.6, bw = L.R * 5.2, by = L.ty - L.R * 2.0;
    g.fillStyle = '#3a0a20'; g.fillRect(bx, by, bw, fy - by);
    g.fillStyle = vgrad(g, by, fy, [[0, '#5a1a3a'], [1, '#2a0a1a']]); g.fillRect(bx + 20, by + L.R * 0.5, bw - 40, fy - by - L.R * 0.5);
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#f4f0e8' : '#d8203a'; g.beginPath(); g.moveTo(bx + i * bw / 12, by); g.lineTo(bx + (i + 1) * bw / 12, by); g.lineTo(bx + (i + 1) * bw / 12, by + L.R * 0.45); g.quadraticCurveTo(bx + (i + 0.5) * bw / 12, by + L.R * 0.62, bx + i * bw / 12, by + L.R * 0.45); g.fill(); }
    g.fillStyle = '#ffd23a'; g.font = `900 ${L.R * 0.22}px Georgia`; g.textAlign = 'center'; g.fillText('★ TIVOLI ★', L.tx, by - L.R * 0.12);
    // prize teddies on shelves
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = L.tx + side * L.R * (1.75 + i * 0.28), y = by + L.R * (1.0 + i * 0.05), c = ['#c8844a', '#f2a0c0', '#8ac0f0'][i];
      g.fillStyle = c; g.beginPath(); g.arc(x, y, L.R * 0.12, 0, TAU); g.arc(x, y - L.R * 0.15, L.R * 0.09, 0, TAU); g.fill();
      g.beginPath(); g.arc(x - L.R * 0.07, y - L.R * 0.23, L.R * 0.035, 0, TAU); g.arc(x + L.R * 0.07, y - L.R * 0.23, L.R * 0.035, 0, TAU); g.fill();
      g.fillStyle = '#111'; g.fillRect(x - 6, y - L.R * 0.17, 3, 3); g.fillRect(x + 4, y - L.R * 0.17, 3, 3);
    }
    // gravel path
    g.fillStyle = vgrad(g, fy, h, [[0, '#4a3a3a'], [1, '#6a5a50']]); g.fillRect(0, fy, w, h - fy);
    g.save(); g.globalAlpha = 0.35; g.drawImage(noiseTexture(256, 256, 31, 80), 0, fy, w, h - fy); g.restore();
    g.drawImage(woodTexture('#7a3a1a', 512, 64, 5), bx, fy - L.R * 0.15, bw, L.R * 0.2);
  },
  park(g, w, h, L) {
    const fy = L.floorY, r = rng(33);
    g.fillStyle = vgrad(g, 0, fy, [[0, '#3a8ae0'], [0.7, '#8ac8f0'], [1, '#d8f0ff']]); g.fillRect(0, 0, w, fy);
    // roller coaster track
    g.strokeStyle = '#d83a2a'; g.lineWidth = 8; g.beginPath();
    for (let x = 0; x <= w; x += 10) { const y = fy * 0.45 + Math.sin(x * 0.006) * fy * 0.18 + Math.sin(x * 0.017) * 30; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.strokeStyle = 'rgba(120,40,30,0.6)'; g.lineWidth = 4;
    for (let x = 0; x <= w; x += 46) { const y = fy * 0.45 + Math.sin(x * 0.006) * fy * 0.18 + Math.sin(x * 0.017) * 30; g.beginPath(); g.moveTo(x, y); g.lineTo(x, fy); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 46, fy); g.stroke(); }
    // tents
    for (let i = 0; i < 5; i++) { const x = r() * w, s = 70 + r() * 70; for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#fff' : r.pick(['#2a6ad8', '#d82a6a', '#2ab86a']); g.beginPath(); g.moveTo(x, fy * 0.75 - s); g.lineTo(x - s + k * s / 3, fy * 0.95); g.lineTo(x - s + (k + 1) * s / 3, fy * 0.95); g.fill(); } }
    // booth
    const bx = L.tx - L.R * 2.6, bw = L.R * 5.2, by = L.ty - L.R * 2.0;
    g.fillStyle = '#1a3a8a'; g.fillRect(bx, by, bw, fy - by);
    g.fillStyle = vgrad(g, by, fy, [[0, '#2a4a9a'], [1, '#14245a']]); g.fillRect(bx + 18, by + L.R * 0.5, bw - 36, fy - by - L.R * 0.5);
    for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#ffd23a' : '#2a6ad8'; g.beginPath(); g.moveTo(bx + i * bw / 10, by); g.lineTo(bx + (i + 1) * bw / 10, by); g.lineTo(bx + (i + 1) * bw / 10, by + L.R * 0.45); g.quadraticCurveTo(bx + (i + 0.5) * bw / 10, by + L.R * 0.62, bx + i * bw / 10, by + L.R * 0.45); g.fill(); }
    g.fillStyle = '#fff'; g.font = `900 ${L.R * 0.2}px "Arial Black", Arial`; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#d82a2a'; g.strokeText('STEP RIGHT UP!', L.tx, by - L.R * 0.12); g.fillText('STEP RIGHT UP!', L.tx, by - L.R * 0.12);
    // tarmac
    g.fillStyle = vgrad(g, fy, h, [[0, '#6a6a70'], [1, '#8a8a90']]); g.fillRect(0, fy, w, h - fy);
    g.save(); g.globalAlpha = 0.3; g.drawImage(noiseTexture(256, 256, 7, 70), 0, fy, w, h - fy); g.restore();
    g.fillStyle = '#ffd23a'; for (let i = -6; i < 7; i++) { g.beginPath(); g.moveTo(L.tx + i * 40 - 4, fy); g.lineTo(L.tx + i * 40 + 4, fy); g.lineTo(L.tx + i * w * 0.18 + 30, h); g.lineTo(L.tx + i * w * 0.18 - 30, h); g.globalAlpha = 0.08; g.fill(); g.globalAlpha = 1; }
  },
  club(g, w, h, L) {
    const fy = L.floorY;
    g.fillStyle = vgrad(g, 0, fy, [[0, '#05030c'], [1, '#160c2a']]); g.fillRect(0, 0, w, fy);
    // brick wall texture
    g.save(); g.globalAlpha = 0.25;
    for (let y = 0; y < fy; y += 30) for (let x = (y / 30 % 2) * 30; x < w; x += 60) { g.fillStyle = '#2a1a3a'; g.fillRect(x + 2, y + 2, 56, 26); }
    g.restore();
    // speaker stacks
    for (const sx of [w * 0.04, w * 0.84]) for (let i = 0; i < 3; i++) {
      const y = fy - (i + 1) * w * 0.07, s = w * 0.12;
      g.fillStyle = '#121218'; rrect(g, sx, y, s, w * 0.068, 8); g.fill(); g.strokeStyle = '#2a2a3a'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#05050a'; g.beginPath(); g.arc(sx + s * 0.5, y + w * 0.034, w * 0.026, 0, TAU); g.fill();
      g.strokeStyle = '#3a3a4a'; g.beginPath(); g.arc(sx + s * 0.5, y + w * 0.034, w * 0.018, 0, TAU); g.stroke();
    }
    // DJ booth
    g.fillStyle = '#1a1030'; g.fillRect(w * 0.6, fy - 70, w * 0.16, 70); g.strokeStyle = '#2ef2ff'; g.lineWidth = 3; g.strokeRect(w * 0.6, fy - 70, w * 0.16, 70);
    // LED floor tiles
    const tiles = 14;
    for (let j = 0; j < 8; j++) for (let i = -tiles; i <= tiles; i++) {
      const y0 = lerp(fy, h, Math.pow(j / 8, 1.6)), y1 = lerp(fy, h, Math.pow((j + 1) / 8, 1.6));
      const x0a = L.tx + i * lerp(30, w * 0.13, j / 8), x1a = L.tx + (i + 1) * lerp(30, w * 0.13, j / 8);
      const x0b = L.tx + i * lerp(30, w * 0.13, (j + 1) / 8), x1b = L.tx + (i + 1) * lerp(30, w * 0.13, (j + 1) / 8);
      g.fillStyle = (i + j) % 2 ? '#140a24' : '#0c0618';
      g.beginPath(); g.moveTo(x0a, y0); g.lineTo(x1a, y0); g.lineTo(x1b, y1); g.lineTo(x0b, y1); g.closePath(); g.fill();
    }
  },
  barn(g, w, h, L) {
    const fy = L.floorY, r = rng(44);
    // vertical planks with gaps
    const pw = Math.max(60, w / 22);
    for (let x = 0; x < w; x += pw) {
      g.drawImage(woodTexture(r.pick(['#7a4a24', '#6a3e1e', '#84522a']), 128, 512, 20 + Math.floor(x / pw) % 6, true), x, 0, pw - 4, fy);
      g.fillStyle = '#0a0602'; g.fillRect(x + pw - 4, 0, 4, fy);
    }
    g.fillStyle = 'rgba(30,15,5,0.35)'; g.fillRect(0, 0, w, fy);
    // cross beams
    g.drawImage(woodTexture('#5a3418', 512, 64, 3), 0, fy * 0.08, w, 40);
    g.drawImage(woodTexture('#5a3418', 512, 64, 4), 0, fy * 0.5, w, 30);
    // tools on the wall
    const tools = [[w * 0.12, 'pitchfork'], [w * 0.2, 'saw'], [w * 0.8, 'horseshoe'], [w * 0.88, 'rake']];
    for (const [x, t] of tools) {
      g.strokeStyle = '#8a6a3a'; g.lineWidth = 8;
      if (t === 'pitchfork' || t === 'rake') { g.beginPath(); g.moveTo(x, fy * 0.15); g.lineTo(x, fy * 0.6); g.stroke(); g.strokeStyle = '#8a8f96'; g.lineWidth = 4; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x + i * 10, fy * 0.15); g.lineTo(x + i * 10, fy * (t === 'rake' ? 0.18 : 0.06)); g.stroke(); } g.beginPath(); g.moveTo(x - 22, fy * 0.15); g.lineTo(x + 22, fy * 0.15); g.stroke(); }
      if (t === 'saw') { g.fillStyle = '#a8aeb4'; g.beginPath(); g.moveTo(x - 50, fy * 0.3); g.lineTo(x + 60, fy * 0.33); g.lineTo(x + 60, fy * 0.38); g.lineTo(x - 50, fy * 0.4); g.fill(); g.fillStyle = '#6a3a1a'; g.fillRect(x - 76, fy * 0.29, 28, 40); }
      if (t === 'horseshoe') { g.strokeStyle = '#8a8f96'; g.lineWidth = 10; g.beginPath(); g.arc(x, fy * 0.3, 26, 0.3, Math.PI - 0.3, true); g.stroke(); }
    }
    // hay bales
    for (const [x, y, s] of [[w * 0.06, fy, 1.2], [w * 0.14, fy, 1], [w * 0.09, fy - 90, 1], [w * 0.88, fy, 1.3], [w * 0.96, fy - 20, 1]]) {
      const bw = 170 * s, bh = 100 * s;
      g.fillStyle = vgrad(g, y - bh, y, [[0, '#e8c860'], [1, '#a8882a']]); rrect(g, x - bw / 2, y - bh, bw, bh, 14); g.fill();
      g.strokeStyle = 'rgba(120,90,20,0.6)'; g.lineWidth = 2; for (let i = 0; i < 30; i++) { const xx = x - bw / 2 + r() * bw, yy = y - bh + r() * bh; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + r() * 20 - 10, yy + r() * 8); g.stroke(); }
      g.strokeStyle = '#6a4a1a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - bw / 4, y - bh); g.lineTo(x - bw / 4, y); g.moveTo(x + bw / 4, y - bh); g.lineTo(x + bw / 4, y); g.stroke();
    }
    // lane cage (chain link sides)
    g.save(); g.globalAlpha = 0.25; g.strokeStyle = '#c8ccd0'; g.lineWidth = 1.5;
    for (const side of [-1, 1]) { const x0 = L.tx + side * L.R * 2.2; for (let y = fy * 0.15; y < fy; y += 18) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + side * 40, y + 18); g.stroke(); g.beginPath(); g.moveTo(x0 + side * 40, y); g.lineTo(x0, y + 18); g.stroke(); } }
    g.restore();
    // dirt floor with straw
    g.fillStyle = vgrad(g, fy, h, [[0, '#4a3218'], [1, '#6a4a28']]); g.fillRect(0, fy, w, h - fy);
    g.save(); g.globalAlpha = 0.4; g.drawImage(noiseTexture(256, 256, 51, 90), 0, fy, w, h - fy); g.restore();
    g.strokeStyle = 'rgba(230,200,100,0.5)'; g.lineWidth = 2;
    for (let i = 0; i < 260; i++) { const x = r() * w, y = fy + r() * (h - fy), a = r() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 4); g.stroke(); }
  },
  range(g, w, h, L) {
    const fy = L.floorY, r = rng(55);
    g.fillStyle = vgrad(g, 0, fy, [[0, '#5aa0e0'], [0.65, '#bfe0f4'], [1, '#f0f0d8']]); g.fillRect(0, 0, w, fy);
    glow(g, w * 0.15, fy * 0.18, 200, '#fff8d0', 0.7);
    // mountains
    for (let k = 0; k < 2; k++) {
      g.fillStyle = k ? '#6a8aa0' : '#8aa8c0'; g.beginPath(); g.moveTo(0, fy * 0.75);
      for (let x = 0; x <= w; x += 40) g.lineTo(x, fy * (0.48 + k * 0.1) + Math.sin(x * 0.004 + k * 3) * fy * 0.1 + Math.sin(x * 0.013 + k) * fy * 0.04);
      g.lineTo(w, fy * 0.8); g.lineTo(0, fy * 0.8); g.fill();
      if (!k) { g.fillStyle = 'rgba(255,255,255,0.75)'; for (let x = 0; x <= w; x += 40) { const y = fy * 0.48 + Math.sin(x * 0.004) * fy * 0.1 + Math.sin(x * 0.013) * fy * 0.04; if (y < fy * 0.45) { g.beginPath(); g.moveTo(x - 20, y + 16); g.lineTo(x, y); g.lineTo(x + 20, y + 16); g.fill(); } } }
    }
    // pine tree line
    for (let i = 0; i < 70; i++) {
      const x = r() * w, s = 40 + r() * 70, y = fy * 0.82 + r() * 20;
      g.fillStyle = shade('#1e4a2a', r() * 0.2 - 0.1);
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x, y - s - k * -s * 0.3 - s * 0.6); g.lineTo(x - s * 0.4 + k * 6, y - k * s * 0.3); g.lineTo(x + s * 0.4 - k * 6, y - k * s * 0.3); g.fill(); }
    }
    // grass
    g.fillStyle = vgrad(g, fy * 0.86, h, [[0, '#4a7a2a'], [1, '#2a5a1a']]); g.fillRect(0, fy * 0.86, w, h - fy * 0.86);
    g.save(); g.globalAlpha = 0.25; g.drawImage(noiseTexture(256, 256, 61, 90), 0, fy * 0.86, w, h - fy * 0.86); g.restore();
    g.strokeStyle = 'rgba(30,60,10,0.6)'; g.lineWidth = 2;
    for (let i = 0; i < 500; i++) { const x = r() * w, y = fy * 0.9 + Math.pow(r(), 0.7) * (h - fy * 0.9), s = 4 + (y - fy) / h * 22; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 6 - 3, y - s); g.stroke(); }
    // fence
    g.fillStyle = '#8a6a3a';
    for (let x = 0; x < w; x += 120) { g.fillRect(x, fy * 0.82, 10, fy * 0.12); }
    g.fillRect(0, fy * 0.85, w, 8); g.fillRect(0, fy * 0.9, w, 8);
    // shooting line
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(0, lerp(fy, h, 0.75), w, 5);
  },
  arena(g, w, h, L) {
    const fy = L.floorY, r = rng(66);
    g.fillStyle = vgrad(g, 0, fy, [[0, '#0a0814'], [1, '#241a34']]); g.fillRect(0, 0, w, fy);
    // stone arches
    for (let i = 0; i < 7; i++) {
      const x = i * w / 6, aw = w / 7;
      g.fillStyle = '#2a2234'; g.fillRect(x - aw * 0.1, 0, aw * 0.2, fy);
      g.strokeStyle = '#3a3048'; g.lineWidth = 14; g.beginPath(); g.arc(x + w / 12, fy * 0.4, w / 14, Math.PI, TAU); g.stroke();
    }
    // tiers of crowd seating (silhouettes drawn in animated layer)
    for (let k = 0; k < 4; k++) { g.fillStyle = shade('#1a1424', k * 0.05); g.fillRect(0, fy * (0.45 + k * 0.12), w, fy * 0.12); g.fillStyle = '#c9a55a'; g.fillRect(0, fy * (0.45 + k * 0.12), w, 3); }
    // banners
    for (let i = 0; i < 6; i++) {
      const x = w * (0.08 + i * 0.17), c = ['#8a0a1a', '#1a3a8a', '#0a6a3a', '#8a6a0a', '#5a1a7a', '#8a0a1a'][i];
      g.fillStyle = c; g.beginPath(); g.moveTo(x - 40, 0); g.lineTo(x + 40, 0); g.lineTo(x + 40, fy * 0.36); g.lineTo(x, fy * 0.31); g.lineTo(x - 40, fy * 0.36); g.fill();
      g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(x, fy * 0.14, 16, 0, TAU); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x, fy * 0.14, 8, 0, TAU); g.fill();
    }
    // polished floor
    g.fillStyle = vgrad(g, fy, h, [[0, '#3a2a1a'], [1, '#1a120a']]); g.fillRect(0, fy, w, h - fy);
    for (let j = 0; j < 12; j++) { g.strokeStyle = 'rgba(201,165,90,0.15)'; g.lineWidth = 2; const y = lerp(fy, h, Math.pow(j / 12, 1.5)); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    void r;
  },
};

// ---- animated layer -------------------------------------------------------------
function crowd(g, w, y0, n, color, t, scale = 1, seed = 1, bob = 1) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, s = (22 + r() * 12) * scale, ph = r() * 10;
    const yy = y0 + r() * 14 * scale - Math.abs(Math.sin(t * (2 + r() * 2) + ph)) * 6 * bob * scale;
    g.fillStyle = shade(color, r() * 0.15);
    g.beginPath(); g.arc(x, yy - s * 1.3, s * 0.42, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(x, yy, s * 0.62, s * 0.9, 0, Math.PI, TAU); g.fill();
    g.fillRect(x - s * 0.62, yy, s * 1.24, s * 1.5);
    if (r() < 0.15 && bob > 1) { g.fillRect(x + s * 0.4, yy - s * 2.2 - Math.sin(t * 6 + ph) * 8, s * 0.2, s * 1.2); }
  }
}
const ANIM = {
  pub(g, w, h, t, L, q) {
    // hanging lamps with glow cones, flickering
    for (const lx of [w * 0.28, w * 0.5, w * 0.72]) {
      const f = 0.92 + 0.08 * Math.sin(t * 13 + lx) * Math.sin(t * 7.3);
      g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, L.floorY * 0.12); g.stroke();
      g.fillStyle = '#2a4a2a'; g.beginPath(); g.moveTo(lx - 50, L.floorY * 0.2); g.quadraticCurveTo(lx, L.floorY * 0.06, lx + 50, L.floorY * 0.2); g.fill();
      glow(g, lx, L.floorY * 0.2, 220, '#ffb45a', 0.45 * f);
      if (q) { g.save(); g.globalCompositeOperation = 'lighter'; const cg = g.createLinearGradient(0, L.floorY * 0.2, 0, h); cg.addColorStop(0, `rgba(255,190,110,${0.13 * f})`); cg.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = cg; g.beginPath(); g.moveTo(lx - 40, L.floorY * 0.2); g.lineTo(lx + 40, L.floorY * 0.2); g.lineTo(lx + 300, h); g.lineTo(lx - 300, h); g.fill(); g.restore(); }
    }
    // rain on the window
    const wx = w * 0.12, wy = L.floorY * 0.6, ww = w * 0.12, wh = L.floorY * 0.28;
    g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip(); g.strokeStyle = 'rgba(160,190,230,0.45)'; g.lineWidth = 1.5;
    const r = rng(Math.floor(t * 20)); for (let i = 0; i < 30; i++) { const x = wx + r() * ww, y = wy + r() * wh; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y + 14); g.stroke(); }
    g.restore();
    // dust motes
    if (q) { const r2 = rng(7); g.fillStyle = 'rgba(255,220,170,0.4)'; for (let i = 0; i < 40; i++) { const x = (r2() * w + t * 6 * (r2() + 0.2)) % w, y = (r2() * L.floorY + Math.sin(t + i) * 20); g.fillRect(x, y, 2, 2); } }
  },
  tivoli(g, w, h, t, L, q) {
    const fy = L.floorY;
    // carousel lights in distance
    for (let i = 0; i < 16; i++) { const a = t * 0.5 + i / 16 * TAU; const x = w * 0.62 + Math.cos(a) * 110, y = fy * 0.74 + Math.sin(a) * 14; if (Math.sin(a) > -0.2) glow(g, x, y, 14, i % 2 ? '#ffd27a' : '#ff6aa8', 0.9); }
    stringLights(g, 0, fy * 0.08, w * 0.5, fy * 0.18, fy * 0.16, 18, ['#ffd27a', '#ff6a8a', '#8ad0ff', '#aaffaa'], t, 1);
    stringLights(g, w * 0.5, fy * 0.18, w, fy * 0.06, fy * 0.16, 18, ['#ffd27a', '#ff6a8a', '#8ad0ff', '#aaffaa'], t, 2);
    // booth bulbs chasing
    const bx = L.tx - L.R * 2.6, bw = L.R * 5.2, by = L.ty - L.R * 2.0;
    for (let i = 0; i < 26; i++) { const on = (i + Math.floor(t * 6)) % 3 === 0; const x = bx + i * bw / 25; glow(g, x, by + 4, on ? 22 : 12, '#ffe08a', on ? 0.9 : 0.4); }
    // fireworks occasionally
    const ft = t % 7;
    if (q && ft < 1.6) { const fx = w * (0.3 + ((Math.floor(t / 7) * 0.37) % 0.5)), fyy = fy * 0.22; const k = ft / 1.6; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; glow(g, fx + Math.cos(a) * k * 120, fyy + Math.sin(a) * k * 120 + k * k * 40, 8, ['#ff6a8a', '#ffd27a', '#8ad0ff'][i % 3], 1 - k); } }
    crowd(g, w, h * 0.97, 18, '#120818', t, 2.2, 5, 1);
  },
  park(g, w, h, t, L, q) {
    const fy = L.floorY;
    // ferris wheel
    const cx = w * 0.82, cy = fy * 0.42, rr = Math.min(w, h) * 0.22;
    g.strokeStyle = '#e8e8f0'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke();
    g.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = t * 0.15 + i / 12 * TAU; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); g.stroke(); g.fillStyle = ['#d82a2a', '#2a6ad8', '#ffd23a', '#2ab86a'][i % 4]; rrect(g, cx + Math.cos(a) * rr - 14, cy + Math.sin(a) * rr, 28, 24, 6); g.fill(); }
    g.lineWidth = 8; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - rr * 0.5, fy); g.moveTo(cx, cy); g.lineTo(cx + rr * 0.5, fy); g.stroke();
    // clouds
    const r = rng(12); for (let i = 0; i < 5; i++) { const x = (r() * w + t * 8 * (0.5 + r())) % (w + 300) - 150, y = fy * (0.08 + r() * 0.2); g.fillStyle = 'rgba(255,255,255,0.85)'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + k * 30, y + Math.sin(k) * 10, 30 + (k % 2) * 12, 0, TAU); g.fill(); } }
    // coaster car
    const cxp = ((t * 220) % (w + 400)) - 200; const cyp = fy * 0.45 + Math.sin(cxp * 0.006) * fy * 0.18 + Math.sin(cxp * 0.017) * 30;
    g.fillStyle = '#ffd23a'; rrect(g, cxp - 50, cyp - 26, 100, 22, 6); g.fill(); g.fillStyle = '#2a2a2a'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cxp - 30 + i * 30, cyp - 32, 8, 0, TAU); g.fill(); }
    // balloons floating
    if (q) for (let i = 0; i < 4; i++) { const x = (i * 400 + t * 20) % w, y = fy * 0.9 - ((t * 30 + i * 200) % (fy * 0.9)); g.fillStyle = ['#d82a6a', '#2a6ad8', '#ffd23a', '#2ab86a'][i]; g.beginPath(); g.ellipse(x, y, 14, 18, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.moveTo(x, y + 18); g.lineTo(x + 4, y + 50); g.stroke(); }
    crowd(g, w, h * 0.98, 16, '#2a3a5a', t, 2.2, 8, 1);
  },
  club(g, w, h, t, L, q) {
    const fy = L.floorY;
    // neon sign
    const flick = Math.sin(t * 30) > 0.95 ? 0.4 : 1;
    g.save(); g.font = `italic 900 ${Math.min(w, h) * 0.07}px "Arial Black", Arial`; g.textAlign = 'center';
    g.shadowColor = '#ff3fd2'; g.shadowBlur = 30; g.fillStyle = `rgba(255,120,230,${flick})`; g.fillText('BULLSEYE', w * 0.5, fy * 0.14);
    g.shadowColor = '#2ef2ff'; g.fillStyle = 'rgba(160,250,255,0.95)'; g.font = `700 ${Math.min(w, h) * 0.03}px Arial`; g.fillText('· club ·', w * 0.5, fy * 0.2);
    g.restore();
    // lasers
    if (q) { g.save(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 6; i++) { const a = Math.sin(t * 0.8 + i) * 0.7 + Math.PI / 2; const ox = w * (i < 3 ? 0.1 : 0.9), oy = fy * 0.05; g.strokeStyle = i % 2 ? 'rgba(46,242,255,0.35)' : 'rgba(255,63,210,0.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a) * w * (i < 3 ? 1 : -1), oy + Math.sin(a) * h); g.stroke(); } g.restore(); }
    // disco ball
    const bx = w * 0.5, by = fy * 0.32, br = Math.min(w, h) * 0.04;
    g.strokeStyle = '#555'; g.beginPath(); g.moveTo(bx, 0); g.lineTo(bx, by - br); g.stroke();
    for (let y = -br; y < br; y += br / 5) for (let x = -br; x < br; x += br / 5) { if (x * x + y * y > br * br) continue; const v = 0.5 + 0.5 * Math.sin(t * 4 + x * 0.3 + y * 0.2); g.fillStyle = `rgb(${150 + v * 100},${150 + v * 100},${170 + v * 85})`; g.fillRect(bx + x, by + y, br / 5 - 1, br / 5 - 1); }
    if (q) { const r = rng(3); for (let i = 0; i < 40; i++) { const a = r() * TAU + t * 0.4, d = r() * Math.max(w, h) * 0.6; glow(g, bx + Math.cos(a) * d, by + Math.sin(a) * d * 0.6, 10, i % 2 ? '#2ef2ff' : '#ff3fd2', 0.5); } }
    // LED floor pulse
    const beat = Math.pow(1 - ((t * 2.05) % 1), 3);
    g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,63,210,${0.08 * beat})`; g.fillRect(0, fy, w, h - fy); g.restore();
    // speaker cone pump
    for (const sx of [w * 0.04, w * 0.84]) for (let i = 0; i < 3; i++) { const y = fy - (i + 1) * w * 0.07 + w * 0.034; g.strokeStyle = `rgba(46,242,255,${0.3 * beat})`; g.lineWidth = 3; g.beginPath(); g.arc(sx + w * 0.06, y, w * 0.026 + beat * 4, 0, TAU); g.stroke(); }
    crowd(g, w, h * 0.98, 22, '#0b0716', t * 2.05, 2.2, 11, 2);
    // haze
    g.fillStyle = 'rgba(120,60,180,0.06)'; g.fillRect(0, 0, w, h);
  },
  barn(g, w, h, t, L, q) {
    // light shafts through plank gaps with dust
    if (q) {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const x = w * (0.15 + i * 0.18), a = 0.07 + 0.03 * Math.sin(t * 0.5 + i);
        const gr = g.createLinearGradient(x, 0, x + 260, L.floorY + 200); gr.addColorStop(0, `rgba(255,220,150,${a})`); gr.addColorStop(1, 'rgba(255,220,150,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 26, 0); g.lineTo(x + 300, h); g.lineTo(x + 200, h); g.fill();
      }
      g.restore();
      const r = rng(9); g.fillStyle = 'rgba(255,230,180,0.6)';
      for (let i = 0; i < 70; i++) { const x = (r() * w + Math.sin(t * 0.3 + i) * 30), y = (r() * h + t * 8 * r()) % h; g.fillRect(x, y, 2, 2); }
    }
    // swinging lantern
    const lx = w * 0.5, ly = L.floorY * 0.14, a = Math.sin(t * 1.2) * 0.08;
    const ex = lx + Math.sin(a) * 60, ey = ly + Math.cos(a) * 60;
    g.strokeStyle = '#222'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, 0); g.lineTo(ex, ey); g.stroke();
    glow(g, ex, ey + 30, 240, '#ffb45a', 0.5 + 0.05 * Math.sin(t * 9));
    g.fillStyle = '#2a2a2a'; g.fillRect(ex - 18, ey, 36, 8); g.fillStyle = 'rgba(255,200,120,0.9)'; rrect(g, ex - 15, ey + 8, 30, 40, 6); g.fill(); g.fillStyle = '#2a2a2a'; g.fillRect(ex - 18, ey + 46, 36, 8);
    crowd(g, w, h * 0.985, 10, '#1a1008', t, 2.4, 14, 1);
  },
  range(g, w, h, t, L, q) {
    // wind flags (strength from L.wind)
    const wind = L.wind || 0;
    for (const fx of [w * 0.08, w * 0.92, L.tx + L.R * 2.4]) {
      const fy0 = L.floorY * 0.62;
      g.strokeStyle = '#ddd'; g.lineWidth = 4; g.beginPath(); g.moveTo(fx, fy0); g.lineTo(fx, L.floorY * 0.95); g.stroke();
      const len = 50 + Math.abs(wind) * 30, dir = Math.sign(wind) || 1, droop = 1 - Math.min(1, Math.abs(wind) / 2.5);
      g.fillStyle = '#ff6a1a'; g.beginPath(); g.moveTo(fx, fy0);
      for (let i = 0; i <= 8; i++) { const u = i / 8; g.lineTo(fx + dir * u * len * (1 - droop * 0.6), fy0 + u * droop * 40 + Math.sin(t * 8 + u * 6) * 4 * (0.5 + Math.abs(wind))); }
      for (let i = 8; i >= 0; i--) { const u = i / 8; g.lineTo(fx + dir * u * len * (1 - droop * 0.6), fy0 + 20 - u * 6 + u * droop * 40 + Math.sin(t * 8 + u * 6) * 4 * (0.5 + Math.abs(wind))); }
      g.fill();
    }
    // birds
    if (q) { for (let i = 0; i < 4; i++) { const x = ((t * 40 + i * 300) % (w + 200)) - 100, y = L.floorY * (0.15 + i * 0.04) + Math.sin(t + i) * 10, f = Math.sin(t * 8 + i) * 8; g.strokeStyle = '#2a2a2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 12, y - f); g.quadraticCurveTo(x - 4, y - 4, x, y); g.quadraticCurveTo(x + 4, y - 4, x + 12, y - f); g.stroke(); } }
    // swaying grass in front
    if (q) { g.strokeStyle = 'rgba(40,90,20,0.9)'; g.lineWidth = 3; const r = rng(4); for (let i = 0; i < 140; i++) { const x = r() * w, y = h - r() * h * 0.06, s = 20 + r() * 30, sw = Math.sin(t * 2 + x * 0.01) * 6 + wind * 6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sw * 0.5, y - s * 0.6, x + sw, y - s); g.stroke(); } }
  },
  arena(g, w, h, t, L, q) {
    const fy = L.floorY;
    for (let k = 0; k < 4; k++) crowd(g, w, fy * (0.55 + k * 0.12), 36, shade('#14101e', k * 0.05), t + k, 0.7 + k * 0.15, 30 + k, 2);
    // torches
    for (const x of [w * 0.03, w * 0.97, w * 0.3, w * 0.7]) { const fl = Math.sin(t * 17 + x) * 0.1 + 0.9; glow(g, x, fy * 0.35, 120, '#ff9a3a', 0.6 * fl); g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(x - 10, fy * 0.36); g.quadraticCurveTo(x, fy * 0.3 - 20 * fl, x + 10, fy * 0.36); g.fill(); g.fillStyle = '#4a3a2a'; g.fillRect(x - 6, fy * 0.36, 12, 40); }
    // spotlights sweeping
    if (q) { g.save(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 2; i++) { const a = Math.sin(t * 0.6 + i * 2) * 0.4; const ox = w * (i ? 0.85 : 0.15); g.fillStyle = 'rgba(255,240,200,0.07)'; g.beginPath(); g.moveTo(ox, 0); g.lineTo(L.tx + Math.sin(a) * w * 0.3 - 160, h); g.lineTo(L.tx + Math.sin(a) * w * 0.3 + 160, h); g.fill(); } g.restore(); }
    shadowEllipse(g, L.tx, fy + 10, L.R * 2, 30, 0.3);
  },
};

export { vgrad };
