// Projectiles and target faces. Targets are drawn around (cx, cy) with
// radius R = 1.0 in "target space" (the scoring face).
import { TAU, shade, rgba, rng, clamp } from '../core/util.js';
import { woodTexture, noiseTexture, glow } from './paint.js';

export const DART_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const DART_R = { bull: 0.0374, obull: 0.0935, tIn: 0.582, tOut: 0.629, dIn: 0.953, dOut: 1.0 };

// ---- projectiles -------------------------------------------------------------------
// Local axis: +x is the direction of flight (tip). opts.size scales.
export function drawProjectile(g, kind, x, y, ang, sc = 1, o = {}) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(sc * (o.size || 1), sc * (o.size || 1));
  if (o.squash) g.scale(o.squash, 1);
  const col = o.color || '#d8263a';
  if (kind === 'dart') {
    // steel tip
    g.fillStyle = '#c8ccd2'; g.beginPath(); g.moveTo(60, 0); g.lineTo(34, -2.2); g.lineTo(34, 2.2); g.closePath(); g.fill();
    // knurled tungsten barrel
    const bg = g.createLinearGradient(0, -7, 0, 7); bg.addColorStop(0, '#9aa2ad'); bg.addColorStop(0.35, '#eef2f6'); bg.addColorStop(1, '#4b525b');
    g.fillStyle = bg; g.beginPath(); g.moveTo(34, -4); g.quadraticCurveTo(20, -7.5, 2, -5.5); g.lineTo(2, 5.5); g.quadraticCurveTo(20, 7.5, 34, 4); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,30,30,0.5)'; g.lineWidth = 1; for (let i = 6; i < 32; i += 3.2) { g.beginPath(); g.moveTo(i, -6); g.lineTo(i + 2, 6); g.stroke(); }
    // shaft
    g.fillStyle = o.shaft || '#202020'; g.fillRect(-26, -2.6, 28, 5.2);
    // flights (two visible wings)
    g.fillStyle = col;
    g.beginPath(); g.moveTo(-14, 0); g.lineTo(-30, -17); g.lineTo(-50, -17); g.lineTo(-46, 0); g.closePath(); g.fill();
    g.fillStyle = shade(col, -0.3);
    g.beginPath(); g.moveTo(-14, 0); g.lineTo(-30, 15); g.lineTo(-50, 15); g.lineTo(-46, 0); g.closePath(); g.fill();
    g.strokeStyle = o.flight2 || '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-22, -7); g.lineTo(-44, -12); g.stroke();
  } else if (kind === 'arrow') {
    const L = o.length || 320, off = o.nockAtOrigin ? L - 40 : 0;
    g.translate(o.nockAtOrigin ? 0 : -L + 40, 0);
    g.fillStyle = '#c99a5b'; g.fillRect(0, -3, L - 30, 6);
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(0, -3, L - 30, 2);
    g.fillStyle = '#9aa0a8'; g.beginPath(); g.moveTo(L + 8, 0); g.lineTo(L - 34, -8); g.lineTo(L - 28, 0); g.lineTo(L - 34, 8); g.closePath(); g.fill();
    g.fillStyle = col; g.beginPath(); g.moveTo(12, -3); g.quadraticCurveTo(30, -22, 70, -18); g.lineTo(62, -3); g.closePath(); g.fill();
    g.fillStyle = o.fletch2 || '#f2f2f2'; g.beginPath(); g.moveTo(12, 3); g.quadraticCurveTo(30, 22, 70, 18); g.lineTo(62, 3); g.closePath(); g.fill();
    g.fillStyle = '#222'; g.fillRect(-6, -4, 8, 8);
    void off;
  } else if (kind === 'axe') {
    // handle along x from -110 to +60, head at +60
    const hg = g.createLinearGradient(0, -9, 0, 9); hg.addColorStop(0, '#d8a466'); hg.addColorStop(0.5, '#a8743c'); hg.addColorStop(1, '#5e3c1c');
    g.fillStyle = hg; g.beginPath(); g.moveTo(-120, -8); g.quadraticCurveTo(-30, -12, 70, -8); g.lineTo(70, 8); g.quadraticCurveTo(-30, 12, -120, 9); g.quadraticCurveTo(-132, 0, -120, -8); g.fill();
    g.fillStyle = o.grip || '#2a1f18'; g.fillRect(-118, -9.5, 40, 19);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.5; for (let i = -116; i < -80; i += 6) { g.beginPath(); g.moveTo(i, -9); g.lineTo(i + 4, 9); g.stroke(); }
    // head
    const sg = g.createLinearGradient(40, -60, 90, 60); sg.addColorStop(0, '#f4f6f8'); sg.addColorStop(0.35, '#9ea7b0'); sg.addColorStop(0.7, '#5a636d'); sg.addColorStop(1, '#c9d0d6');
    g.fillStyle = sg;
    g.beginPath(); g.moveTo(44, -14); g.lineTo(80, -14); g.quadraticCurveTo(88, -40, 108, -58); g.quadraticCurveTo(122, 0, 108, 58); g.quadraticCurveTo(88, 40, 80, 14); g.lineTo(44, 14); g.quadraticCurveTo(38, 0, 44, -14); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(108, -56); g.quadraticCurveTo(121, 0, 108, 56); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(96, -40); g.quadraticCurveTo(104, 0, 96, 40); g.stroke();
    g.fillStyle = '#2c3238'; g.beginPath(); g.ellipse(58, 0, 7, 10, 0, 0, TAU); g.fill();
  } else if (kind === 'knife') {
    const bg = g.createLinearGradient(0, -10, 0, 10); bg.addColorStop(0, '#fbfcfd'); bg.addColorStop(0.45, '#b9c1c9'); bg.addColorStop(1, '#646d76');
    g.fillStyle = bg; g.beginPath(); g.moveTo(90, 0); g.quadraticCurveTo(60, -12, 8, -11); g.lineTo(8, 9); g.quadraticCurveTo(60, 8, 90, 0); g.fill();
    g.strokeStyle = 'rgba(40,40,40,0.4)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(10, -2); g.lineTo(70, -2); g.stroke();
    g.fillStyle = '#5b6570'; g.fillRect(2, -15, 7, 30);
    const hg = g.createLinearGradient(0, -9, 0, 9); hg.addColorStop(0, shade(o.handle || '#3a2416', 0.35)); hg.addColorStop(1, shade(o.handle || '#3a2416', -0.4));
    g.fillStyle = hg; g.beginPath(); g.moveTo(2, -8); g.lineTo(-60, -9); g.quadraticCurveTo(-70, 0, -60, 9); g.lineTo(2, 8); g.fill();
    g.fillStyle = '#d0b070'; for (const px of [-14, -36, -54]) { g.beginPath(); g.arc(px, 0, 2.6, 0, TAU); g.fill(); }
  } else if (kind === 'ball') {
    const r = 18;
    const bg = g.createRadialGradient(-6, -7, 2, 0, 0, r);
    bg.addColorStop(0, shade(o.ballColor || '#f2f2f2', 0.4)); bg.addColorStop(0.6, o.ballColor || '#e9e9e9'); bg.addColorStop(1, shade(o.ballColor || '#e9e9e9', -0.45));
    g.fillStyle = bg; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    if (!o.plain) { g.strokeStyle = o.seam || '#c22'; g.lineWidth = 1.6; g.beginPath(); g.arc(-r * 1.15, 0, r * 0.9, -0.75, 0.75); g.stroke(); g.beginPath(); g.arc(r * 1.15, 0, r * 0.9, Math.PI - 0.75, Math.PI + 0.75); g.stroke(); }
  }
  g.restore();
}

