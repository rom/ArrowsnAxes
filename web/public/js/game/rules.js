// Rules for every discipline and mode. Coordinates are in target space:
// the scoring face is the unit circle, +y points down.
import { t } from '../core/i18n.js';
import { TAU, R as RND, rng, clamp, dist } from '../core/util.js';
import { DART_ORDER, DART_R } from '../art/props.js';
import { MODES } from './levels.js';

// ---------------------------------------------------------------- dart geometry
export function dartSegment(x, y) {
  const d = Math.hypot(x, y);
  if (d > DART_R.dOut) return { num: 0, mult: 0, score: 0, ring: 'miss', label: t('MISS') };
  if (d <= DART_R.bull) return { num: 25, mult: 2, score: 50, ring: 'bull', label: t('BULLSEYE!') };
  if (d <= DART_R.obull) return { num: 25, mult: 1, score: 25, ring: 'obull', label: t('OUTER BULL') };
  let a = Math.atan2(x, -y); if (a < 0) a += TAU;
  const idx = Math.floor((a + TAU / 40) / (TAU / 20)) % 20, num = DART_ORDER[idx];
  let mult = 1, ring = 'single';
  if (d >= DART_R.tIn && d <= DART_R.tOut) { mult = 3; ring = 'triple'; }
  else if (d >= DART_R.dIn) { mult = 2; ring = 'double'; }
  const label = mult === 3 ? t('TRIPLE {n}', { n: num }) : mult === 2 ? t('DOUBLE {n}', { n: num }) : String(num);
  return { num, mult, score: num * mult, ring, label };
}
export function dartPos(num, ring) {
  if (num === 25) return { x: 0, y: 0 };
  const i = DART_ORDER.indexOf(num), a = i * TAU / 20;
  const r = { triple: (DART_R.tIn + DART_R.tOut) / 2, double: (DART_R.dIn + DART_R.dOut) / 2 - 0.005, single: 0.78, inner: 0.35 }[ring] ?? 0.78;
  return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
}

// ---------------------------------------------------------------- base rule
class Rule {
  constructor(level, m) {
    this.level = level; this.m = m;
    this.score = [0, 0]; this.visits = [0, 0];
    this.throwsPerVisit = 3; this.item = 'dart'; this.targetKind = 'dartboard';
    this.spin = false; this.wind = 0; this.stuck = []; this.over = false; this.win = -1;
    this.maxVisits = 4;
  }
  get name() { return t(MODES[this.level.mode]?.name || 'Match'); }
  startVisit(side) { this.vside = side; this.vthrows = 0; this.visitPts = 0; this.endVisit = false; }
  afterThrow() { this.vthrows++; }
  visitOver() { return this.endVisit || this.vthrows >= this.throwsPerVisit; }
  finishVisit(side) { this.visits[side]++; this.checkOver(); }
  checkOver() {
    if (this.visits[0] >= this.maxVisits && this.visits[1] >= this.maxVisits) this.decide();
  }
  decide() { this.over = true; this.win = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : -1; }
  hudScore(side) { return String(this.score[side]); }
  status() { return t('Round {n} / {max}', { n: Math.min(this.maxVisits, Math.max(this.visits[0], this.visits[1]) + 1), max: this.maxVisits }); }
  perf(side) { return this.score[side]; }
  update() {}
  settled() { return true; }
  onSideChange() {}
  stickKind() { return this.item === 'bow' ? 'arrow' : this.item; }
  addStuck(x, y, side, o = {}) { this.stuck.push({ x, y, side, kind: this.stickKind(), wob: (RND() - 0.5) * 0.4, ...o }); }
  clearStuck() { this.stuck = []; }
  // default AI aim: centre
  aiAim() { return { x: 0, y: 0 }; }
  chalk() { return null; }
}

