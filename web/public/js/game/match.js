// A match: two throwers, a rule, three camera views (3D, FPV, 2D),
// aiming with sway, a power meter, projectile flight, scoring and effects.
import { t } from '../core/i18n.js';
import { TAU, clamp, lerp, R as RND, noise1, ease, rgba, shade } from '../core/util.js';
import { settings, diffById } from '../core/store.js';
import { held, pressed, released, pointer, pad } from '../core/input.js';
import { sfx, vibrate } from '../core/audio.js';
import { Actor, drawPortrait } from '../art/character.js';
import { CAST, playerSpec } from '../art/cast.js';
import { VENUES, venueStatic, venueAnimated } from '../art/venues.js';
import { drawProjectile, drawStuck, drawDartboard, drawAxeTarget, drawLogTarget, drawArcheryTarget, drawHoleBoard, drawCans, drawBalloons, drawWheel, drawGallery, drawTargetSide } from '../art/props.js';
import { woodTexture, glow, outlinedText, rrect, noiseTexture } from '../art/paint.js';
import { makeRule } from './rules.js';
import { DISCIPLINES } from './levels.js';

const VIEWS = ['3d', 'fpv', '2d'];
const FLIGHT = { dart: 0.34, knife: 0.42, axe: 0.6, arrow: 0.3, ball: 0.62 };
const SPINS = { knife: 1.5, axe: 1, dart: 0, arrow: 0, ball: 0 };