// Stuck projectile seen from the front (3D / FPV). (x, y) is the hit point.
export function drawStuck(g, kind, x, y, R, o = {}) {
  const s = R / 520;
  g.save(); g.translate(x, y);
  if (kind === 'dart') {
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(14 * s, 16 * s, 10 * s, 4 * s, 0.6, 0, TAU); g.fill();
    g.rotate(-2.35 + (o.wob || 0)); drawProjectile(g, 'dart', 0, 0, 0, s * 1.6, { ...o, squash: 0.55 });
    g.translate(-60 * s, 0);
  } else if (kind === 'arrow') {
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(10 * s, 12 * s, 9 * s, 4 * s, 0.6, 0, TAU); g.fill();
    g.rotate(-2.2 + (o.wob || 0)); g.scale(s * 1.4 * 0.45, s * 1.4);
    drawProjectile(g, 'arrow', 0, 0, Math.PI, 1, { ...o });
  } else if (kind === 'axe') {
    // blade buried, handle points down-right toward the viewer
    g.rotate(o.rot || 0.35);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, 70 * s, 14 * s, 0, 0, TAU); g.fill();
    g.scale(s * 1.35, s * 1.35); g.rotate(Math.PI / 2);
    g.translate(-100, 0);
    drawProjectile(g, 'axe', 0, 0, 0, 1, o);
  } else if (kind === 'knife') {
    g.rotate(o.rot ?? -0.5);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-14 * s, -3 * s, 28 * s, 6 * s);
    g.scale(s * 1.6, s * 1.6); g.rotate(Math.PI / 2 + 0.25); g.scale(0.62, 1);
    drawProjectile(g, 'knife', -90, 0, 0, 1, o);
  } else if (kind === 'ball') {
    drawProjectile(g, 'ball', 0, 0, 0, s * 2.2, o);
  }
  g.restore();
}