// ---------------------------------------------------------------- darts
class Darts extends Rule {
  constructor(l, m) { super(l, m); this.item = 'dart'; this.targetKind = 'dartboard'; this.chalks = [[], []]; }
  startVisit(side) { super.startVisit(side); this.clearStuck(); }
  chalk() { return this.chalks; }
  hit(h, side) {
    const s = dartSegment(h.x, h.y);
    this.addStuck(h.x, h.y, side);
    return this.score1(s, side);
  }
}
class CountUp extends Darts {
  constructor(l, m) { super(l, m); this.maxVisits = l.rounds || 4; }
  score1(s, side) { this.score[side] += s.score; this.visitPts += s.score; return { pts: s.score, label: s.label, great: s.mult === 3 || s.num === 25 }; }
  finishVisit(side) { this.chalks[side].push(String(this.visitPts)); super.finishVisit(side); }
  aiAim(side, skill) { return skill > 0.55 ? dartPos(20, 'triple') : skill > 0.35 ? dartPos(20, 'single') : { x: 0, y: -0.2 }; }
  perf(side) { return this.score[side] * 2; }
}
class Clock extends Darts {
  constructor(l, m) { super(l, m); this.upTo = l.upTo || 20; this.prog = [1, 1]; this.maxVisits = Math.ceil(this.upTo / 1.5) + 3; }
  target(side) { return this.prog[side] > this.upTo ? 25 : this.prog[side]; }
  highlight() { return [this.target(this.vside ?? 0)]; }
  score1(s, side) {
    const tg = this.target(side);
    if (tg === 25 && s.num === 25) { this.prog[side]++; this.endVisit = true; this.over = true; this.win = side; this.score[side] = this.upTo + 1; return { pts: 0, label: t('FINISHED!'), great: true }; }
    if (s.num === tg) { const adv = s.mult; this.prog[side] = Math.min(this.upTo + 1, this.prog[side] + adv); this.score[side] = this.prog[side] - 1; return { pts: adv, label: adv > 1 ? `${s.label}! +${adv}` : `${tg} ✓`, great: adv > 1 }; }
    return { pts: 0, label: s.ring === 'miss' ? t('MISS') : `${s.label} ✗`, bad: true };
  }
  hudScore(side) { return this.prog[side] > this.upTo ? t('BULL') : `→ ${this.prog[side]}`; }
  status() { return t('Hit numbers 1–{n} in order, then the bull · Round {r}/{max}', { n: this.upTo, r: Math.max(this.visits[0], this.visits[1]) + 1, max: this.maxVisits }); }
  decide() { this.over = true; this.win = this.prog[0] > this.prog[1] ? 0 : this.prog[1] > this.prog[0] ? 1 : -1; }
  aiAim(side, skill) { const t = this.target(side); return t === 25 ? { x: 0, y: 0 } : dartPos(t, skill > 0.75 ? 'triple' : 'single'); }
  perf(side) { return this.prog[side] * 40; }
}
class X01 extends Darts {
  constructor(l, m, start) { super(l, m); this.start = start; this.rem = [start, start]; this.maxVisits = start === 301 ? 14 : 22; }
  startVisit(side) { super.startVisit(side); this.visitStart = this.rem[side]; }
  score1(s, side) {
    const r = this.rem[side] - s.score;
    if (r < 0 || r === 1 || (r === 0 && !(s.mult === 2))) {
      this.rem[side] = this.visitStart; this.endVisit = true;
      return { pts: 0, label: t('BUST!'), bad: true, sfx: 'bust' };
    }
    this.rem[side] = r; this.visitPts += s.score;
    if (r === 0) { this.endVisit = true; this.over = true; this.win = side; return { pts: s.score, label: t('GAME SHOT!'), great: true, sfx: 'bull' }; }
    return { pts: s.score, label: s.label, great: s.mult === 3 || s.num === 25 };
  }
  finishVisit(side) { this.chalks[side].push(String(this.rem[side])); super.finishVisit(side); }
  decide() { this.over = true; this.win = this.rem[0] < this.rem[1] ? 0 : this.rem[1] < this.rem[0] ? 1 : -1; }
  hudScore(side) { return String(this.rem[side]); }
  status() { const r = this.rem[this.vside ?? 0]; const c = checkoutHint(r); return t('Visit {n}/{max}', { n: Math.max(this.visits[0], this.visits[1]) + 1, max: this.maxVisits }) + (c ? ` · ${t('Checkout')}: ${c}` : ''); }
  aiAim(side) { return x01Aim(this.rem[side]); }
  perf(side) { return (this.start - this.rem[side]) + (this.win === side ? 300 : 0); }
}
function x01Aim(rem) {
  if (rem === 50) return dartPos(25);
  if (rem <= 40 && rem % 2 === 0) return dartPos(rem / 2, 'double');
  if (rem <= 40) { for (const k of [32, 16, 8, 4, 2]) if (rem - k >= 1 && rem - k <= 20) return dartPos(rem - k, 'single'); return dartPos(1, 'single'); }
  if (rem <= 60) { if (rem - 40 <= 20) return dartPos(rem - 40, 'single'); if (rem - 32 <= 20) return dartPos(rem - 32, 'single'); }
  if (rem <= 100) { for (const d of [20, 16, 18, 12, 10, 8]) { const left = rem - d * 2; if (left % 3 === 0 && left / 3 >= 1 && left / 3 <= 20) return dartPos(left / 3, 'triple'); } }
  return dartPos(rem > 180 || rem % 3 !== 1 ? 20 : 19, 'triple');
}
const tB = () => t('Bull');
function checkoutHint(rem) {
  if (rem > 170 || rem < 2) return '';
  if (rem === 50) return tB();
  if (rem <= 40 && rem % 2 === 0) return `D${rem / 2}`;
  if (rem <= 60) return rem - 40 <= 20 ? `${rem - 40}, D20` : `${rem - 32}, D16`;
  for (let t = 20; t >= 1; t--) { const left = rem - t * 3; if (left > 1 && left <= 40 && left % 2 === 0) return `T${t}, D${left / 2}`; if (left === 50) return `T${t}, ${tB()}`; }
  for (let t = 20; t >= 10; t--) for (let t2 = 20; t2 >= 10; t2--) { const left = rem - t * 3 - t2 * 3; if (left > 1 && left <= 40 && left % 2 === 0) return `T${t}, T${t2}, D${left / 2}`; if (left === 50) return `T${t}, T${t2}, ${tB()}`; }
  return '';
}
class Cricket extends Darts {
  constructor(l, m) {
    super(l, m); this.nums = l.short ? [18, 19, 20, 25] : [15, 16, 17, 18, 19, 20, 25];
    this.marks = [{}, {}]; for (const n of this.nums) { this.marks[0][n] = 0; this.marks[1][n] = 0; }
    this.maxVisits = l.short ? 10 : 15;
  }
  closed(side, n) { return this.marks[side][n] >= 3; }
  highlight() { return this.nums.filter((n) => !(this.closed(0, n) && this.closed(1, n))); }
  score1(s, side) {
    if (!this.nums.includes(s.num)) return { pts: 0, label: s.ring === 'miss' ? t('MISS') : `${s.label} · ${t('no count')}`, bad: true };
    const o = 1 - side; let pts = 0, marks = s.mult;
    for (let i = 0; i < marks; i++) {
      if (this.marks[side][s.num] < 3) this.marks[side][s.num]++;
      else if (!this.closed(o, s.num)) pts += s.num;
    }
    this.score[side] += pts;
    if (this.nums.every((n) => this.closed(side, n)) && this.score[side] >= this.score[o]) { this.over = true; this.win = side; this.endVisit = true; }
    const lab = this.closed(side, s.num) && pts === 0 && marks ? t('{n} CLOSED', { n: s.num }) : pts ? `+${pts}` : `${s.label}`;
    return { pts, label: lab, great: s.mult === 3 };
  }
  decide() {
    this.over = true;
    const m = (sd) => this.nums.reduce((a, n) => a + Math.min(3, this.marks[sd][n]), 0);
    if (this.score[0] !== this.score[1]) this.win = this.score[0] > this.score[1] ? 0 : 1;
    else this.win = m(0) > m(1) ? 0 : m(1) > m(0) ? 1 : -1;
  }
  hudScore(side) { return `${this.score[side]} · ${this.nums.filter((n) => this.closed(side, n)).length}/${this.nums.length}`; }
  status() {
    const sym = (k) => ['·', '/', 'X', 'Ⓧ'][Math.min(3, k)];
    return this.nums.map((n) => `${n === 25 ? 'B' : n}:${sym(this.marks[0][n])}${sym(this.marks[1][n])}`).join('  ');
  }
  aiAim(side) {
    const o = 1 - side;
    const open = [...this.nums].reverse().find((n) => !this.closed(side, n));
    if (open !== undefined && (this.score[side] >= this.score[o] || !this.nums.some((n) => this.closed(side, n) && !this.closed(o, n)))) return dartPos(open, open === 25 ? null : 'triple');
    const sc = [...this.nums].reverse().find((n) => this.closed(side, n) && !this.closed(o, n));
    return sc !== undefined ? dartPos(sc, sc === 25 ? null : 'triple') : dartPos(20, 'triple');
  }
  perf(side) { return this.score[side] + this.nums.reduce((a, n) => a + Math.min(3, this.marks[side][n]), 0) * 20; }
}
class Shanghai extends Darts {
  constructor(l, m) { super(l, m); this.maxVisits = l.rounds || 7; }
  roundNum(side) { return this.visits[side] + 1; }
  highlight() { return [this.roundNum(this.vside ?? 0)]; }
  startVisit(side) { super.startVisit(side); this.hitM = new Set(); }
  score1(s, side) {
    const n = this.roundNum(side);
    if (s.num !== n) return { pts: 0, label: s.ring === 'miss' ? t('MISS') : `${s.label} ✗`, bad: true };
    this.score[side] += s.score; this.hitM.add(s.mult);
    if (this.hitM.has(1) && this.hitM.has(2) && this.hitM.has(3)) { this.over = true; this.win = side; this.endVisit = true; return { pts: s.score, label: t('SHANGHAI!!!'), great: true, sfx: 'bull' }; }
    return { pts: s.score, label: s.label, great: s.mult > 1 };
  }
  status() { return t('Round {n}: only {n} counts · single + double + triple = Shanghai', { n: this.roundNum(this.vside ?? 0) }); }
  aiAim(side, skill) { const n = this.roundNum(side); const want = !this.hitM?.has(3) && skill > 0.6 ? 'triple' : !this.hitM?.has(2) && skill > 0.8 ? 'double' : 'single'; return dartPos(n, want); }
  perf(side) { return this.score[side] * 3; }
}