export class Match {
  constructor(opts) {
    this.opts = opts;
    this.level = opts.level;
    this.diff = diffById(opts.difficulty || settings.difficulty);
    this.demo = !!opts.demo;
    this.t = 0;
    this.rule = makeRule(this.level, this);
    const oppSpec = CAST[this.level.opp] || CAST.tom;
    this.players = [
      new Actor(opts.playerSpec || playerSpec(settings.look, settings.playerName || t('You'))),
      new Actor(oppSpec),
    ];
    this.names = [settings.playerName || t('You'), oppSpec.name];
    if (this.demo) this.names[0] = opts.playerSpec?.name || t('Demo player');
    this.stats = opts.stats || { stamina: 10, strength: 10 };
    this.oppSkill = clamp(this.level.skill / Math.pow(this.diff.ai, 0.6), 0.05, 0.98);
    this.view = settings.view || '3d';
    this.side = 0; this.state = 'intro'; this.stateT = 0;
    this.reticle = { x: 0, y: 0 }; this.aiAim = null;
    this.charge = 0; this.charging = false; this.chargeT = 0;
    this.fatigue = 0; this.swayMul = 1;
    this.nx = noise1(11); this.ny = noise1(23);
    this.proj = null; this.parts = []; this.popups = []; this.shake = 0;
    this.touchThrow = false;
    this.bossOpp = !!oppSpec.boss; this.special = oppSpec.special;
    this.log = [];
    this.flash = 0; this.banner = { text: t('{a}  vs  {b}', { a: this.names[0], b: this.names[1] }), sub: `${t(this.level.modeName)} · ${t(VENUES[this.level.venue].name)}`, t: 2.4 };
    this.onEnd = opts.onEnd || (() => {});
    this.onHud = opts.onHud || (() => {});
    this.portraits = [makePortraitCanvas(), makePortraitCanvas()];
    this.renderPortraits();
    this.setupActors();
  }
  get disc() { return DISCIPLINES[this.level.discipline] || DISCIPLINES.darts; }
  itemFor() { return this.rule.item; }
  renderPortraits() {
    this.players.forEach((a, i) => { const c = this.portraits[i], g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); drawPortrait(g, a, 0, 0, c.width, c.height, i ? ['#3a1a1a', '#1a0a0a'] : ['#1a2a3a', '#0a121a']); });
  }
  setupActors() {
    for (const a of this.players) { a.setBase('idle'); a.item = 'none'; a.itemB = 'none'; }
  }
  sfx(n, ...a) { sfx(n, ...a); }
  flightTime() { const k = this.rule.item === 'bow' ? 'arrow' : this.rule.item; return FLIGHT[k] + (k === 'arrow' ? (this.rule.dist || 18) * 0.004 : 0); }

  // ---------------------------------------------------------------- boss specials
  bossBoost(kind, side) {
    if (!this.bossOpp || side !== 0) return 1;
    const sp = this.special;
    if (sp === kind || (sp === 'all' && RND() < 0.45)) {
      if (kind === 'spin') { this.say(1, 'Faster, my wheel!'); return 1.7; }
      if (kind === 'gust') { this.say(1, 'Wind, hear me!'); sfx('wind'); return 2.4; }
    }
    return 1;
  }
  say(side, text) { const a = this.players[side]; text = t(text); a.say(text, 2.2); this.speech = { side, text, t: 2.6 }; }

  // ---------------------------------------------------------------- flow
  setState(s) { this.state = s; this.stateT = 0; }
  isHuman(side) { return side === 0 && !this.demo; }
  startTurn() {
    const r = this.rule;
    r.startVisit(this.side);
    this.swayMul = 1;
    const a = this.players[this.side], o = this.players[1 - this.side];
    o.setBase(o === this.players[1] && this.bossOpp ? 'hips' : 'idle'); o.item = 'none'; o.itemB = 'none'; o.drawOverride = null;
    this.prepThrower();
    // Bjørn's stomp
    if (this.bossOpp && this.side === 0 && (this.special === 'stomp' || (this.special === 'all' && RND() < 0.3)) && RND() < 0.55) {
      o.play([['stomp', 0.35], [{ ...o.pose, hipF: 0.1, crouch: 0.3 }, 0.12, ease.inQuad, () => { this.shake = 0.6; sfx('boom'); vibrate(120); this.swayMul = 2.2; this.popupScreen(t('THE BARN SHAKES! (more sway)'), 'bad'); }], ['hips', 0.4]]);
      this.say(1, 'BJØRN STOMPS!');
    }
    if (this.isHuman(this.side) && this.level.n === 1 && r.visits[0] === 0 && !this.demo) this.hint = t('Aim with mouse / arrows / stick · hold to charge · release in the green zone');
    this.reticle = { x: 0, y: this.isHuman(this.side) ? 0.25 : 0 };
    this.aiAim = null; this.charge = 0; this.charging = false;
    this.setState('aim');
    this.pushHud();
  }
  prepThrower() {
    const a = this.players[this.side], item = this.rule.item;
    const k = item === 'bow' ? 'bow' : item;
    a.setBase(`${k}_aim`);
    if (item === 'bow') { a.drawOverride = 0; a.itemB = 'bow'; a.item = 'bow'; a.held = { arrow: true, color: this.side ? '#2a6ad8' : '#d8263a' }; }
    else { a.item = item; a.itemB = 'none'; a.held = { color: this.side ? '#2a6ad8' : '#d8263a' }; }
  }
  zone() {
    const strength = this.demo && this.side === 0 ? 50 : this.stats.strength;
    const w = 0.2 * this.diff.zone * (0.85 + Math.min(100, strength) / 100 * 0.6);
    return { c: 0.7, w: this.side === 1 ? 0.2 : w };
  }
  swayAmp() {
    const st = this.demo ? 50 : this.stats.stamina;
    const base = 0.085 * this.diff.sway * (1.3 - Math.min(100, st) / 100 * 0.95);
    let a = base * (1 + this.fatigue) * this.swayMul;
    if (this.rule.item === 'bow' && this.charge >= 1) a *= 1 + Math.max(0, this.chargeT - 1.2) * (0.7 - Math.min(100, st) / 200);
    if (held('fine')) a *= 0.85;
    return a;
  }
  sway() { const a = this.swayAmp(), t = this.t; return { x: this.nx(t * 0.9) * a + this.nx(t * 2.7 + 40) * a * 0.3, y: this.ny(t * 0.8) * a + this.ny(t * 2.3 + 20) * a * 0.3 }; }

  update(dt) {
    this.t += dt; this.stateT += dt;
    if (pressed('view')) this.cycleView();
    for (const a of this.players) a.update(dt);
    this.rule.update(dt);
    this.shake = Math.max(0, this.shake - dt * 1.5);
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }
    if (this.speech) { this.speech.t -= dt; if (this.speech.t <= 0) this.speech = null; }
    this.updateParts(dt);
    switch (this.state) {
      case 'intro':
        if (this.stateT > (this.demo ? 1.2 : 2.0) || (this.stateT > 0.4 && (pressed('throw') || pointer.down && this.stateT > 0.8))) { this.side = 0; this.startTurn(); }
        break;
      case 'aim': this.isHuman(this.side) ? this.humanAim(dt) : this.aiTurn(dt); break;
      case 'flight': this.updateFlight(dt); break;
      case 'result':
        if (this.stateT > this.waitT && this.rule.settled()) this.afterResult();
        break;
      case 'end':
        if (this.stateT > 3.2) { this.setState('done'); this.onEnd(this.result()); }
        break;
      default: break;
    }
  }
  cycleView() { this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]; settings.view = this.view; this.popupScreen(`${t('View')}: ${t(({ '3d': '3D perspective', fpv: 'First person', '2d': '2D side view' })[this.view])}`, 'ok'); }

  humanAim(dt) {
    const L = this.L; if (!L) return;
    const sens = settings.aimSensitivity || 1;
    const sp = (held('fine') ? 0.3 : 1.0) * sens;
    let vx = 0, vy = 0;
    if (held('left')) vx -= 1; if (held('right')) vx += 1; if (held('up')) vy -= 1; if (held('down')) vy += 1;
    if (pad.connected) { if (Math.abs(pad.axes[0]) > 0.15) vx += pad.axes[0]; if (Math.abs(pad.axes[1]) > 0.15) vy += pad.axes[1]; }
    this.reticle.x += vx * sp * dt * 1.1; this.reticle.y += vy * sp * dt * 1.1;
    if (pointer.type === 'mouse' && pointer.moved && pointer.inside) {
      const p = this.screenToTarget(pointer.x * this.dpr, pointer.y * this.dpr);
      this.reticle.x = p.x; this.reticle.y = p.y;
    } else if (pointer.type !== 'mouse' && pointer.down && !this.touchThrow) {
      this.reticle.x += pointer.dx * this.dpr / L.FR * 0.9 * sens; this.reticle.y += pointer.dy * this.dpr / L.FR * 0.9 * sens;
    }
    this.reticle.x = clamp(this.reticle.x, -1.7, 1.7); this.reticle.y = clamp(this.reticle.y, -1.6, 1.6);
    if (pressed('special') && this.rule.canSpecial?.()) { const on = this.rule.toggleSpecial(); this.popupScreen(on ? t('KILLSHOT CALLED!') : t('Killshot cancelled'), on ? 'great' : 'ok'); sfx('click'); this.pushHud(); }
    const wantCharge = held('throw') || (pointer.down && pointer.type === 'mouse' && this.stateT > 0.25) || this.touchThrow;
    if (wantCharge && !this.charging && this.stateT > 0.2) { this.charging = true; this.chargeT = 0; this.hint = null; if (this.rule.item === 'bow') sfx('creak'); }
    if (this.charging) {
      this.chargeT += dt;
      if (this.rule.item === 'bow') this.charge = Math.min(1, this.chargeT / 0.85);
      else { const ph = (this.chargeT / 0.95) % 2; this.charge = ph < 1 ? ph : 2 - ph; }
      this.windPose(this.charge);
      if (!wantCharge || released('throw')) this.release(this.charge);
    }
  }
  windPose(c) {
    const a = this.players[this.side], k = this.rule.item;
    if (k === 'bow') { a.setBase('bow_aim'); a.drawOverride = c; return; }
    a.setBase(c > 0.05 ? `${k}_wind` : `${k}_aim`);
  }
  aiTurn(dt) {
    if (!this.aiAim) {
      const skill = this.side === 1 ? this.oppSkill : 0.75;
      const aim = this.rule.aiAim(this.side, skill);
      const ai = this.side === 1 ? this.diff.ai : 0.6;
      const sigma = (0.03 + (1 - skill) * 0.2) * ai * (this.bossOpp && this.side === 1 ? 0.8 : 1);
      this.aiAim = { x: aim.x + RND.gauss() * sigma, y: aim.y + RND.gauss() * sigma, sigma, skill, think: 0.7 + RND() * 0.6 };
    }
    const k = Math.min(1, this.stateT / this.aiAim.think);
    this.reticle.x = lerp(this.reticle.x, this.aiAim.x, k * 0.12); this.reticle.y = lerp(this.reticle.y, this.aiAim.y, k * 0.12);
    if (this.stateT > this.aiAim.think) {
      if (!this.charging) { this.charging = true; this.chargeT = 0; }
      this.chargeT += dt;
      const z = this.zone();
      const want = clamp(z.c + RND.gauss() * (1 - this.aiAim.skill) * 0.08 * (this.side ? this.diff.ai : 0.6), 0.05, 1);
      if (this.rule.item === 'bow') { this.charge = Math.min(1, this.chargeT / 0.85); this.windPose(this.charge); if (this.chargeT > 1.1) this.release(clamp(0.94 + RND.gauss() * (1 - this.aiAim.skill) * 0.08, 0.6, 1), true); }
      else { this.charge = Math.min(want, this.chargeT / 0.95); this.windPose(this.charge); if (this.charge >= want) this.release(want, true); }
    }
  }
  release(p, ai = false) {
    this.charging = false; this.touchThrow = false;
    const item = this.rule.item, z = this.zone();
    const sw = ai ? { x: 0, y: 0 } : this.sway();
    let x = (ai ? this.aiAim.x : this.reticle.x) + sw.x, y = (ai ? this.aiAim.y : this.reticle.y) + sw.y;
    if (item === 'bow') y += (1 - p) * 0.9;
    else y += (z.c - p) * 1.1;
    const ft = this.flightTime();
    if (this.rule.wind) x += this.rule.wind * (item === 'bow' ? 0.16 * (1 + (this.rule.dist || 18) / 50) : 0.05);
    const scatter = 0.012 * (ai ? 1 : this.diff.sway);
    x += RND.gauss() * scatter; y += RND.gauss() * scatter;
    const spinOk = !this.rule.spin || Math.abs(p - z.c) <= z.w / 2;
    this.pending = { x, y, p, spinOk, over: p > z.c, force: p };
    this.fatigue += 0.03 * (1 - Math.min(100, this.stats.stamina) / 140);
    // animation
    const a = this.players[this.side], k = item === 'bow' ? 'bow' : item;
    const spawn = () => this.spawnProjectile(ft);
    this.setState('throwing');
    if (item === 'bow') { a.drawOverride = null; a.pose.draw = 0; sfx('twang'); spawn(); a.held = { ...a.held, arrow: false }; a.play([['bow_release', 0.12], ['bow_aim', 0.4]]); }
    else {
      a.play([[`${k}_wind`, ai ? 0.25 : 0.06], [`${k}_release`, 0.09, ease.inQuad, spawn], [`${k}_follow`, 0.28], [`${k}_aim`, 0.3]]);
    }
  }
  handPos(side) {
    const a = this.players[side], sk = a.lastSk;
    if (!sk) return [a.x, a.y - 500 * a.scale];
    const h = this.rule.item === 'bow' ? (sk.grip || sk.HB) : sk.HF;
    return [a.x + h[0] * a.scale * a.facing, a.y + h[1] * a.scale];
  }
  spawnProjectile(ft) {
    const kind = this.rule.item === 'bow' ? 'arrow' : this.rule.item;
    const a = this.players[this.side];
    if (kind !== 'arrow') a.item = 'none';
    sfx(kind === 'arrow' ? 'whoosh' : kind === 'axe' || kind === 'knife' ? 'spin' : 'whoosh', kind === 'dart' ? 1.6 : 1);
    this.proj = { kind, t: 0, ft, side: this.side, from: null, color: this.side ? '#2a6ad8' : '#d8263a' };
    this.setState('flight');
  }
  updateFlight(dt) {
    const p = this.proj; if (!p) return;
    p.t += dt;
    if (p.t >= p.ft) {
      const h = this.pending;
      const res = this.rule.hit({ x: h.x, y: h.y, spinOk: h.spinOk, over: h.over, force: h.force }, this.side) || { pts: 0, label: '' };
      this.lastRes = res;
      this.impact(h, res);
      this.proj = res.bounce ? { ...p, bounce: true, bt: 0, hx: h.x, hy: h.y } : null;
      this.waitT = res.wait ?? (res.bounce ? 0.9 : 0.75);
      this.setState('result');
    }
  }
  impact(h, res) {
    const kind = this.rule.item === 'bow' ? 'arrow' : this.rule.item;
    if (res.sfx) sfx(res.sfx);
    if (res.bounce) sfx(kind === 'ball' ? 'bounce' : 'clang');
    else if (!res.hole && !res.pending) {
      if (kind === 'dart') sfx('dartHit'); else if (kind === 'axe') { sfx('woodThunk', 1.3); this.shake = Math.max(this.shake, 0.25); vibrate(40); } else if (kind === 'ball') sfx('thud'); else sfx('woodThunk', 1);
    }
    if (!res.bounce && kind !== 'ball' && res.pts !== undefined) this.burst(h.x, h.y, '#c89a5a', kind === 'axe' ? 18 : 8, true);
    const cls = res.great ? 'great' : res.bad ? 'bad' : 'ok';
    if (res.great) { sfx('bull'); sfx('cheer', 0.6); this.flash = 0.25; this.players[this.side].setExpr('happy', 1.5); }
    else if (res.bad) { this.players[this.side].setExpr(this.side ? 'angry' : 'sad', 1.2); if (!res.sfx && !res.bounce) sfx('miss'); }
    else if (res.pts > 0) sfx('score');
    if (res.label) this.popupText(res.label, h.x, h.y, cls, this.side);
    this.pushHud();
  }
  afterResult() {
    const r = this.rule;
    this.proj = null;
    r.afterThrow();
    if (r.over || r.visitOver()) {
      r.finishVisit(this.side);
      if (r.over) return this.finish();
      this.side = 1 - this.side;
      // opponent reacts
      this.startTurn();
    } else {
      this.prepThrower(); this.aiAim = null; this.charge = 0;
      if (this.isHuman(this.side)) this.reticle = { ...this.reticle };
      this.setState('aim');
    }
    this.pushHud();
  }
  onSubChange() { this.burst(0, 0, '#ffd23a', 40); this.banner = { text: this.rule.sub.name, sub: t('Next event of the Pentathlon'), t: 2 }; sfx('fanfare'); }
  finish() {
    const w = this.rule.win;
    this.winner = w;
    const [a, b] = this.players;
    for (const x of this.players) { x.item = 'none'; x.itemB = 'none'; x.drawOverride = null; }
    if (w === 0) { a.setBase('cheer'); a.setExpr('cheer', 9); b.setBase('sad'); b.setExpr('sad', 9); sfx('fanfare'); sfx('cheer', 1.4); this.confetti(); }
    else if (w === 1) { b.setBase('cheer'); b.setExpr('cheer', 9); a.setBase('sad'); a.setExpr('sad', 9); sfx('defeat'); sfx('groan'); }
    else { a.setBase('shrug'); b.setBase('shrug'); sfx('miss'); }
    this.banner = { text: w === 0 ? t('{name} WINS!', { name: this.names[0] }) : w === 1 ? t('{name} WINS', { name: this.names[1] }) : t('A DRAW!'), sub: `${this.rule.hudScore(0)}  —  ${this.rule.hudScore(1)}${this.rule.endNote ? ' · ' + this.rule.endNote : ''}`, t: 3.2, big: true };
    this.setState('end');
    this.pushHud();
  }
  result() { return { win: this.winner === 0, draw: this.winner === -1, perf: [this.rule.perf(0), this.rule.perf(1)], score: [this.rule.hudScore(0), this.rule.hudScore(1)] }; }
  pushHud() {
    const r = this.rule;
    this.onHud({
      names: this.names, scores: [r.hudScore(0), r.hudScore(1)], side: this.side, status: r.status(), mode: r.name,
      level: this.level, portraits: this.portraits, wind: r.wind, special: r.canSpecial?.() ? (r.called ? 'on' : 'off') : null, view: this.view,
      human: this.isHuman(this.side) && this.state === 'aim', demo: this.demo,
    });
  }

  // ---------------------------------------------------------------- effects
  burst(x, y, col, n, chips = false) {
    for (let i = 0; i < n; i++) {
      const a = RND() * TAU, s = 0.3 + RND() * 1.2;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.6, life: 0.6 + RND() * 0.6, t: 0, col, size: chips ? 0.012 + RND() * 0.015 : 0.015 + RND() * 0.02, chip: chips, rot: RND() * TAU, space: 'target' });
    }
  }
  confetti() {
    for (let i = 0; i < 160; i++) this.parts.push({ x: RND(), y: -RND() * 0.3, vx: (RND() - 0.5) * 0.3, vy: 0.2 + RND() * 0.4, life: 3 + RND() * 2, t: 0, col: ['#ff4f7b', '#ffd23a', '#2ef2ff', '#7cf0a0', '#ffffff'][i % 5], size: 0.006 + RND() * 0.006, rot: RND() * TAU, space: 'screen', conf: true });
  }
  updateParts(dt) {
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.conf ? 0.05 : 3.2) * dt; p.rot += dt * 8; }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < 1.6);
    this.flash = Math.max(0, this.flash - dt);
  }
  popupText(text, x, y, cls, side) { this.popups.push({ text, x, y, cls, t: 0, side, space: 'target' }); }
  popupScreen(text, cls) { this.popups.push({ text, x: 0.5, y: 0.2, cls, t: 0, space: 'screen' }); }

  // ---------------------------------------------------------------- layout
  layout(vw, vh) {
    const portrait = vh > vw * 1.05, v = this.view;
    const L = { view: v, vw, vh, portrait, wind: this.rule.wind };
    if (v === '2d') {
      L.floorY = vh * 0.66; L.ground = vh * (portrait ? 0.86 : 0.92);
      L.bx = vw * (portrait ? 0.9 : 0.88); L.by = vh * (portrait ? 0.62 : 0.5); L.bh = vh * (portrait ? 0.1 : 0.17);
      L.tx = L.bx; L.ty = L.by; L.R = L.bh * 0.7;
      L.FR = Math.min(vw, vh) * (portrait ? 0.25 : 0.18); L.fx = vw * 0.5; L.fy = portrait ? vh * 0.4 : vh * 0.36;
      const sc = (portrait ? vw * 0.85 : vh * 0.52) / 1000;
      L.actors = [{ x: vw * (portrait ? 0.2 : 0.18), y: L.ground, s: sc, f: 1 }, { x: vw * (portrait ? 0.07 : 0.06), y: L.ground - 6, s: sc * 0.92, f: 1 }];
    } else {
      const fpv = v === 'fpv';
      L.tx = vw / 2;
      if (portrait) { L.ty = vh * (fpv ? 0.47 : 0.43); L.R = Math.min(vw * (fpv ? 0.4 : 0.32), vh * 0.17); }
      else { L.ty = vh * (fpv ? 0.5 : 0.43); L.R = Math.min(vw * (fpv ? 0.27 : 0.17), vh * (fpv ? 0.34 : 0.23)); }
      if (this.rule.targetKind === 'archery') { const dk = { 18: 1, 30: 0.86, 50: 0.72, 70: 0.6 }[this.rule.dist || 18] || 1; L.R *= dk * (fpv ? 1 : 1.05); }
      if (this.rule.targetKind === 'gallery' || this.rule.targetKind === 'cans') L.R *= 0.92;
      L.floorY = fpv ? vh * 0.78 : vh * (portrait ? 0.66 : 0.63);
      L.fx = L.tx; L.fy = L.ty; L.FR = L.R;
      const sc = (portrait ? vw * 0.62 : vh * 0.6) / 1000;
      L.actors = fpv
        ? [{ x: -9999, y: vh, s: sc, f: 1, hidden: true }, { x: vw * (portrait ? 0.86 : 0.9), y: vh * 0.98, s: sc * 0.8, f: -1 }]
        : [{ x: vw * (portrait ? 0.2 : 0.16), y: vh * 0.98, s: sc, f: 1 }, { x: vw * (portrait ? 0.82 : 0.86), y: vh * 0.98, s: sc * 0.92, f: -1 }];
    }
    return L;
  }
  screenToTarget(sx, sy) { const L = this.L; return { x: (sx - L.fx) / L.FR, y: (sy - L.fy) / L.FR }; }
  t2s(x, y) { const L = this.L; return [L.fx + x * L.FR, L.fy + y * L.FR]; }

  // ---------------------------------------------------------------- draw
  draw(g, cw, ch, dpr) {
    this.dpr = dpr;
    const unit = Math.min(cw, ch) / 1080; // pixels per logical unit
    const vw = cw / unit, vh = ch / unit;
    const L = this.layout(cw, ch);
    this.L = L;
    const q = settings.quality !== 'low';
    g.save();
    if (this.shake > 0 && !settings.reducedMotion) g.translate((RND() - 0.5) * this.shake * 30 * unit, (RND() - 0.5) * this.shake * 30 * unit);
    // venue
    g.drawImage(venueStatic(this.level.venue, cw, ch, L), 0, 0);
    venueAnimated(this.level.venue, g, cw, ch, this.t, L, q);
    // place actors
    L.actors.forEach((p, i) => {
      const a = this.players[this.view === '2d' ? (i === 0 ? this.side : 1 - this.side) : i];
      a.x = p.x; a.y = p.y; a.scale = p.s; a.facing = p.f; a.visible = !p.hidden;
      a.alpha = this.view === '2d' && i === 1 ? 0.75 : 1;
    });
    if (this.view === '2d') this.draw2D(g, L, unit); else this.draw3D(g, L, unit);
    this.drawParticles(g, L, unit);
    this.drawPopups(g, L, unit, cw, ch);
    g.restore();
    if (this.flash > 0) { g.fillStyle = `rgba(255,240,200,${this.flash * 0.5})`; g.fillRect(0, 0, cw, ch); }
    this.drawBanner(g, cw, ch, unit);
    void vw; void vh;
  }
  drawTargetFace(g, cx, cy, R) {
    const r = this.rule, k = r.targetKind, t = this.t;
    if (k === 'dartboard') drawDartboard(g, cx, cy, R, { highlight: r.highlight?.(), chalk: r.chalk?.(), t, cabinet: this.view !== '2d' || true });
    else if (k === 'axe') drawAxeTarget(g, cx, cy, R, { killshot: r.called, t, seed: this.level.n });
    else if (k === 'log') drawLogTarget(g, cx, cy, R);
    else if (k === 'archery') drawArcheryTarget(g, cx, cy, R);
    else if (k === 'holes') drawHoleBoard(g, cx, cy, R, r.holes, {});
    else if (k === 'cans') drawCans(g, cx, cy, R, r.cans, { shelf: 0.6 });
    else if (k === 'balloons') { drawCork(g, cx, cy, R); }
    else if (k === 'wheel') drawWheel(g, cx, cy, R, r.ang, r.segs, t);
    else if (k === 'gallery') drawGallery(g, cx, cy, R, r.ducks, t);
    // stuck projectiles
    for (const s of r.stuck) {
      let x = s.x, y = s.y;
      if (s.onWheel) { const c = Math.cos(r.ang), sn = Math.sin(r.ang); x = s.x * c - s.y * sn; y = s.x * sn + s.y * c; }
      drawStuck(g, s.kind, cx + x * R, cy + y * R, R, { color: s.side ? '#2a6ad8' : '#d8263a', wob: s.wob, rot: (s.rot || 0) + (s.onWheel ? r.ang : 0) });
    }
    if (k === 'balloons') drawBalloons(g, cx, cy, R, r.balloons, t);
  }
  draw3D(g, L, unit) {
    const fpv = L.view === 'fpv';
    this.drawTargetFace(g, L.tx, L.ty, L.R);
    // opponent / thrower actors
    for (const a of this.players) if (a.visible) a.draw(g);
    this.drawFlight3D(g, L, unit);
    if (fpv && !this.demo) this.drawFPVHand(g, L, unit);
    this.drawAimUI(g, L, unit, L.tx, L.ty, L.R);
    this.drawSpeech(g, L, unit);
  }
  draw2D(g, L, unit) {
    // board side-on
    const kindSide = { dartboard: 'dartboard', axe: 'axe', log: 'log', balloons: 'log', wheel: 'log', archery: 'archery', holes: 'holes', cans: 'cans', gallery: 'gallery' }[this.rule.targetKind];
    drawTargetSide(g, kindSide, L.bx, L.by, L.bh);
    // stuck items seen from the side
    for (const s of this.rule.stuck) {
      if (s.onWheel) continue;
      const y = L.by + clamp(s.y, -1.3, 1.3) * L.bh * 0.8;
      drawProjectile(g, s.kind === 'arrow' ? 'arrow' : s.kind, L.bx - 6 * unit, y, s.kind === 'axe' ? 0.15 : 0.05, unit * (s.kind === 'arrow' ? 0.6 : 0.9), { color: s.side ? '#2a6ad8' : '#d8263a' });
    }
    for (const a of [...this.players].reverse()) a.draw(g);
    // flight
    const p = this.proj;
    if (p) {
      const [hx, hy] = p.from || (p.from = this.handPos(p.side));
      const h = this.pending;
      const ex = L.bx - 10 * unit, ey = L.by + clamp(h.y, -1.6, 1.6) * L.bh * 0.8;
      let k = clamp(p.t / p.ft, 0, 1), x, y, ang;
      if (p.bounce) {
        p.bt += 1 / 60; x = ex - p.bt * 300 * unit; y = ey + p.bt * p.bt * 1800 * unit; ang = p.bt * 10;
      } else {
        const arc = (p.kind === 'arrow' ? 0.05 : p.kind === 'dart' ? 0.12 : 0.3) * Math.abs(ex - hx);
        x = lerp(hx, ex, k); y = lerp(hy, ey, k) - Math.sin(k * Math.PI) * arc;
        const dx = ex - hx, dy = (ey - hy) - Math.cos(k * Math.PI) * Math.PI * arc;
        ang = Math.atan2(dy, dx) + SPINS[p.kind] * TAU * k;
      }
      drawProjectile(g, p.kind, x, y, ang, unit * (p.kind === 'arrow' ? 0.7 : 1.0), { color: p.color });
    }
    // face inset
    const { fx, fy, FR } = L, pad = FR * 1.55;
    g.save();
    g.fillStyle = 'rgba(10,8,6,0.82)'; rrect(g, fx - pad, fy - pad, pad * 2, pad * 2, 18 * unit); g.fill();
    g.strokeStyle = 'rgba(230,180,90,0.9)'; g.lineWidth = 3 * unit; g.stroke();
    g.beginPath(); rrect(g, fx - pad, fy - pad, pad * 2, pad * 2, 18 * unit); g.clip();
    this.drawTargetFace(g, fx, fy, FR);
    g.restore();
    outlinedText(g, t('TARGET VIEW'), fx, fy + pad - 16 * unit, { size: 18 * unit, fill: '#f0d8a0', lw: 4 * unit, font: 'system-ui, sans-serif' });
    this.drawAimUI(g, L, unit, fx, fy, FR);
    this.drawSpeech(g, L, unit);
  }
  drawFlight3D(g, L, unit) {
    const p = this.proj; if (!p) return;
    const h = this.pending;
    const [tx, ty] = this.t2s(h.x, h.y);
    let from = p.from;
    if (!from) {
      if (L.view === 'fpv' && p.side === 0) from = [L.vw * 0.72, L.vh * 1.02];
      else from = this.handPos(p.side);
      p.from = from;
    }
    const s0 = (L.actors[p.side]?.s || 0.6) * (L.view === 'fpv' && p.side === 0 ? 2.2 : 1.6), s1 = L.R / 520 * 1.4;
    if (p.bounce) {
      p.bt += 1 / 60;
      const y = ty + p.bt * p.bt * L.vh * 1.6, x = tx + p.bt * 60 * unit * (p.side ? -1 : 1);
      if (y < L.vh) drawProjectile(g, p.kind, x, y, p.bt * 12, s1, { color: p.color });
      return;
    }
    const k = clamp(p.t / p.ft, 0, 1);
    const arc = (p.kind === 'arrow' ? 0.04 : p.kind === 'dart' ? 0.1 : 0.22) * L.vh;
    const e = ease.outQuad(k);
    const x = lerp(from[0], tx, e), y = lerp(from[1], ty, e) - Math.sin(k * Math.PI) * arc;
    const sc = 1 / lerp(1 / s0, 1 / s1, e);
    const dx = tx - from[0], dy = ty - from[1] - Math.cos(k * Math.PI) * arc * 2;
    let ang = Math.atan2(dy, dx);
    if (SPINS[p.kind]) ang += SPINS[p.kind] * TAU * k;
    // motion blur trail
    if (settings.quality === 'high') for (let i = 1; i <= 3; i++) { const kk = Math.max(0, k - i * 0.04), ee = ease.outQuad(kk); g.globalAlpha = 0.15; drawProjectile(g, p.kind, lerp(from[0], tx, ee), lerp(from[1], ty, ee) - Math.sin(kk * Math.PI) * arc, ang, sc, { color: p.color, squash: p.kind === 'arrow' || p.kind === 'dart' ? 0.6 : 1 }); }
    g.globalAlpha = 1;
    drawProjectile(g, p.kind, x, y, ang, sc, { color: p.color, squash: p.kind === 'arrow' || p.kind === 'dart' ? 0.6 : 1 });
  }
  drawFPVHand(g, L, unit) {
    if (this.side !== 0 && this.state !== 'flight') return;
    const look = this.players[0].spec, kind = this.rule.item;
    const c = this.side === 0 ? this.charge : 0;
    let thrown = this.state === 'flight' || this.state === 'throwing' || this.state === 'result' ? 1 : 0;
    if (this.side !== 0) thrown = 1;
    const bx = L.vw * (L.portrait ? 0.78 : 0.76), by = L.vh * (L.portrait ? 0.9 : 0.86);
    const s = Math.min(L.vw, L.vh) / 1080 * 1.3;
    g.save();
    if (kind === 'bow') {
      // bow in left hand centre-left, right hand draws the string toward the camera
      const gx = L.vw * 0.36, gy = L.vh * 0.62;
      g.translate(gx, gy); g.scale(s, s);
      g.strokeStyle = '#5a3418'; g.lineWidth = 22; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-30, -320); g.quadraticCurveTo(70, 0, -30, 320); g.stroke();
      g.strokeStyle = '#a8703a'; g.lineWidth = 9; g.beginPath(); g.moveTo(-30, -320); g.quadraticCurveTo(68, 0, -30, 320); g.stroke();
      const pull = (this.side === 0 ? c : 0) * 220;
      g.strokeStyle = 'rgba(240,240,230,0.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-30, -320); g.lineTo(-40 + pull * 0.4, 20 + pull * 0.5); g.lineTo(-30, 320); g.stroke();
      if (!thrown || this.charging) { g.save(); g.translate(-40 + pull * 0.4, 20 + pull * 0.5); g.rotate(-0.08); drawProjectile(g, 'arrow', 0, 0, Math.PI + 0.12, 1.0, { length: 380, nockAtOrigin: true, color: '#d8263a' }); g.restore(); }
      // bow hand
      skinHand(g, 10, 0, 1.6, look.skin, look.top?.color || '#555', -0.2);
      skinHand(g, -40 + pull * 0.4 + 60, 40 + pull * 0.5 + 80, 1.7, look.skin, look.top?.color || '#555', 0.6);
      g.restore(); return;
    }
    const back = c * 120, fwd = thrown ? Math.min(1, this.stateT * 4) : 0;
    g.translate(bx + back * s * 0.6 - fwd * 260 * s, by + back * s * 0.4 - fwd * 160 * s + (thrown && this.state === 'result' ? 400 * s : 0));
    g.scale(s, s);
    // sleeve + forearm from the corner
    g.rotate(-0.55 - c * 0.3 + fwd * 0.4);
    const sleeve = look.top?.color || '#555';
    const fg = g.createLinearGradient(0, -40, 0, 40); fg.addColorStop(0, shade(look.skin, 0.1)); fg.addColorStop(1, shade(look.skin, -0.3));
    g.fillStyle = fg; g.beginPath(); g.moveTo(40, -36); g.lineTo(420, -60); g.lineTo(420, 70); g.lineTo(40, 40); g.closePath(); g.fill();
    g.fillStyle = sleeve; g.beginPath(); g.moveTo(260, -70); g.lineTo(520, -90); g.lineTo(520, 100); g.lineTo(260, 80); g.closePath(); g.fill();
    if (look.top?.pattern === 'plaid') { g.strokeStyle = rgba(look.top.color2 || '#111', 0.4); g.lineWidth = 12; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(270 + i * 45, -80); g.lineTo(270 + i * 45, 95); g.stroke(); } }
    skinHand(g, 0, 0, 2.2, look.skin, null, 0);
    if (!thrown) {
      g.save(); g.translate(-10, -20);
      if (kind === 'dart') { g.rotate(-2.6); drawProjectile(g, 'dart', 0, 0, 0, 2.4, { color: '#d8263a' }); }
      else if (kind === 'knife') { g.rotate(-2.2); drawProjectile(g, 'knife', 40, 0, 0, 2.2, {}); }
      else if (kind === 'axe') { g.rotate(-1.8); drawProjectile(g, 'axe', 60, 0, 0, 1.8, {}); }
      else if (kind === 'ball') drawProjectile(g, 'ball', -20, -20, 0, 3.4, {});
      g.restore();
    }
    g.restore();
  }
  drawAimUI(g, L, unit, cx, cy, R) {
    if (this.state === 'end' || this.state === 'done' || this.state === 'intro') return;
    const human = this.isHuman(this.side);
    const sw = human && this.state === 'aim' ? this.sway() : { x: 0, y: 0 };
    const rx = cx + (this.reticle.x + sw.x) * R, ry = cy + (this.reticle.y + sw.y) * R;
    if (this.state === 'aim') {
      const rad = Math.max(16 * unit, this.swayAmp() * R * 0.6);
      g.save();
      g.strokeStyle = human ? 'rgba(255,255,255,0.95)' : 'rgba(255,120,120,0.6)'; g.lineWidth = 2.5 * unit;
      g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 6 * unit;
      g.beginPath(); g.arc(rx, ry, rad, 0, TAU); g.stroke();
      const l = rad * 0.7;
      g.beginPath(); g.moveTo(rx - rad - l, ry); g.lineTo(rx - rad * 0.4, ry); g.moveTo(rx + rad * 0.4, ry); g.lineTo(rx + rad + l, ry); g.moveTo(rx, ry - rad - l); g.lineTo(rx, ry - rad * 0.4); g.moveTo(rx, ry + rad * 0.4); g.lineTo(rx, ry + rad + l); g.stroke();
      g.fillStyle = human ? '#ff3a3a' : '#ff9a9a'; g.beginPath(); g.arc(rx, ry, 3 * unit, 0, TAU); g.fill();
      // assist: predicted drop for easy difficulties
      if (human && this.diff.assist && this.charging) {
        const z = this.zone(); const dy = this.rule.item === 'bow' ? (1 - this.charge) * 0.9 : (z.c - this.charge) * 1.1;
        g.strokeStyle = 'rgba(120,255,160,0.8)'; g.setLineDash([6 * unit, 6 * unit]); g.beginPath(); g.arc(rx, ry + dy * R, 10 * unit, 0, TAU); g.stroke(); g.setLineDash([]);
      }
      g.restore();
      // power meter beside the target
      if (this.charging || human) this.drawMeter(g, cx + R * (L.view === '2d' ? 1.75 : 1.55), cy, R, unit);
    }
    // wind arrow
    if (this.rule.wind) {
      const wx = cx, wy = cy - R * (L.view === '2d' ? 1.75 : 1.45) - 10 * unit, w = this.rule.wind;
      g.save(); g.translate(wx, wy);
      g.fillStyle = 'rgba(0,0,0,0.55)'; rrect(g, -90 * unit, -18 * unit, 180 * unit, 36 * unit, 18 * unit); g.fill();
      g.strokeStyle = '#8ad0ff'; g.fillStyle = '#8ad0ff'; g.lineWidth = 4 * unit;
      const len = clamp(Math.abs(w), 0.1, 2) * 30 * unit * Math.sign(w);
      g.beginPath(); g.moveTo(-len, 0); g.lineTo(len, 0); g.stroke();
      g.beginPath(); g.moveTo(len + Math.sign(w) * 10 * unit, 0); g.lineTo(len, -8 * unit); g.lineTo(len, 8 * unit); g.fill();
      g.font = `600 ${14 * unit}px system-ui`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(`${Math.abs(w * 10).toFixed(1)} m/s`, 86 * unit, 0);
      g.textAlign = 'left'; g.fillText(t('WIND'), -84 * unit, 0);
      g.restore();
    }
  }
  drawMeter(g, x, y, R, unit) {
    const h = Math.max(160 * unit, R * 1.3), w = 26 * unit;
    const z = this.zone(), bow = this.rule.item === 'bow';
    g.save(); g.translate(x, y - h / 2);
    g.fillStyle = 'rgba(0,0,0,0.6)'; rrect(g, -w / 2 - 6 * unit, -6 * unit, w + 12 * unit, h + 12 * unit, 10 * unit); g.fill();
    const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#3a7aff'); gr.addColorStop(0.5, '#ffd23a'); gr.addColorStop(1, '#ff3a3a');
    g.fillStyle = 'rgba(255,255,255,0.1)'; rrect(g, -w / 2, 0, w, h, 6 * unit); g.fill();
    if (!bow) {
      const zc = h * (1 - z.c), zh = h * z.w;
      g.fillStyle = this.rule.spin ? 'rgba(90,255,120,0.45)' : 'rgba(90,255,120,0.3)'; g.fillRect(-w / 2, zc - zh / 2, w, zh);
      g.strokeStyle = '#7cff9a'; g.lineWidth = 2 * unit; g.strokeRect(-w / 2, zc - zh / 2, w, zh);
    } else { g.fillStyle = 'rgba(90,255,120,0.35)'; g.fillRect(-w / 2, 0, w, h * 0.08); }
    const ch = h * this.charge;
    g.fillStyle = gr; rrect(g, -w / 2, h - ch, w, ch, 6 * unit); g.fill();
    g.fillStyle = '#fff'; g.fillRect(-w / 2 - 6 * unit, h - ch - 2 * unit, w + 12 * unit, 4 * unit);
    g.font = `700 ${13 * unit}px system-ui`; g.textAlign = 'center'; g.fillStyle = '#fff';
    g.fillText(t(bow ? 'DRAW' : this.rule.spin ? 'SPIN' : 'POWER'), 0, h + 24 * unit);
    g.restore();
  }
  drawSpeech(g, L, unit) {
    const sp = this.speech; if (!sp) return;
    const a = this.players[sp.side]; if (!a.visible) return;
    const hx = a.x, hy = a.y - 1080 * a.scale;
    g.save(); g.font = `700 ${22 * unit}px Georgia, serif`;
    const tw = g.measureText(sp.text).width + 30 * unit;
    const bx = clamp(hx - tw / 2, 10, L.vw - tw - 10), by = Math.max(10, hy - 60 * unit);
    g.globalAlpha = Math.min(1, sp.t * 3);
    g.fillStyle = 'rgba(255,250,235,0.96)'; rrect(g, bx, by, tw, 44 * unit, 14 * unit); g.fill();
    g.beginPath(); g.moveTo(hx - 10 * unit, by + 44 * unit); g.lineTo(hx, by + 62 * unit); g.lineTo(hx + 10 * unit, by + 44 * unit); g.fill();
    g.fillStyle = '#2a1a0a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sp.text, bx + tw / 2, by + 22 * unit);
    g.restore();
  }
  drawParticles(g, L, unit) {
    for (const p of this.parts) {
      const a = 1 - p.t / p.life;
      let x, y, s;
      if (p.space === 'screen') { x = p.x * L.vw; y = p.y * L.vh; s = p.size * L.vh; }
      else { [x, y] = this.t2s(p.x, p.y); s = p.size * L.FR; }
      g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(p.rot);
      g.fillStyle = p.col;
      if (p.chip) g.fillRect(-s, -s * 0.4, s * 2, s * 0.8);
      else if (p.conf) g.fillRect(-s, -s * 0.5, s * 2, s);
      else { g.beginPath(); g.arc(0, 0, s, 0, TAU); g.fill(); }
      g.restore();
    }
  }
  drawPopups(g, L, unit) {
    for (const p of this.popups) {
      let x, y;
      if (p.space === 'screen') { x = p.x * L.vw; y = p.y * L.vh; }
      else { [x, y] = this.t2s(p.x, p.y); y -= L.FR * 0.15; }
      const k = p.t / 1.6, rise = ease.outCubic(Math.min(1, p.t * 2)) * 40 * unit;
      const sc = p.t < 0.15 ? ease.outBack(p.t / 0.15) : 1;
      g.save(); g.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1; g.translate(x, y - rise); g.scale(sc, sc);
      const col = p.cls === 'great' ? '#ffd23a' : p.cls === 'bad' ? '#ff6a5a' : '#ffffff';
      outlinedText(g, p.text, 0, 0, { size: (p.cls === 'great' ? 46 : 36) * unit, fill: col, stroke: '#1a0a00', lw: 7 * unit, font: '"Arial Black", Impact, system-ui' });
      g.restore();
    }
  }
  drawBanner(g, cw, ch, unit) {
    const b = this.banner; if (!b) return;
    const a = Math.min(1, b.t * 2, (this.state === 'end' ? 3.2 : 2.4) - b.t + 0.6);
    g.save(); g.globalAlpha = clamp(a, 0, 1);
    const h = (b.big ? 190 : 140) * unit, y = ch * 0.5 - h / 2;
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.2, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.8, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, y, cw, h);
    const slide = (1 - clamp(a, 0, 1)) * 200 * unit;
    outlinedText(g, b.text, cw / 2 + slide, ch * 0.5 - 16 * unit, { size: (b.big ? 78 : 58) * unit, fill: '#ffd23a', stroke: '#3a1a00', lw: 9 * unit, font: '"Arial Black", Impact, system-ui' });
    outlinedText(g, b.sub, cw / 2 - slide, ch * 0.5 + (b.big ? 50 : 36) * unit, { size: 26 * unit, fill: '#fff', stroke: '#000', lw: 5 * unit, font: 'system-ui, sans-serif', weight: '600' });
    g.restore();
  }
}