// ---- target faces --------------------------------------------------------------------
export function drawDartboard(g, cx, cy, R, o = {}) {
  const sisal = noiseTexture(256, 256, 41, 60);
  g.save(); g.translate(cx, cy);
  // cabinet / surround
  if (o.cabinet !== false) {
    const cw = R * 1.75;
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(-cw + 10, -cw + 16, cw * 2, cw * 2);
    g.drawImage(woodTexture('#5a3218', 256, 256, 3), -cw, -cw, cw * 2, cw * 2);
    const vg = g.createRadialGradient(0, 0, cw * 0.6, 0, 0, cw * 1.5); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = vg; g.fillRect(-cw, -cw, cw * 2, cw * 2);
    g.strokeStyle = '#2a170a'; g.lineWidth = R * 0.05; g.strokeRect(-cw, -cw, cw * 2, cw * 2);
    // doors open at sides with chalk scores
    for (const sx of [-1, 1]) {
      g.save(); g.translate(sx * cw, 0); g.transform(1, sx * 0.12, 0, 1, 0, 0);
      g.drawImage(woodTexture('#6a3a1c', 256, 256, 5), sx > 0 ? 0 : -cw * 0.9, -cw, cw * 0.9, cw * 2);
      g.fillStyle = '#1c2420'; g.fillRect(sx > 0 ? cw * 0.1 : -cw * 0.8, -cw * 0.85, cw * 0.7, cw * 1.7);
      g.strokeStyle = 'rgba(230,230,220,0.55)'; g.lineWidth = 3; g.font = `${R * 0.11}px "Comic Sans MS", cursive`; g.fillStyle = 'rgba(235,235,225,0.7)';
      const xx = sx > 0 ? cw * 0.45 : -cw * 0.45; g.textAlign = 'center';
      (o.chalk?.[sx > 0 ? 1 : 0] || []).slice(-9).forEach((tx, i) => g.fillText(tx, xx, -cw * 0.7 + i * R * 0.17));
      g.restore();
    }
  }
  // shadow + black number ring
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(R * 0.04, R * 0.06, R * 1.34, 0, TAU); g.fill();
  const rg = g.createRadialGradient(-R * 0.3, -R * 0.3, R * 0.2, 0, 0, R * 1.35); rg.addColorStop(0, '#2b2b2b'); rg.addColorStop(1, '#0b0b0b');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, R * 1.32, 0, TAU); g.fill();
  const seg = TAU / 20;
  const ring = (r0, r1, cA, cB) => {
    for (let i = 0; i < 20; i++) {
      const a0 = -Math.PI / 2 - seg / 2 + i * seg;
      g.beginPath(); g.arc(0, 0, r1 * R, a0, a0 + seg); g.arc(0, 0, r0 * R, a0 + seg, a0, true); g.closePath();
      g.fillStyle = i % 2 ? cB : cA; g.fill();
    }
  };
  ring(DART_R.obull, DART_R.tIn, '#141414', '#efe3c4');
  ring(DART_R.tIn, DART_R.tOut, '#c8202c', '#11804a');
  ring(DART_R.tOut, DART_R.dIn, '#141414', '#efe3c4');
  ring(DART_R.dIn, DART_R.dOut, '#c8202c', '#11804a');
  g.fillStyle = '#11804a'; g.beginPath(); g.arc(0, 0, DART_R.obull * R, 0, TAU); g.fill();
  g.fillStyle = '#c8202c'; g.beginPath(); g.arc(0, 0, DART_R.bull * R, 0, TAU); g.fill();
  // sisal fibre texture
  g.save(); g.globalAlpha = 0.35; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
  g.drawImage(sisal, -R, -R, R * 2, R * 2); g.restore();
  // wire spider
  g.strokeStyle = 'rgba(220,224,230,0.85)'; g.lineWidth = Math.max(1, R * 0.006);
  for (const r of [DART_R.obull, DART_R.tIn, DART_R.tOut, DART_R.dIn, DART_R.dOut]) { g.beginPath(); g.arc(0, 0, r * R, 0, TAU); g.stroke(); }
  g.beginPath(); g.arc(0, 0, DART_R.bull * R, 0, TAU); g.stroke();
  for (let i = 0; i < 20; i++) { const a = -Math.PI / 2 - seg / 2 + i * seg; g.beginPath(); g.moveTo(Math.cos(a) * DART_R.obull * R, Math.sin(a) * DART_R.obull * R); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); }
  // numbers
  g.fillStyle = '#f4f4f4'; g.font = `700 ${R * 0.13}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * seg;
    const hl = o.highlight && o.highlight.includes(DART_ORDER[i]);
    g.fillStyle = hl ? '#ffd34a' : '#f4f4f4';
    g.fillText(String(DART_ORDER[i]), Math.cos(a) * R * 1.16, Math.sin(a) * R * 1.16);
  }
  // highlight segments for rules (around the clock, shanghai, cricket)
  if (o.highlight) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const n of o.highlight) {
      if (n === 25) { g.fillStyle = 'rgba(255,220,80,0.25)'; g.beginPath(); g.arc(0, 0, DART_R.obull * R, 0, TAU); g.fill(); continue; }
      const i = DART_ORDER.indexOf(n); const a0 = -Math.PI / 2 - seg / 2 + i * seg;
      g.fillStyle = `rgba(255,220,80,${0.16 + 0.08 * Math.sin((o.t || 0) * 4)})`;
      g.beginPath(); g.arc(0, 0, R, a0, a0 + seg); g.arc(0, 0, DART_R.obull * R, a0 + seg, a0, true); g.closePath(); g.fill();
    }
    g.restore();
  }
  // specular sheen
  const sh = g.createLinearGradient(-R, -R, R, R); sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = sh; g.beginPath(); g.arc(0, 0, R * 1.32, 0, TAU); g.fill();
  g.restore();
}

export function drawAxeTarget(g, cx, cy, R, o = {}) {
  g.save(); g.translate(cx, cy);
  const W = R * 1.25, H = R * 1.45;
  // frame posts and shadow
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-W + 14, -H + 20, W * 2, H * 2);
  const planks = 6, pw = (W * 2) / planks;
  for (let i = 0; i < planks; i++) {
    const tex = woodTexture(['#b88a58', '#c49a68', '#ad7f4e'][i % 3], 128, 512, 11 + i, true);
    g.drawImage(tex, -W + i * pw, -H, pw + 1, H * 2);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-W + i * pw, -H, 3, H * 2);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(-W + i * pw + 3, -H, 3, H * 2);
  }
  // damage chips from previous throws
  const r = rng(o.seed || 7);
  g.fillStyle = 'rgba(60,35,15,0.45)';
  for (let i = 0; i < (o.wear ?? 40); i++) { const x = (r() * 2 - 1) * R * 0.9, y = (r() * 2 - 1) * R * 0.9; g.save(); g.translate(x, y); g.rotate(r() * 0.6 - 0.3); g.fillRect(-R * 0.05, -1.5, R * 0.1, 3); g.restore(); }
  // rings
  const rings = [[1.0, '#1a1a1a'], [0.8, '#1a1a1a'], [0.56, '#1a1a1a'], [0.33, '#1a1a1a']];
  g.lineWidth = R * 0.03;
  for (const [rr, c] of rings) { g.strokeStyle = rgba(c, 0.85); g.beginPath(); g.arc(0, 0, rr * R, 0, TAU); g.stroke(); }
  g.fillStyle = 'rgba(30,90,170,0.82)'; g.beginPath(); g.arc(0, 0, 0.33 * R, 0, TAU); g.fill();
  g.fillStyle = 'rgba(200,30,30,0.9)'; g.beginPath(); g.arc(0, 0, 0.12 * R, 0, TAU); g.fill();
  g.strokeStyle = '#1a1a1a'; g.lineWidth = R * 0.02; g.beginPath(); g.arc(0, 0, 0.12 * R, 0, TAU); g.stroke();
  // killshot dots
  for (const sx of [-1, 1]) {
    g.fillStyle = 'rgba(40,120,230,0.92)'; g.beginPath(); g.arc(sx * 0.82 * R, -0.95 * R, 0.085 * R, 0, TAU); g.fill();
    g.strokeStyle = o.killshot ? `rgba(255,240,120,${0.6 + 0.4 * Math.sin((o.t || 0) * 8)})` : '#111'; g.lineWidth = R * (o.killshot ? 0.025 : 0.012); g.stroke();
  }
  // painted numbers
  g.fillStyle = 'rgba(20,20,20,0.7)'; g.font = `700 ${R * 0.09}px Georgia`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [[0.9, '1'], [0.68, '2'], [0.45, '3'], [0.23, '4']].forEach(([d, t]) => g.fillText(t, 0, -d * R));
  g.fillStyle = '#fff'; g.fillText('6', 0, 0);
  // metal brackets
  g.fillStyle = '#4a4f55'; for (const sy of [-1, 1]) for (const sx of [-1, 1]) { g.fillRect(sx * W - (sx > 0 ? 16 : 0), sy * H * 0.85 - 8, 16, 16); }
  g.restore();
}

export function drawLogTarget(g, cx, cy, R, o = {}) {
  g.save(); g.translate(cx, cy);
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(R * 0.05, R * 0.08, R * 1.18, 0, TAU); g.fill();
  // bark
  const bg = g.createRadialGradient(0, 0, R, 0, 0, R * 1.18); bg.addColorStop(0, '#4a2f1a'); bg.addColorStop(1, '#2a1a0c');
  g.fillStyle = bg; g.beginPath(); g.arc(0, 0, R * 1.18, 0, TAU); g.fill();
  const r = rng(5); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3;
  for (let i = 0; i < 40; i++) { const a = r() * TAU; g.beginPath(); g.moveTo(Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02); g.lineTo(Math.cos(a + 0.03) * R * 1.17, Math.sin(a + 0.03) * R * 1.17); g.stroke(); }
  // end grain
  const eg = g.createRadialGradient(-R * 0.2, -R * 0.2, 0, 0, 0, R); eg.addColorStop(0, '#e7c695'); eg.addColorStop(1, '#b98a55');
  g.fillStyle = eg; g.beginPath(); g.arc(0, 0, R * 1.02, 0, TAU); g.fill();
  for (let i = 1; i < 26; i++) { g.strokeStyle = `rgba(110,70,30,${0.12 + (i % 3) * 0.06})`; g.lineWidth = 1 + (i % 4 === 0 ? 1.5 : 0); g.beginPath(); g.ellipse(Math.sin(i) * 2, Math.cos(i) * 2, R * i / 25.5, R * i / 25.2, 0, 0, TAU); g.stroke(); }
  g.strokeStyle = 'rgba(60,30,10,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(R * 0.1, R * 0.1); g.lineTo(R * 0.7, R * 0.5); g.stroke();
  if (o.rings !== false) {
    const rings = [[1.0, '#f2ede2'], [0.8, '#2a6ad2'], [0.58, '#f2ede2'], [0.35, '#d33'], [0.12, '#ffd23a']];
    for (const [rr, c] of rings) { g.fillStyle = rgba(c, 0.62); g.beginPath(); g.arc(0, 0, rr * R, 0, TAU); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.font = `700 ${R * 0.08}px Georgia`; g.textAlign = 'center'; g.textBaseline = 'middle';
    [[0.9, '2'], [0.69, '4'], [0.46, '6'], [0.23, '8']].forEach(([d, t]) => g.fillText(t, 0, -d * R));
  }
  g.restore();
}

export function drawArcheryTarget(g, cx, cy, R, o = {}) {
  g.save(); g.translate(cx, cy);
  // straw boss on a wooden stand
  const legs = '#6b4524';
  g.strokeStyle = legs; g.lineWidth = R * 0.09; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-R * 0.8, R * 2.0); g.lineTo(-R * 0.4, -R * 0.4); g.moveTo(R * 0.8, R * 2.0); g.lineTo(R * 0.4, -R * 0.4); g.moveTo(0, R * 1.2); g.lineTo(R * 0.15, R * 2.0); g.stroke();
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.arc(R * 0.06, R * 0.08, R * 1.32, 0, TAU); g.fill();
  const sg = g.createRadialGradient(-R * 0.3, -R * 0.3, R * 0.2, 0, 0, R * 1.32); sg.addColorStop(0, '#e6cf86'); sg.addColorStop(1, '#a88a3c');
  g.fillStyle = sg; g.beginPath(); g.arc(0, 0, R * 1.32, 0, TAU); g.fill();
  const r = rng(9); g.strokeStyle = 'rgba(120,90,30,0.55)'; g.lineWidth = 2;
  for (let i = 0; i < 160; i++) { const a = r() * TAU, d = R * (1.0 + r() * 0.3); g.beginPath(); g.moveTo(Math.cos(a) * d, Math.sin(a) * d); g.lineTo(Math.cos(a + 0.12) * d, Math.sin(a + 0.12) * d); g.stroke(); }
  g.strokeStyle = 'rgba(80,50,20,0.6)'; g.lineWidth = R * 0.025; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(0, 0, R * (1.06 + i * 0.05), 0, TAU); g.stroke(); }
  // FITA face: white, black, blue, red, gold
  const cols = ['#f7f7f2', '#f7f7f2', '#1b1b1b', '#1b1b1b', '#2f86d6', '#2f86d6', '#e0262d', '#e0262d', '#ffd51e', '#ffd51e'];
  for (let i = 0; i < 10; i++) {
    const rr = (10 - i) / 10;
    g.fillStyle = cols[i]; g.beginPath(); g.arc(0, 0, rr * R, 0, TAU); g.fill();
    g.strokeStyle = i === 2 || i === 3 ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.55)'; g.lineWidth = Math.max(1, R * 0.005); g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.arc(0, 0, 0.05 * R, 0, TAU); g.stroke();
  g.strokeStyle = '#111'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-4, 0); g.lineTo(4, 0); g.moveTo(0, -4); g.lineTo(0, 4); g.stroke();
  // paper texture & pins
  g.save(); g.globalAlpha = 0.18; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip(); g.drawImage(noiseTexture(128, 128, 77, 50), -R, -R, R * 2, R * 2); g.restore();
  g.fillStyle = '#ddd'; for (const [x, y] of [[-0.95, -0.3], [0.95, -0.3], [0, -0.98], [0, 0.98]]) { g.beginPath(); g.arc(x * R, y * R, R * 0.025, 0, TAU); g.fill(); }
  g.restore();
}

// Hole board for the ball games: holes = [{x,y,r,v}]
export function drawHoleBoard(g, cx, cy, R, holes, o = {}) {
  g.save(); g.translate(cx, cy);
  const W = R * 1.2, H = R * 1.35;
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-W + 16, -H + 22, W * 2, H * 2);
  const bg = g.createLinearGradient(0, -H, 0, H); bg.addColorStop(0, o.c1 || '#2e6fd8'); bg.addColorStop(1, o.c2 || '#173d82');
  g.fillStyle = bg; g.fillRect(-W, -H, W * 2, H * 2);
  // painted stars and stripes
  g.fillStyle = 'rgba(255,255,255,0.08)'; for (let i = -6; i < 6; i++) g.fillRect(i * R * 0.25, -H, R * 0.1, H * 2);
  g.strokeStyle = '#ffd23a'; g.lineWidth = R * 0.04; g.strokeRect(-W + R * 0.04, -H + R * 0.04, W * 2 - R * 0.08, H * 2 - R * 0.08);
  g.drawImage(woodTexture('#8a5a2a', 256, 64, 3), -W - R * 0.06, H - R * 0.02, W * 2 + R * 0.12, R * 0.14);
  for (const h of holes) {
    const x = h.x * R, y = h.y * R, rr = h.r * R;
    const rim = g.createRadialGradient(x, y, rr * 0.8, x, y, rr * 1.25); rim.addColorStop(0, '#fff2a8'); rim.addColorStop(1, '#b8861a');
    g.fillStyle = rim; g.beginPath(); g.arc(x, y, rr * 1.22, 0, TAU); g.fill();
    const hole = g.createRadialGradient(x, y - rr * 0.3, 0, x, y, rr); hole.addColorStop(0, '#000'); hole.addColorStop(1, '#2a1a10');
    g.fillStyle = hole; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.font = `800 ${R * 0.1}px "Arial Black", Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = '#7a2a10'; g.strokeText(String(h.v), x, y + rr * 1.22 + R * 0.08); g.fillText(String(h.v), x, y + rr * 1.22 + R * 0.08);
    if (h.flash) glow(g, x, y, rr * 3, '#ffe066', h.flash);
  }
  g.restore();
}