// ---------------------------------------------------------------- axes
class Axes extends Rule {
  constructor(l, m) { super(l, m); this.item = 'axe'; this.targetKind = 'axe'; this.spin = true; this.throwsPerVisit = 1; this.maxVisits = l.throws || 10; this.killshot = l.mode === 'axes-killshot'; this.called = false; }
  startVisit(side) { super.startVisit(side); this.called = false; if (this.stuck.length > 3) this.stuck.shift(); }
  canSpecial() { return this.killshot; }
  toggleSpecial() { if (this.killshot) this.called = !this.called; return this.called; }
  hit(h, side) {
    if (!h.spinOk) return { pts: 0, label: h.over ? t('TOO MUCH SPIN — DROP') : t('NOT ENOUGH SPIN — DROP'), bad: true, bounce: true };
    const onBoard = Math.abs(h.x) <= 1.25 && Math.abs(h.y) <= 1.45;
    if (!onBoard) return { pts: 0, label: t('MISS'), bad: true, bounce: true };
    this.addStuck(h.x, h.y, side, { rot: 0.2 + RND() * 0.3 });
    if (this.called) {
      const k = [-1, 1].some((sx) => dist(h.x, h.y, sx * 0.82, -0.95) < 0.085 + 0.035);
      const pts = k ? 8 : 0; this.score[side] += pts;
      return k ? { pts, label: t('KILLSHOT! 8'), great: true, sfx: 'bull' } : { pts: 0, label: t('KILLSHOT MISSED'), bad: true };
    }
    const d = Math.hypot(h.x, h.y) - 0.012;
    const pts = d < 0.12 ? 6 : d < 0.33 ? 4 : d < 0.56 ? 3 : d < 0.8 ? 2 : d < 1.0 ? 1 : 0;
    this.score[side] += pts;
    return { pts, label: pts === 6 ? t('BULLSEYE! 6') : pts ? `${pts}` : t('ON THE WOOD · 0'), great: pts === 6, bad: pts === 0 };
  }
  status() { return t('Throw {n} / {max}', { n: Math.min(this.maxVisits, Math.max(this.visits[0], this.visits[1]) + 1), max: this.maxVisits }) + (this.killshot ? ' · ' + t('press K to call a killshot (blue dots, 8 pts)') : '') + (this.called ? ' · ' + t('KILLSHOT CALLED') : ''); }
  aiAim(side, skill) {
    if (this.killshot && skill > 0.6) {
      const left = this.maxVisits - this.visits[side], behind = this.score[1 - side] - this.score[side];
      if ((behind > 0 && left <= 3) || RND() < skill * 0.25) { this.called = true; return { x: (RND() < 0.5 ? -1 : 1) * 0.82, y: -0.95 }; }
    }
    return { x: 0, y: 0 };
  }
  perf(side) { return this.score[side] * 18; }
}