function drawCork(g, cx, cy, R) {
  const W = R * 1.3, H = R * 1.35;
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(cx - W + 14, cy - H + 18, W * 2, H * 2);
  g.drawImage(noiseTexture(256, 256, 91, 70, '#b88a52'), cx - W, cy - H, W * 2, H * 2);
  g.drawImage(woodTexture('#5a3218', 256, 64, 2), cx - W - R * 0.06, cy - H - R * 0.06, W * 2 + R * 0.12, R * 0.1);
  g.drawImage(woodTexture('#5a3218', 256, 64, 3), cx - W - R * 0.06, cy + H - R * 0.04, W * 2 + R * 0.12, R * 0.1);
}
function skinHand(g, x, y, s, skin, sleeve, rot) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
  const hg = g.createRadialGradient(-6, -8, 2, 0, 0, 40); hg.addColorStop(0, shade(skin, 0.15)); hg.addColorStop(1, shade(skin, -0.25));
  g.fillStyle = hg; g.beginPath(); g.ellipse(0, 0, 34, 26, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; g.stroke();
  g.strokeStyle = rgba(shade(skin, -0.5), 0.6);
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(-22, i * 9, 9, 2.2, 4.1); g.stroke(); }
  g.fillStyle = skin; g.beginPath(); g.ellipse(4, -24, 18, 10, -0.4, 0, TAU); g.fill(); g.stroke();
  if (sleeve) { g.fillStyle = sleeve; g.fillRect(24, -26, 60, 52); }
  g.restore();
}
function makePortraitCanvas() { const c = document.createElement('canvas'); c.width = 160; c.height = 160; return c; }
void glow;