// Can pyramid: cans [{x,y,a,alive}] in target space, shelf at y=sy
export function drawCans(g, cx, cy, R, cans, o = {}) {
  g.save(); g.translate(cx, cy);
  // curtain backdrop
  const W = R * 1.5;
  for (let i = -8; i < 8; i++) {
    const gr = g.createLinearGradient(i * W / 8, 0, (i + 1) * W / 8, 0); gr.addColorStop(0, '#6a0f1a'); gr.addColorStop(0.5, '#b81f30'); gr.addColorStop(1, '#5a0c16');
    g.fillStyle = gr; g.fillRect(i * W / 8, -R * 1.4, W / 8 + 1, R * 2.1);
  }
  // shelf
  const sy = (o.shelf ?? 0.6) * R;
  g.drawImage(woodTexture('#7a4a22', 256, 64, 8), -R * 1.1, sy, R * 2.2, R * 0.12);
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-R * 1.1, sy + R * 0.12, R * 2.2, R * 0.05);
  g.fillStyle = '#3a2410'; g.fillRect(-R * 1.0, sy + R * 0.12, R * 0.06, R * 1.0); g.fillRect(R * 0.94, sy + R * 0.12, R * 0.06, R * 1.0);
  for (const c of cans) {
    g.save(); g.translate(c.x * R, c.y * R); g.rotate(c.a || 0);
    const w = c.w * R, h = c.h * R;
    const cg = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    const col = c.col || '#c22';
    cg.addColorStop(0, shade(col, -0.45)); cg.addColorStop(0.3, shade(col, 0.3)); cg.addColorStop(0.55, col); cg.addColorStop(1, shade(col, -0.5));
    g.fillStyle = cg; g.fillRect(-w / 2, -h / 2, w, h);
    const mg = g.createLinearGradient(-w / 2, 0, w / 2, 0); mg.addColorStop(0, '#666'); mg.addColorStop(0.35, '#eee'); mg.addColorStop(1, '#555');
    g.fillStyle = mg; g.fillRect(-w / 2, -h / 2, w, h * 0.08); g.fillRect(-w / 2, h / 2 - h * 0.08, w, h * 0.08);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(-w / 2, -h * 0.12, w, h * 0.2);
    g.fillStyle = col; g.font = `900 ${h * 0.13}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.label || 'POP', 0, -h * 0.02);
    if (c.dent) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(w * 0.1, h * 0.1, w * 0.2, h * 0.08, 0.5, 0, TAU); g.fill(); }
    g.restore();
  }
  g.restore();
}

export function drawBalloons(g, cx, cy, R, balloons, t) {
  for (const b of balloons) {
    if (b.popped) continue;
    const x = cx + b.x * R + Math.sin(t * 1.3 + b.ph) * R * 0.01, y = cy + b.y * R + Math.cos(t * 1.1 + b.ph) * R * 0.01, rr = b.r * R;
    g.strokeStyle = 'rgba(240,240,240,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y + rr * 1.15); g.quadraticCurveTo(x + rr * 0.3, y + rr * 1.6, x, y + rr * 2); g.stroke();
    const bg = g.createRadialGradient(x - rr * 0.35, y - rr * 0.4, rr * 0.05, x, y, rr * 1.15);
    bg.addColorStop(0, shade(b.col, 0.6)); bg.addColorStop(0.35, b.col); bg.addColorStop(1, shade(b.col, -0.45));
    g.fillStyle = bg; g.beginPath(); g.ellipse(x, y, rr * 0.88, rr, 0, 0, TAU); g.fill();
    g.fillStyle = shade(b.col, -0.3); g.beginPath(); g.moveTo(x - rr * 0.12, y + rr * 1.12); g.lineTo(x + rr * 0.12, y + rr * 1.12); g.lineTo(x, y + rr * 0.96); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(x - rr * 0.35, y - rr * 0.45, rr * 0.14, rr * 0.24, -0.5, 0, TAU); g.fill();
    if (b.gold) glow(g, x, y, rr * 2, '#ffe680', 0.35 + 0.15 * Math.sin(t * 5));
  }
}

// The rotating "wheel of fortune" knife target with a straw dummy.
export function drawWheel(g, cx, cy, R, ang, segs, t) {
  g.save(); g.translate(cx, cy);
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(R * 0.05, R * 0.08, R * 1.1, 0, TAU); g.fill();
  // stand
  g.fillStyle = '#5a3a1c'; g.fillRect(-R * 0.08, 0, R * 0.16, R * 1.8);
  g.rotate(ang);
  const n = segs.length, sa = TAU / n;
  for (let i = 0; i < n; i++) {
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, i * sa, (i + 1) * sa); g.closePath();
    g.fillStyle = segs[i].col; g.fill(); g.strokeStyle = '#f4e3b0'; g.lineWidth = R * 0.012; g.stroke();
    g.save(); g.rotate(i * sa + sa / 2); g.fillStyle = '#fff'; g.font = `800 ${R * 0.1}px Georgia`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.translate(R * 0.78, 0); g.rotate(Math.PI / 2); g.fillText(segs[i].label, 0, 0); g.restore();
  }
  g.strokeStyle = '#c9a55a'; g.lineWidth = R * 0.05; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; glow(g, Math.cos(a) * R, Math.sin(a) * R, R * 0.06, (i + Math.floor(t * 4)) % 2 ? '#ffe680' : '#ff8a3a', 0.8); }
  // dummy silhouette strapped on (straw)
  const dg = g.createLinearGradient(-R * 0.2, 0, R * 0.2, 0); dg.addColorStop(0, '#b08a3e'); dg.addColorStop(0.5, '#e3c26e'); dg.addColorStop(1, '#a07a30');
  g.fillStyle = dg;
  g.beginPath(); g.arc(0, -R * 0.42, R * 0.13, 0, TAU); g.fill();
  g.fillRect(-R * 0.14, -R * 0.3, R * 0.28, R * 0.42);
  g.save(); g.lineCap = 'round'; g.strokeStyle = dg; g.lineWidth = R * 0.09;
  g.beginPath(); g.moveTo(-R * 0.12, -R * 0.26); g.lineTo(-R * 0.42, -R * 0.5); g.moveTo(R * 0.12, -R * 0.26); g.lineTo(R * 0.42, -R * 0.5);
  g.moveTo(-R * 0.08, R * 0.1); g.lineTo(-R * 0.25, R * 0.55); g.moveTo(R * 0.08, R * 0.1); g.lineTo(R * 0.25, R * 0.55); g.stroke(); g.restore();
  g.strokeStyle = '#6a2a10'; g.lineWidth = R * 0.02; for (const y of [-R * 0.2, 0]) { g.beginPath(); g.moveTo(-R * 0.15, y); g.lineTo(R * 0.15, y); g.stroke(); }
  g.fillStyle = '#222'; g.beginPath(); g.arc(-R * 0.04, -R * 0.44, R * 0.015, 0, TAU); g.arc(R * 0.05, -R * 0.44, R * 0.015, 0, TAU); g.fill();
  g.strokeStyle = '#222'; g.lineWidth = R * 0.01; g.beginPath(); g.arc(0, -R * 0.4, R * 0.05, 0.3, Math.PI - 0.3); g.stroke();
  g.fillStyle = '#c9a55a'; g.beginPath(); g.arc(0, 0, R * 0.04, 0, TAU); g.fill();
  g.restore();
}

// Shooting gallery ducks: ducks [{x,y,dir,alive,v,fall}]
export function drawGallery(g, cx, cy, R, ducks, t) {
  g.save(); g.translate(cx, cy);
  const W = R * 1.6;
  // back wall
  const bg = g.createLinearGradient(0, -R, 0, R); bg.addColorStop(0, '#1d4a6a'); bg.addColorStop(1, '#0d2436');
  g.fillStyle = bg; g.fillRect(-W, -R * 1.05, W * 2, R * 2.1);
  for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.arc(-W + i * W / 4, -R * 0.85, R * 0.08, 0, TAU); g.fill(); }
  // rails and waves
  for (const ry of [-0.5, 0.05, 0.6]) {
    g.fillStyle = '#c9a55a'; g.fillRect(-W, ry * R + R * 0.14, W * 2, R * 0.03);
    g.fillStyle = '#2e7fb8';
    g.beginPath(); g.moveTo(-W, ry * R + R * 0.3);
    for (let x = -W; x <= W; x += R * 0.1) g.quadraticCurveTo(x + R * 0.05, ry * R + R * 0.13 + Math.sin(t * 3 + x) * 3, x + R * 0.1, ry * R + R * 0.2);
    g.lineTo(W, ry * R + R * 0.3); g.fill();
  }
  for (const d of ducks) {
    if (d.gone) continue;
    g.save(); g.translate(d.x * R, d.y * R);
    if (d.fall) { g.translate(0, R * 0.1); g.scale(1, Math.max(0.05, 1 - d.fall)); g.translate(0, -R * 0.1); }
    g.scale(d.dir, 1);
    const s = R * d.r;
    g.fillStyle = d.gold ? '#ffd23a' : '#f2c21a';
    g.beginPath(); g.ellipse(0, 0, s, s * 0.6, 0, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * 0.75, -s * 0.6, s * 0.42, 0, TAU); g.fill();
    g.fillStyle = '#f07a1a'; g.beginPath(); g.moveTo(s * 1.1, -s * 0.6); g.lineTo(s * 1.5, -s * 0.5); g.lineTo(s * 1.1, -s * 0.42); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(s * 0.85, -s * 0.7, s * 0.07, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(-s * 0.2, s * 0.1, s * 0.5, s * 0.25, 0.3, 0, TAU); g.fill();
    // bullseye on the duck
    g.fillStyle = '#d33'; g.beginPath(); g.arc(-s * 0.1, 0, s * 0.3, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(-s * 0.1, 0, s * 0.18, 0, TAU); g.fill(); g.fillStyle = '#d33'; g.beginPath(); g.arc(-s * 0.1, 0, s * 0.08, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.font = `800 ${s * 0.45}px Arial`; g.textAlign = 'center'; g.save(); g.scale(d.dir, 1); g.fillText(String(d.v), 0, s * 0.95); g.restore();
    g.restore();
  }
  g.strokeStyle = '#c9a55a'; g.lineWidth = R * 0.04; g.strokeRect(-W, -R * 1.05, W * 2, R * 2.1);
  g.restore();
}

// Edge-on target for the 2D side view: a board at x, centre y, half-height h.
export function drawTargetSide(g, kind, x, y, h) {
  g.save(); g.translate(x, y);
  if (kind === 'archery') {
    g.strokeStyle = '#6b4524'; g.lineWidth = h * 0.07; g.beginPath(); g.moveTo(h * 0.1, -h * 0.2); g.lineTo(h * 0.55, h * 2.4); g.moveTo(h * 0.1, -h * 0.2); g.lineTo(-h * 0.3, h * 2.4); g.stroke();
    const sg = g.createLinearGradient(-h * 0.25, 0, h * 0.25, 0); sg.addColorStop(0, '#f7f7f2'); sg.addColorStop(0.15, '#c9ab5a'); sg.addColorStop(1, '#8a6a2a');
    g.fillStyle = sg; g.beginPath(); g.ellipse(0, 0, h * 0.25, h * 1.3, 0, 0, TAU); g.fill();
  } else if (kind === 'log') {
    g.fillStyle = '#3a2410'; g.fillRect(-h * 0.1, -h * 1.15, h * 0.5, h * 2.3);
    g.fillStyle = '#d9b582'; g.fillRect(-h * 0.14, -h * 1.05, h * 0.08, h * 2.1);
    g.fillStyle = '#5a3a1c'; g.fillRect(0, h * 1.15, h * 0.2, h * 2);
  } else if (kind === 'cans' || kind === 'holes' || kind === 'gallery') {
    g.fillStyle = '#7a4a22'; g.fillRect(-h * 0.05, -h * 1.4, h * 0.14, h * 2.8);
    g.fillStyle = kind === 'cans' ? '#b81f30' : '#2e6fd8'; g.fillRect(-h * 0.1, -h * 1.35, h * 0.08, h * 2.7);
    g.fillStyle = '#5a3a1c'; g.fillRect(-h * 0.02, h * 1.4, h * 0.12, h * 1.6);
  } else {
    // dartboard on wall / axe planks
    g.fillStyle = kind === 'dartboard' ? '#2a2a2a' : '#b88a58'; g.fillRect(-h * 0.12, -h * 1.3, h * 0.12, h * 2.6);
    g.fillStyle = kind === 'dartboard' ? '#5a3218' : '#7a5530'; g.fillRect(0, -h * 1.8, h * 0.2, h * 3.6);
  }
  g.restore();
}

export const clamp01 = (v) => clamp(v, 0, 1);