// ---------------------------------------------------------------- knives
class KnifeBull extends Rule {
  constructor(l, m) { super(l, m); this.item = 'knife'; this.targetKind = 'log'; this.spin = true; this.maxVisits = l.rounds || 2; }
  startVisit(side) { super.startVisit(side); this.clearStuck(); }
  hit(h, side) {
    if (!h.spinOk) return { pts: 0, label: t('HANDLE FIRST — BOUNCE'), bad: true, bounce: true };
    const d = Math.hypot(h.x, h.y);
    if (d > 1.18) return { pts: 0, label: t('MISS'), bad: true, bounce: true };
    this.addStuck(h.x, h.y, side, { rot: -0.6 + RND() * 0.5 });
    const pts = d < 0.12 ? 10 : d < 0.35 ? 8 : d < 0.58 ? 6 : d < 0.8 ? 4 : d < 1.0 ? 2 : 0;
    this.score[side] += pts;
    return { pts, label: pts === 10 ? t('DEAD CENTRE! 10') : pts ? `${pts}` : t('BARK · 0'), great: pts === 10, bad: !pts };
  }
  perf(side) { return this.score[side] * 8; }
}
class Balloons extends Rule {
  constructor(l, m) {
    super(l, m); this.item = 'knife'; this.targetKind = 'balloons'; this.spin = true; this.maxVisits = l.rounds || 2;
    const r = rng(l.n * 131);
    this.layout = [];
    const cols = ['#e8283c', '#2a8ae8', '#ffd23a', '#2ac86a', '#c83ad8', '#ff8a2a'];
    for (let row = 0; row < 4; row++) for (let c = 0; c < 5; c++) {
      if (r() < 0.15) continue;
      this.layout.push({ x: -0.88 + c * 0.44 + (row % 2) * 0.12 + (r() - 0.5) * 0.08, y: -0.95 + row * 0.5 + (r() - 0.5) * 0.08, r: 0.13 + r() * 0.03, col: r.pick(cols), gold: r() < 0.12, ph: r() * 10 });
    }
    this.boards = [this.layout.map((b) => ({ ...b })), this.layout.map((b) => ({ ...b }))];
    this.balloons = this.boards[0];
  }
  startVisit(side) { super.startVisit(side); if (this.lastSide !== side) { this.balloons = this.boards[side]; this.clearStuck(); } this.lastSide = side; }
  hit(h, side) {
    const onBoard = Math.abs(h.x) <= 1.3 && Math.abs(h.y) <= 1.35;
    let popped = null;
    for (const b of this.balloons) if (!b.popped && ((h.x - b.x) / (b.r * 0.9)) ** 2 + ((h.y - b.y) / b.r) ** 2 <= 1.15) { popped = b; break; }
    if (popped) { popped.popped = true; this.m.burst(popped.x, popped.y, popped.col, 26); }
    if (onBoard && h.spinOk) this.addStuck(h.x, h.y, side, { rot: -0.6 + RND() * 0.5 });
    if (popped) { const pts = popped.gold ? 30 : 10; this.score[side] += pts; return { pts, label: popped.gold ? t('GOLD BALLOON! 30') : t('POP! 10'), great: popped.gold, sfx: 'pop', bounce: !h.spinOk }; }
    if (!onBoard) return { pts: 0, label: t('MISS'), bad: true, bounce: true };
    return { pts: 0, label: h.spinOk ? t('NO BALLOON') : t('BOUNCE'), bad: true, bounce: !h.spinOk };
  }
  status() { const left = this.balloons.filter((b) => !b.popped).length; return t('{left} balloons left · Round {n}/{max}', { left, n: Math.max(this.visits[0], this.visits[1]) + 1, max: this.maxVisits }); }
  aiAim(side, skill) {
    const live = this.balloons.filter((b) => !b.popped);
    if (!live.length) return { x: 0, y: 0 };
    const gold = live.find((b) => b.gold);
    const b = gold && skill > 0.5 ? gold : live[Math.floor(RND() * live.length)];
    return { x: b.x, y: b.y };
  }
  perf(side) { return this.score[side] * 4; }
}
class Wheel extends Rule {
  constructor(l, m) {
    super(l, m); this.item = 'knife'; this.targetKind = 'wheel'; this.spin = true; this.maxVisits = l.rounds || 2;
    this.ang = 0; this.speed = 0.5 + l.n / 40 * 0.9; this.boost = 1;
    const v = [10, 25, 5, 50, 10, 25, 5, 15];
    const cols = ['#c0203a', '#1a3a8a', '#e8a020', '#0a6a3a', '#c0203a', '#1a3a8a', '#e8a020', '#6a1a8a'];
    this.segs = v.map((x, i) => ({ v: x, col: cols[i], label: String(x) }));
  }
  startVisit(side) { super.startVisit(side); this.clearStuck(); this.boost = this.m.bossBoost?.('spin', side) || 1; }
  update(dt) { this.ang += dt * this.speed * this.boost; }
  local(x, y) { const c = Math.cos(-this.ang), s = Math.sin(-this.ang); return { x: x * c - y * s, y: x * s + y * c }; }
  dummyHit(p) {
    if (Math.hypot(p.x, p.y + 0.42) < 0.14) return true;
    if (Math.abs(p.x) < 0.15 && p.y > -0.3 && p.y < 0.12) return true;
    const seg = (ax, ay, bx, by, w) => { const vx = bx - ax, vy = by - ay; const t = clamp(((p.x - ax) * vx + (p.y - ay) * vy) / (vx * vx + vy * vy), 0, 1); return Math.hypot(p.x - (ax + vx * t), p.y - (ay + vy * t)) < w; };
    return seg(-0.12, -0.26, -0.42, -0.5, 0.05) || seg(0.12, -0.26, 0.42, -0.5, 0.05) || seg(-0.08, 0.1, -0.25, 0.55, 0.05) || seg(0.08, 0.1, 0.25, 0.55, 0.05);
  }
  hit(h, side) {
    if (!h.spinOk) return { pts: 0, label: t('BOUNCE'), bad: true, bounce: true };
    const d = Math.hypot(h.x, h.y);
    if (d > 1.0) return { pts: 0, label: t('MISS'), bad: true, bounce: true };
    const p = this.local(h.x, h.y);
    this.addStuck(p.x, p.y, side, { rot: -0.6 + RND() * 0.5, onWheel: true });
    if (this.dummyHit(p)) { this.score[side] -= 25; return { pts: -25, label: t('OUCH! POOR GUSTAV −25'), bad: true, sfx: 'groan' }; }
    if (d < 0.06) { this.score[side] += 75; return { pts: 75, label: t('HUB! 75'), great: true }; }
    let a = Math.atan2(p.y, p.x); if (a < 0) a += TAU;
    const sg = this.segs[Math.floor(a / (TAU / this.segs.length)) % this.segs.length];
    this.score[side] += sg.v;
    return { pts: sg.v, label: `${sg.v}`, great: sg.v >= 50 };
  }
  aiAim(side, skill) {
    // aim at where the 50 segment will be after the flight, avoiding the dummy
    const i = this.segs.findIndex((s) => s.v === 50);
    const lead = this.ang + this.speed * this.boost * 0.45 * (skill > 0.5 ? 1 : 0.3);
    const a = (i + 0.5) * TAU / this.segs.length + lead;
    return { x: Math.cos(a) * 0.75, y: Math.sin(a) * 0.75 };
  }
  perf(side) { return Math.max(0, this.score[side]) * 3; }
}

