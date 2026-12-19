// Cutscenes: letterboxed film sequences with camera moves, walking actors,
// lighting effects, title cards and typewriter dialogue.
import { t } from '../core/i18n.js';
import { clamp, lerp, ease, TAU, R as RND } from '../core/util.js';
import { settings } from '../core/store.js';
import { pressed, pointer } from '../core/input.js';
import { sfx } from '../core/audio.js';
import { Actor, drawPortrait } from '../art/character.js';
import { venueStatic, venueAnimated } from '../art/venues.js';
import { outlinedText, rrect, glow } from '../art/paint.js';
import { drawDartboard, drawAxeTarget, drawArcheryTarget, drawWheel } from '../art/props.js';

export class Cutscene {
  // opts: { venue, title, subtitle, cast: [{spec, side:'l'|'r', enter:true, pose, item}], lines: [{who, text}], kind: 'boss'|'story'|'ending', onDone, auto }
  constructor(opts) {
    this.o = opts; this.t = 0; this.line = -1; this.chars = 0; this.lineT = 0; this.done = false;
    this.actors = opts.cast.map((c) => { const a = new Actor(c.spec); a.side = c.side; a.enter = c.enter; a.base0 = c.pose || 'idle'; a.setBase(a.base0); a.item = c.item || 'none'; a.speaker = c.speaker || c.spec.name.split(' ')[0].toUpperCase(); return a; });
    this.portraitCanvas = document.createElement('canvas'); this.portraitCanvas.width = 220; this.portraitCanvas.height = 220;
    this.flashT = 0; this.titleT = opts.title ? 0 : 99; this.confetti = [];
    this.wheel = 0;
    if (opts.kind === 'boss') setTimeout(() => sfx('sting'), 300);
  }
  skip() { this.finish(); }
  finish() { if (this.done) return; this.done = true; this.o.onDone?.(); }
  next() {
    this.line++; this.chars = 0; this.lineT = 0;
    if (this.line >= this.o.lines.length) { this.finish(); return; }
    const L = this.o.lines[this.line];
    for (const a of this.actors) { a.talk = 0; if (L.who && a.speaker.startsWith(L.who.split(' ')[0])) { a.talk = L.text.length / 40 + 0.3; a.setExpr(L.expr || (a.spec.boss ? 'smug' : 'happy'), L.text.length / 40 + 1); if (L.pose) a.play([[L.pose, 0.4], [L.pose, 1.2], [a.base0, 0.5]]); } }
    if (L.fx === 'flash') { this.flashT = 0.5; sfx('boom'); }
    if (L.fx === 'cheer') sfx('cheer', 1.2);
    if (L.fx === 'fanfare') sfx('fanfare');
  }
  update(dt) {
    this.t += dt; this.lineT += dt; this.wheel += dt * 0.6;
    for (const a of this.actors) a.update(dt);
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.o.kind === 'ending' && RND() < 0.5) this.confetti.push({ x: RND(), y: -0.05, vx: (RND() - 0.5) * 0.1, vy: 0.15 + RND() * 0.2, c: ['#ff4f7b', '#ffd23a', '#2ef2ff', '#7cf0a0'][Math.floor(RND() * 4)], r: RND() * TAU });
    for (const c of this.confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.r += dt * 6; }
    this.confetti = this.confetti.filter((c) => c.y < 1.1);
    const introDur = this.o.title ? 3.2 : 1.6;
    if (this.line < 0 && this.t > introDur) this.next();
    else if (this.line >= 0 && !this.done) {
      const L = this.o.lines[this.line];
      const prev = Math.floor(this.chars);
      this.chars = Math.min(L.text.length, this.chars + dt * 42);
      if (Math.floor(this.chars) !== prev && Math.floor(this.chars) % 2 === 0) sfx('type');
      const complete = this.chars >= L.text.length;
      const adv = pressed('throw') || (pointer.down && this.lineT > 0.35 && !this.ptrLatch);
      if (pointer.down) this.ptrLatch = true; else this.ptrLatch = false;
      if (adv) { if (!complete) this.chars = L.text.length; else this.next(); }
      else if (complete && (this.o.auto || settings.autoAdvance) && this.lineT > L.text.length / 42 + 1.6) this.next();
    }
    if (pressed('skip') || pressed('pause')) this.skip();
  }
  draw(g, cw, ch) {
    const unit = Math.min(cw, ch) / 1080;
    const portrait = ch > cw;
    const L = { view: '3d', tx: cw / 2, ty: ch * 0.37, R: Math.min(cw * 0.15, ch * 0.22), floorY: ch * 0.63, wind: 0.5 };
    // camera: slow push-in
    const z = 1 + ease.inOut(clamp(this.t / 12, 0, 1)) * 0.12;
    g.save();
    g.translate(cw / 2, ch * 0.55); g.scale(z, z); g.translate(-cw / 2, -ch * 0.55);
    g.drawImage(venueStatic(this.o.venue, cw, ch, L), 0, 0);
    venueAnimated(this.o.venue, g, cw, ch, this.t, L, settings.quality !== 'low');
    // hero prop in the background
    const prop = this.o.prop;
    if (prop === 'dartboard') drawDartboard(g, L.tx, L.ty, L.R * 0.8, {});
    else if (prop === 'axe') drawAxeTarget(g, L.tx, L.ty, L.R * 0.8, {});
    else if (prop === 'archery') drawArcheryTarget(g, L.tx, L.ty, L.R * 0.7, {});
    else if (prop === 'wheel') drawWheel(g, L.tx, L.ty, L.R * 0.9, this.wheel, [10, 25, 5, 50, 10, 25, 5, 15].map((v, i) => ({ v, label: String(v), col: ['#c0203a', '#1a3a8a', '#e8a020', '#0a6a3a'][i % 4] })), this.t);
    // spotlight on boss
    if (this.o.kind === 'boss' || this.o.kind === 'ending') {
      g.save(); g.globalCompositeOperation = 'lighter';
      const sx = this.actors.find((a) => a.side === 'r')?.x || cw * 0.66;
      const sg = g.createRadialGradient(sx, ch * 0.9, 10, sx, ch * 0.8, ch * 0.6); sg.addColorStop(0, 'rgba(255,240,200,0.25)'); sg.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = sg; g.beginPath(); g.moveTo(sx - 40 * unit, 0); g.lineTo(sx + 40 * unit, 0); g.lineTo(sx + ch * 0.4, ch); g.lineTo(sx - ch * 0.4, ch); g.fill();
      g.restore();
    }
    // actors
    const sc = (portrait ? cw * 0.7 : ch * 0.66) / 1000;
    for (const a of this.actors) {
      const tx = a.side === 'l' ? cw * (portrait ? 0.25 : 0.27) : cw * (portrait ? 0.74 : 0.68);
      if (a.enter) {
        const k = clamp((this.t - 0.4) / 2.2, 0, 1);
        a.walking = k > 0 && k < 1;
        a.x = lerp(a.side === 'l' ? -cw * 0.2 : cw * 1.2, tx, ease.outQuad(k));
        if (k >= 1 && !a.arrived) { a.arrived = true; if (a.spec.boss) { a.play([['stomp', 0.3], ['hips', 0.4]]); setTimeout(() => sfx('boom'), 300); } }
        else if (a.walking && Math.floor(this.t * 3.5) !== a.lastStep) { a.lastStep = Math.floor(this.t * 3.5); sfx('step'); }
      } else a.x = tx;
      a.y = ch * 0.99; a.scale = sc * (a.spec.build?.height > 1.1 ? 1 : 1); a.facing = a.side === 'l' ? 1 : -1;
      a.draw(g);
    }
    for (const c of this.confetti) { g.save(); g.translate(c.x * cw, c.y * ch); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-6 * unit, -3 * unit, 12 * unit, 6 * unit); g.restore(); }
    g.restore();
    if (this.o.kind === 'boss') { g.fillStyle = 'rgba(80,0,0,0.12)'; g.fillRect(0, 0, cw, ch); }
    if (this.flashT > 0) { g.fillStyle = `rgba(255,255,255,${this.flashT * 1.6})`; g.fillRect(0, 0, cw, ch); }
    // letterbox bars
    const bar = ch * 0.1 * ease.outCubic(clamp(this.t / 0.8, 0, 1));
    g.fillStyle = '#000'; g.fillRect(0, 0, cw, bar); g.fillRect(0, ch - bar, cw, bar);
    // title card
    if (this.o.title && this.t < 3.6) {
      const k = this.t;
      const a = clamp(Math.min((k - 0.3) * 2, (3.6 - k) * 2), 0, 1);
      g.save(); g.globalAlpha = a;
      const sl = (1 - ease.outCubic(clamp((k - 0.3) / 0.6, 0, 1))) * cw * 0.4;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.save(); g.translate(cw / 2, ch * 0.42); g.rotate(-0.04); g.fillRect(-cw, -70 * unit, cw * 2, 140 * unit); g.restore();
      outlinedText(g, this.o.kicker || t('BOSS FIGHT'), cw / 2 - sl, ch * 0.42 - 44 * unit, { size: 30 * unit, fill: '#ff5a4a', lw: 6 * unit, font: 'system-ui', weight: '800' });
      outlinedText(g, this.o.title, cw / 2 + sl, ch * 0.42 + 14 * unit, { size: Math.min(96 * unit, cw / (this.o.title.length * 0.62)), fill: '#ffd23a', stroke: '#2a0a00', lw: 10 * unit, font: '"Arial Black", Impact, system-ui' });
      if (this.o.subtitle) outlinedText(g, this.o.subtitle, cw / 2, ch * 0.42 + 70 * unit, { size: 26 * unit, fill: '#fff', lw: 5 * unit, font: 'system-ui', weight: '600' });
      g.restore();
    }
    // dialogue box
    if (this.line >= 0 && this.line < this.o.lines.length) {
      const L2 = this.o.lines[this.line];
      const bw = Math.min(cw * 0.92, 1500 * unit), bh = 170 * unit, bx = (cw - bw) / 2, by = ch - bar - bh - 18 * unit;
      g.save();
      g.fillStyle = 'rgba(12,8,6,0.88)'; rrect(g, bx, by, bw, bh, 18 * unit); g.fill();
      g.strokeStyle = 'rgba(230,180,90,0.85)'; g.lineWidth = 3 * unit; g.stroke();
      let tx = bx + 28 * unit;
      const sp = L2.who && this.actors.find((a) => a.speaker.startsWith(L2.who.split(' ')[0]));
      if (sp) {
        const pc = this.portraitCanvas, pg = pc.getContext('2d'); pg.clearRect(0, 0, 220, 220);
        drawPortrait(pg, sp, 0, 0, 220, 220, sp.spec.boss ? ['#5a1010', '#1a0505'] : ['#1a3a5a', '#0a1a2a']);
        const ps = bh - 30 * unit;
        g.drawImage(pc, bx + 15 * unit, by + 15 * unit, ps, ps);
        g.strokeStyle = '#e6b45a'; g.strokeRect(bx + 15 * unit, by + 15 * unit, ps, ps);
        tx = bx + ps + 40 * unit;
        outlinedText(g, sp.spec.name, tx, by + 34 * unit, { size: 26 * unit, fill: sp.spec.boss ? '#ff7a5a' : '#ffd23a', lw: 4 * unit, align: 'left', font: 'Georgia, serif' });
      }
      const italic = !L2.who;
      g.fillStyle = italic ? '#e8d8b8' : '#ffffff';
      g.font = `${italic ? 'italic ' : ''}500 ${28 * unit}px Georgia, serif`; g.textAlign = 'left'; g.textBaseline = 'top';
      wrap(g, L2.text.slice(0, Math.floor(this.chars)), tx, by + (sp ? 58 : 34) * unit, bx + bw - tx - 30 * unit, 36 * unit);
      if (this.chars >= L2.text.length && Math.sin(this.t * 6) > 0) { g.fillStyle = '#ffd23a'; g.beginPath(); g.moveTo(bx + bw - 40 * unit, by + bh - 34 * unit); g.lineTo(bx + bw - 24 * unit, by + bh - 34 * unit); g.lineTo(bx + bw - 32 * unit, by + bh - 22 * unit); g.fill(); }
      g.restore();
    }
    g.save(); g.font = `600 ${16 * unit}px system-ui`; g.fillStyle = 'rgba(255,255,255,0.6)'; g.textAlign = 'right';
    g.fillText(t('Space / tap: next  ·  Esc / Tab: skip'), cw - 20 * unit, ch - 14 * unit); g.restore();
    void glow;
  }
}
function wrap(g, text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; } else line = t; }
  g.fillText(line, x, y);
}