// ---------------------------------------------------------------- archery
class Archery extends Rule {
  constructor(l, m) {
    super(l, m); this.item = 'bow'; this.targetKind = 'archery'; this.maxVisits = l.rounds || 3; this.dist = l.dist || 18;
    this.baseWind = ({ 18: 0.3, 30: 0.8, 50: 1.3, 70: 1.8 }[this.dist] || 0.5) * (l.venue === 'range' ? 1 : 0.3);
    this.newWind();
  }
  newWind(mult = 1) { this.wind = (RND() * 2 - 1) * this.baseWind * mult; }
  startVisit(side) { super.startVisit(side); this.clearStuck(); this.newWind(this.m.bossBoost?.('gust', side) || 1); }
  hit(h, side) {
    const d = Math.hypot(h.x, h.y);
    if (d > 1.3) return { pts: 0, label: t('MISS'), bad: true, bounce: d > 1.35 };
    this.addStuck(h.x, h.y, side);
    const pts = d < 1 ? 10 - Math.floor(d / 0.1) : 0;
    this.score[side] += pts;
    return { pts, label: d < 0.05 ? t('X! INNER TEN') : pts ? `${pts}` : t('STRAW · 0'), great: pts === 10, bad: !pts };
  }
  status() { return t('{d} m · End {n}/{max} · Wind {dir} {w} m/s', { d: this.dist, n: Math.min(this.maxVisits, Math.max(this.visits[0], this.visits[1]) + 1), max: this.maxVisits, dir: this.wind > 0 ? '→' : '←', w: Math.abs(this.wind * 10).toFixed(1) }); }
  aiAim(side, skill) { return { x: -this.wind * 0.16 * (0.4 + skill * 0.7) * (1 + this.dist / 50), y: 0 }; }
  perf(side) { return this.score[side] * 5; }
}
class Gallery extends Rule {
  constructor(l, m) { super(l, m); this.item = 'bow'; this.targetKind = 'gallery'; this.maxVisits = l.rounds || 2; this.speed = 0.25 + l.n / 40 * 0.35; this.reset(); }
  reset() {
    const r = rng(this.level.n * 17 + (this.vside || 0));
    this.ducks = [];
    [-0.5, 0.05, 0.6].forEach((y, row) => {
      const dir = row % 2 ? -1 : 1, n = 4;
      for (let i = 0; i < n; i++) this.ducks.push({ x: -1.6 + i * 0.8 + r() * 0.2, y, dir, v: [30, 20, 10][row], r: 0.13 - row * 0.005, gold: r() < 0.1, spd: this.speed * (1 + (2 - row) * 0.35), fall: 0 });
    });
    for (const d of this.ducks) if (d.gold) d.v = 50;
  }
  startVisit(side) { super.startVisit(side); this.clearStuck(); if (this.lastSide !== side) this.reset(); this.lastSide = side; }
  update(dt) {
    for (const d of this.ducks) {
      d.x += d.dir * d.spd * dt;
      if (d.x > 1.75) d.x -= 3.5; if (d.x < -1.75) d.x += 3.5;
      if (d.hitT) { d.fall = Math.min(1, d.fall + dt * 3); d.hitT -= dt; if (d.hitT <= 0) { d.hitT = 0; d.fall = 0; d.down = false; } }
    }
  }
  hit(h, side) {
    for (const d of this.ducks) {
      if (d.down) continue;
      if (Math.hypot(h.x - d.x, h.y - (d.y - 0.02)) < d.r * 1.25 || (Math.abs(h.x - d.x - d.dir * d.r * 0.75) < d.r * 0.45 && Math.abs(h.y - d.y + d.r * 0.6) < d.r * 0.45)) {
        d.down = true; d.hitT = 2.5; this.score[side] += d.v;
        this.m.burst(d.x, d.y, '#ffd23a', 12);
        return { pts: d.v, label: d.gold ? t('GOLDEN DUCK! 50') : t('DUCK! {n}', { n: d.v }), great: d.v >= 30, sfx: 'clang' };
      }
    }
    if (Math.abs(h.x) < 1.6 && Math.abs(h.y) < 1.05) this.addStuck(h.x, h.y, side);
    return { pts: 0, label: t('MISS'), bad: true };
  }
  aiAim(side, skill) {
    const live = this.ducks.filter((d) => !d.down && Math.abs(d.x) < 1.0);
    if (!live.length) return { x: 0, y: 0.05 };
    live.sort((a, b) => b.v - a.v);
    const d = skill > 0.5 ? live[0] : live[Math.floor(RND() * live.length)];
    const ft = this.m.flightTime ? this.m.flightTime() + 0.25 : 0.5;
    return { x: d.x + d.dir * d.spd * ft * (0.5 + skill * 0.5), y: d.y - 0.02, lead: true };
  }
  perf(side) { return this.score[side] * 3; }
}

// ---------------------------------------------------------------- balls
class Holes extends Rule {
  constructor(l, m) {
    super(l, m); this.item = 'ball'; this.targetKind = 'holes'; this.maxVisits = l.rounds || 2;
    this.holes = [
      { x: 0, y: -0.95, r: 0.085, v: 100 },
      { x: -0.55, y: -0.5, r: 0.11, v: 50 }, { x: 0.55, y: -0.5, r: 0.11, v: 50 },
      { x: -0.75, y: 0.15, r: 0.14, v: 25 }, { x: 0, y: -0.05, r: 0.14, v: 25 }, { x: 0.75, y: 0.15, r: 0.14, v: 25 },
      { x: -0.4, y: 0.8, r: 0.2, v: 10 }, { x: 0.4, y: 0.8, r: 0.2, v: 10 },
    ];
  }
  update(dt) { for (const h of this.holes) if (h.flash) h.flash = Math.max(0, h.flash - dt * 1.5); }
  hit(h, side) {
    const br = 0.045;
    for (const o of this.holes) {
      const d = Math.hypot(h.x - o.x, h.y - o.y);
      if (d < o.r - br * 0.4) return this.inHole(o, side, false);
      if (d < o.r + br) { if (RND() < 0.45) return this.inHole(o, side, true); this.m.sfx('rim'); return { pts: 0, label: t('RIMMED OUT!'), bad: true, bounce: true }; }
    }
    return { pts: 0, label: Math.abs(h.x) < 1.2 && Math.abs(h.y) < 1.35 ? t('OFF THE BOARD') : t('MISS'), bad: true, bounce: true };
  }
  inHole(o, side, rim) { o.flash = 1; this.score[side] += o.v; return { pts: o.v, label: `${rim ? t('RIM… IN!') + ' ' : ''}${o.v}`, great: o.v >= 50, sfx: 'ballIn', hole: true }; }
  aiAim(side, skill) {
    const pick = skill > 0.75 ? this.holes[0] : skill > 0.5 ? this.holes[1 + Math.floor(RND() * 2)] : this.holes[3 + Math.floor(RND() * 3)];
    return { x: pick.x, y: pick.y };
  }
  perf(side) { return this.score[side] * 1.5; }
}
class Cans extends Rule {
  constructor(l, m) { super(l, m); this.item = 'ball'; this.targetKind = 'cans'; this.maxVisits = l.rounds || 2; this.shelf = 0.6; this.rack(); }
  rack() {
    const w = 0.2, h = 0.3, s = this.shelf, cols = ['#d82a2a', '#2a6ad8', '#2ab86a', '#ffb21a', '#c83ad8', '#d82a2a'], labels = ['POP', 'FIZZ', 'COLA', 'SODA', 'ZAP', 'BANG'];
    this.cans = []; let k = 0;
    [[-0.21, 0, 0.21], [-0.105, 0.105], [0]].forEach((row, j) => row.forEach((x) => { this.cans.push({ x, y: s - h / 2 - j * h, w, h, a: 0, vx: 0, vy: 0, va: 0, st: 'stand', col: cols[k], label: labels[k] }); k++; }));
  }
  startVisit(side) { super.startVisit(side); this.rack(); this.counted = 0; }
  standing() { return this.cans.filter((c) => c.st === 'stand').length; }
  // A cleared rack ends the visit at once; the unused balls earn a bonus.
  afterThrow() { super.afterThrow(); if (this.standing() === 0) this.endVisit = true; }
  hit(h, side) {
    const power = h.force;
    if (this.sd) this.sdDist[side] = Math.hypot(h.x, h.y - (this.shelf - 0.15));
    let hitCan = null;
    for (const c of this.cans) if (c.st === 'stand' && Math.abs(h.x - c.x) < c.w / 2 + 0.05 && Math.abs(h.y - c.y) < c.h / 2 + 0.04) { hitCan = c; break; }
    if (!hitCan) return { pts: 0, label: Math.abs(h.x) < 1.4 && h.y < this.shelf ? t('MISSED THE CANS') : t('MISS'), bad: true, bounce: true, wait: 0.4 };
    this.m.sfx('can');
    if (power < 0.35) { hitCan.dent = true; hitCan.va = (RND() - 0.5) * 2; return { pts: 0, label: t('TOO SOFT!'), bad: true, bounce: true }; }
    this.knock(hitCan, (hitCan.x - h.x) * 6 + (RND() - 0.5), -1.2 * power, power);
    return { pts: 0, label: t('CRASH!'), pending: true, wait: 1.4 };
  }
  knock(c, vx, vy, p) { c.st = 'fly'; c.vx = vx; c.vy = vy; c.va = (RND() - 0.5) * 12 * p; c.dent = true; }
  update(dt) {
    let moving = false;
    for (const c of this.cans) {
      if (c.st === 'stand') {
        // support check
        const below = c.y + c.h / 2;
        if (below < this.shelf - 0.01) {
          const sup = this.cans.some((o) => o !== c && o.st === 'stand' && Math.abs(o.y - c.h / 2 - below) < 0.03 && Math.abs(o.x - c.x) < c.w * 0.8);
          if (!sup) { c.st = 'fly'; c.vx = (RND() - 0.5) * 0.8; c.vy = 0; c.va = (RND() - 0.5) * 4; }
        }
        if (c.va) { c.a = Math.sin(this.m.t * 25) * c.va * 0.04; c.va *= 0.9; if (Math.abs(c.va) < 0.05) { c.va = 0; c.a = 0; } }
        continue;
      }
      if (c.st === 'fly') {
        moving = true;
        c.vy += 4.5 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt;
        for (const o of this.cans) if (o.st === 'stand' && Math.abs(o.x - c.x) < (o.w + c.w) * 0.45 && Math.abs(o.y - c.y) < (o.h + c.h) * 0.45) { this.knock(o, c.vx * 0.7 + (o.x - c.x) * 3, Math.min(c.vy, 0) * 0.5 - 0.3, 0.6); this.m.sfx('can'); }
        if (c.y > 2.2) c.st = 'gone';
      }
    }
    this.moving = moving;
  }
  settled() { return !this.moving; }
  finishVisit(side) {
    const down = this.cans.length - this.standing(), all = down === this.cans.length;
    const spare = all ? Math.max(0, this.throwsPerVisit - this.vthrows) : 0;
    const pts = down * 10 + (all ? 50 : 0) + spare * 20;
    this.score[side] += pts;
    const msg = spare ? t('ALL DOWN, {n} TO SPARE! +{pts}', { n: spare, pts }) : all ? t('ALL DOWN! +{pts}', { pts }) : t('{n} cans · +{pts}', { n: down, pts });
    this.m.popupText(msg, 0, -0.6, all ? 'great' : 'ok', side);
    super.finishVisit(side);
  }
  // Level after the last rack: one sudden-death ball each. Most cans wins;
  // if that is level too, the ball nearest the sweet spot (the middle of the
  // bottom centre can) wins, so Can Alley never ends in a draw.
  decide() {
    if (this.score[0] !== this.score[1]) { super.decide(); return; }
    if (!this.sd) {
      this.sd = 1; this.sdDist = [Infinity, Infinity]; this.maxVisits++; this.throwsPerVisit = 1;
      this.m.banner = { text: t('SUDDEN DEATH!'), sub: t('One ball each · most cans wins'), t: 2.4 };
      this.m.sfx('sting');
      return;
    }
    const [a, b] = this.sdDist;
    if (a === b) { super.decide(); return; }
    this.over = true; this.win = a < b ? 0 : 1;
    this.endNote = t('Tiebreak: nearest the sweet spot!'); // shown under the result banner
  }
  status() {
    if (this.sd) return t('Sudden death · one ball each · aim for the middle can · {n} standing', { n: this.standing() });
    return t('Knock the cans off the shelf · {n} standing · Rack {r}/{max}', { n: this.standing(), r: Math.max(this.visits[0], this.visits[1]) + 1, max: this.maxVisits });
  }
  aiAim() { const st = this.cans.filter((c) => c.st === 'stand').sort((a, b) => b.y - a.y); const c = st[0] || { x: 0, y: 0.4 }; return { x: c.x * 0.6, y: c.y }; }
  perf(side) { return this.score[side] * 3; }
}

// ---------------------------------------------------------------- pentathlon
class Pentathlon extends Rule {
  constructor(l, m) {
    super(l, m);
    const base = { n: l.n, venue: l.venue };
    this.plan = [
      ['darts-countup', { rounds: 1 }], ['axes-classic', { throws: 3 }], ['knives-bull', { rounds: 1 }],
      ['archery-target', { rounds: 1, dist: 30 }], ['balls-holes', { rounds: 1 }],
    ].map(([mode, x]) => ({ ...base, mode, ...x }));
    this.idx = 0; this.medals = [0, 0]; this.totals = [0, 0];
    this.load();
    this.maxVisits = 99;
  }
  load() { const l = this.plan[this.idx]; this.sub = makeRule(l, this.m); this.sub.isSub = true; for (const k of ['item', 'targetKind', 'spin', 'throwsPerVisit']) this[k] = this.sub[k]; }
  get wind() { return this.sub?.wind || 0; } set wind(v) { /* derived */ }
  get stuck() { return this.sub ? this.sub.stuck : []; } set stuck(v) { /* derived */ }
  get name() { return `${t('Pentathlon')} · ${this.sub.name}`; }
  startVisit(side) { this.vside = side; this.sub.startVisit(side); }
  afterThrow() { this.sub.afterThrow(); }
  visitOver() { return this.sub.visitOver(); }
  hit(h, side) { return this.sub.hit(h, side); }
  update(dt) { this.sub.update(dt); }
  settled() { return this.sub.settled(); }
  canSpecial() { return this.sub.canSpecial?.(); }
  toggleSpecial() { return this.sub.toggleSpecial?.(); }
  highlight() { return this.sub.highlight?.(); }
  chalk() { return this.sub.chalk?.(); }
  get balloons() { return this.sub.balloons; } get holes() { return this.sub.holes; } get cans() { return this.sub.cans; }
  get ducks() { return this.sub.ducks; } get segs() { return this.sub.segs; } get ang() { return this.sub.ang; } get dist() { return this.sub.dist; }
  aiAim(side, skill) { return this.sub.aiAim(side, skill); }
  finishVisit(side) {
    this.sub.finishVisit(side);
    if (this.sub.over) {
      const w = this.sub.win;
      this.totals[0] += this.sub.perf(0); this.totals[1] += this.sub.perf(1);
      if (w >= 0) this.medals[w]++;
      this.m.popupText(w === 0 ? `${t('ROUND TO YOU!')} 🥇 ${this.medals[0]}–${this.medals[1]}` : w === 1 ? `${t('MARSHAL TAKES IT')} 🥇 ${this.medals[0]}–${this.medals[1]}` : t('ROUND TIED'), 0, -0.4, w === 0 ? 'great' : 'bad', side);
      this.idx++;
      const left = this.plan.length - this.idx;
      if (this.idx >= this.plan.length || this.medals[0] > this.medals[1] + left || this.medals[1] > this.medals[0] + left) {
        this.over = true;
        this.win = this.medals[0] > this.medals[1] ? 0 : this.medals[1] > this.medals[0] ? 1 : (this.totals[0] >= this.totals[1] ? 0 : 1);
      } else { this.load(); this.m.onSubChange?.(); }
    }
  }
  hudScore(side) { return `🥇${this.medals[side]} · ${this.sub.hudScore(side)}`; }
  status() { return `${t('Event {n}/5', { n: this.idx + 1 })}: ${this.sub.name} · ${this.sub.status()}`; }
  perf(side) { return this.totals[side] + this.medals[side] * 300; }
  get score() { return this.sub ? this.sub.score : [0, 0]; } set score(v) { /* derived */ }
}

export function makeRule(level, m) {
  switch (level.mode) {
    case 'darts-countup': return new CountUp(level, m);
    case 'darts-clock': return new Clock(level, m);
    case 'darts-301': return new X01(level, m, 301);
    case 'darts-501': return new X01(level, m, 501);
    case 'darts-cricket': return new Cricket(level, m);
    case 'darts-shanghai': return new Shanghai(level, m);
    case 'axes-classic': case 'axes-killshot': return new Axes(level, m);
    case 'knives-bull': return new KnifeBull(level, m);
    case 'knives-balloons': return new Balloons(level, m);
    case 'knives-wheel': return new Wheel(level, m);
    case 'archery-target': return new Archery(level, m);
    case 'archery-gallery': return new Gallery(level, m);
    case 'balls-holes': return new Holes(level, m);
    case 'balls-cans': return new Cans(level, m);
    case 'pentathlon': return new Pentathlon(level, m);
    default: return new CountUp(level, m);
  }
}
