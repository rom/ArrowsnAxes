// Procedural, fully vector-drawn characters with a 2-bone skeleton,
// keyframed and procedural animation, facial expressions and props.
// Local space: facing +x, feet at y = 0, about 1000 units tall.
import { TAU, clamp, lerp, shade, rgba, rng, hashStr, ease } from '../core/util.js';
import { drawProjectile } from './props.js';

const LEN = { thigh: 232, shin: 226, ankle: 38, torso: 296, neck: 44, upper: 170, fore: 160, head: 86 };

export const NEUTRAL = {
  lean: 0.03, crouch: 0, hipF: 0.1, kneeF: 0.02, hipB: -0.07, kneeB: -0.03,
  shF: 0.06, elF: 0.22, shB: -0.08, elB: 0.06, head: 0, jump: 0, x: 0,
  handF: null, handB: null, item: 'none', itemB: 'none', itemAng: 0, draw: 0,
};

// --- poses per discipline -------------------------------------------------------
export const POSES = {
  idle: {},
  dart_aim: { shF: 1.32, elF: 2.92, lean: 0.06, hipF: 0.18, hipB: -0.12, head: 0.06 },
  dart_wind: { shF: 1.38, elF: 3.62, lean: 0.02, head: 0.05 },
  dart_release: { shF: 1.5, elF: 1.85, lean: 0.12 },
  dart_follow: { shF: 1.25, elF: 1.35, lean: 0.14 },
  knife_aim: { shF: 1.45, elF: 3.05, lean: 0.04, hipF: 0.22, hipB: -0.16, shB: 0.5, elB: 0.9 },
  knife_wind: { shF: 2.35, elF: 3.95, lean: -0.08, shB: 0.9, elB: 1.3, head: -0.05 },
  knife_release: { shF: 1.65, elF: 1.5, lean: 0.18, shB: 0.1, elB: 0.2 },
  knife_follow: { shF: 0.8, elF: 0.55, lean: 0.28, shB: -0.2, elB: -0.1 },
  axe_aim: { shF: 0.9, elF: 1.9, shB: 0.75, elB: 1.85, lean: 0.03, hipF: 0.2, hipB: -0.15 },
  axe_wind: { shF: 2.95, elF: 3.7, shB: 2.85, elB: 3.6, lean: -0.12, head: -0.08 },
  axe_release: { shF: 1.9, elF: 1.7, shB: 1.85, elB: 1.65, lean: 0.2 },
  axe_follow: { shF: 0.95, elF: 0.75, shB: 0.9, elB: 0.7, lean: 0.36, crouch: 0.15 },
  ball_aim: { shF: 0.55, elF: 2.2, lean: 0.03, hipF: 0.22, hipB: -0.15, shB: 0.4, elB: 0.7 },
  ball_wind: { shF: -1.25, elF: -2.3, lean: -0.1, shB: 1.4, elB: 1.5, head: -0.03 },
  ball_release: { shF: 1.9, elF: 1.85, lean: 0.22, shB: 0.3, elB: 0.2 },
  ball_follow: { shF: 0.55, elF: 0.4, lean: 0.32, shB: -0.3, elB: -0.2, crouch: 0.1 },
  bow_aim: { shB: 1.58, elB: 1.6, lean: 0.0, hipF: 0.2, hipB: -0.2, head: 0.04, draw: 0.05 },
  bow_draw: { shB: 1.6, elB: 1.6, lean: -0.02, hipF: 0.2, hipB: -0.2, head: 0.06, draw: 1 },
  bow_release: { shB: 1.58, elB: 1.58, lean: -0.02, hipF: 0.2, hipB: -0.2, draw: 0, recoil: 1 },
  cheer: { shF: 2.45, elF: 2.85, shB: 2.75, elB: 3.0, lean: -0.05, head: -0.15, jump: 1 },
  fist: { shF: 1.2, elF: 2.9, shB: 0.1, elB: 0.4, lean: 0.06, head: -0.08, crouch: 0.12 },
  clap: { shF: 1.1, elF: 1.75, shB: 1.0, elB: 1.65, lean: 0.05 },
  sad: { shF: -0.04, elF: 0.02, shB: -0.1, elB: -0.05, lean: 0.12, head: 0.32, crouch: 0.05 },
  point: { shF: 1.62, elF: 1.6, lean: 0.06, head: -0.05 },
  shrug: { shF: 0.5, elF: 2.1, shB: 0.35, elB: 1.9, head: 0.1 },
  hips: { shF: 0.5, elF: -0.45, shB: 0.45, elB: -0.5, lean: -0.02 },
  stomp: { hipF: 1.1, kneeF: 0.2, crouch: 0.2, shF: 2.6, elF: 3.4, shB: 2.4, elB: 3.2, lean: 0.1 },
  bow_rest: { shB: 0.35, elB: 0.5, shF: 0.08, elF: 0.2 },
};

function mergePose(a, b, t) {
  const o = { ...a };
  for (const k in b) {
    if (typeof b[k] === 'number' && typeof a[k] === 'number') o[k] = lerp(a[k], b[k], t);
    else if (t >= 0.5 || a[k] === undefined) o[k] = b[k];
  }
  return o;
}

// --- low level drawing ----------------------------------------------------------
function limb(g, x1, y1, x2, y2, w1, w2, col, outline) {
  const a = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(a), ny = Math.cos(a);
  g.beginPath();
  g.moveTo(x1 + nx * w1, y1 + ny * w1);
  g.lineTo(x2 + nx * w2, y2 + ny * w2);
  g.arc(x2, y2, w2, a + Math.PI / 2, a - Math.PI / 2, true);
  g.lineTo(x1 - nx * w1, y1 - ny * w1);
  g.arc(x1, y1, w1, a - Math.PI / 2, a + Math.PI / 2, true);
  g.closePath();
  const gr = g.createLinearGradient(x1 + nx * w1, y1 + ny * w1, x1 - nx * w1, y1 - ny * w1);
  gr.addColorStop(0, shade(col, -0.28)); gr.addColorStop(0.45, col); gr.addColorStop(0.8, shade(col, 0.12)); gr.addColorStop(1, shade(col, -0.15));
  g.fillStyle = gr; g.fill();
  if (outline) { g.strokeStyle = outline; g.lineWidth = 3; g.stroke(); }
}
function ik(sx, sy, tx, ty, l1, l2, bend) {
  let dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy);
  d = clamp(d, Math.abs(l1 - l2) + 1, l1 + l2 - 0.5);
  const a = Math.atan2(dy, dx);
  const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const b = a + bend * Math.acos(c);
  const ex = sx + Math.cos(b) * l1, ey = sy + Math.sin(b) * l1;
  const ha = Math.atan2(ty - ey, tx - ex);
  return [ex, ey, ex + Math.cos(ha) * l2, ey + Math.sin(ha) * l2];
}
const P = (x, y, a, l) => [x + Math.sin(a) * l, y + Math.cos(a) * l];

// --- the Actor ---------------------------------------------------------------------
export class Actor {
  constructor(spec) {
    this.spec = spec;
    this.x = 0; this.y = 0; this.scale = 0.5; this.facing = 1;
    this.pose = { ...NEUTRAL };
    this.anim = null; this.t = 0;
    this.base = 'idle';
    this.expr = spec.expr || 'neutral';
    this.exprT = 0;
    this.blink = 0; this.nextBlink = 2 + Math.random() * 3;
    this.talk = 0; this.look = 0;
    this.item = 'none'; this.itemB = 'none';
    this.walk = 0; this.walking = false;
    this.seed = hashStr(spec.id || spec.name || 'x');
    this.breath = Math.random() * 10;
    this.visible = true; this.alpha = 1;
    this.held = null; // { kind, ... } what is in hand
  }
  setBase(name) { this.base = name; }
  // play a sequence of [poseName|pose, duration, easing]
  play(seq, onDone) { this.anim = { seq, i: 0, t: 0, from: { ...this.pose }, onDone }; }
  isBusy() { return !!this.anim; }
  say(text, dur = 2) { this.talk = dur; this.lastLine = text; }
  setExpr(e, dur = 0) { this.expr = e; this.exprT = dur; }
  update(dt) {
    this.t += dt; this.breath += dt;
    if (this.exprT > 0) { this.exprT -= dt; if (this.exprT <= 0) this.expr = this.spec.expr || 'neutral'; }
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blink = 0.14; this.nextBlink = 2 + Math.random() * 4; }
    if (this.blink > 0) this.blink -= dt;
    if (this.talk > 0) this.talk -= dt;
    let target = { ...NEUTRAL, ...(POSES[this.base] || {}) };
    if (this.anim) {
      const a = this.anim, step = a.seq[a.i];
      const p = typeof step[0] === 'string' ? { ...NEUTRAL, ...POSES[step[0]] } : { ...NEUTRAL, ...step[0] };
      a.t += dt;
      const k = clamp(a.t / step[1], 0, 1), e = (step[2] || ease.inOut)(k);
      this.pose = mergePose(a.from, p, e);
      if (step[3] && !a.fired && k >= 1) { a.fired = true; }
      if (k >= 1) {
        if (step[3]) step[3]();
        a.i++; a.t = 0; a.from = { ...this.pose };
        if (a.i >= a.seq.length) { const cb = a.onDone; this.anim = null; if (cb) cb(); }
      }
    } else {
      // ease toward base pose
      this.pose = mergePose(this.pose, target, clamp(dt * 7, 0, 1));
    }
    if (this.drawOverride != null) this.pose.draw = this.drawOverride;
    if (this.walking) this.walk += dt * 7; else this.walk = 0;
  }

  // compute world joints in local space
  skeleton() {
    const s = this.spec, b = s.build || {}, h = b.height || 1, p = this.pose;
    const L = {}; for (const k in LEN) L[k] = LEN[k] * h;
    L.head = LEN.head * (b.head || 1);
    const br = Math.sin(this.breath * 1.6) * 0.012;
    let crouch = p.crouch || 0;
    const jump = (p.jump || 0) * Math.max(0, Math.sin(this.t * 7)) * 60;
    // walk cycle overrides legs
    let hipF = p.hipF, kneeF = p.kneeF, hipB = p.hipB, kneeB = p.kneeB, bob = 0;
    if (this.walking) {
      const w = this.walk;
      hipF = Math.sin(w) * 0.45; hipB = -Math.sin(w) * 0.45;
      kneeF = hipF - Math.max(0, Math.cos(w)) * 0.7; kneeB = hipB - Math.max(0, -Math.cos(w)) * 0.7;
      bob = Math.abs(Math.cos(w)) * 14;
    }
    const legLen = L.thigh + L.shin + L.ankle;
    const kneeBend = crouch * 0.9;
    const hipY = -(legLen * (1 - crouch * 0.18)) - jump + bob;
    const hip = [p.x || 0, hipY];
    const kF = P(hip[0] + 14, hip[1], hipF + kneeBend, L.thigh), aF = P(kF[0], kF[1], kneeF - kneeBend * 0.4, L.shin);
    const kB = P(hip[0] - 10, hip[1], hipB + kneeBend, L.thigh), aB = P(kB[0], kB[1], kneeB - kneeBend * 0.4, L.shin);
    // keep feet on the ground when standing
    const fy = (jump > 1) ? 0 : Math.max(aF[1], aB[1]) + L.ankle;
    const dy = (jump > 1 || this.walking) ? 0 : -fy;
    const sh = (pt) => [pt[0], pt[1] + dy];
    const H = sh(hip), KF = sh(kF), AF = sh(aF), KB = sh(kB), AB = sh(aB);
    const lean = p.lean + br * 0.5;
    const neck = [H[0] + Math.sin(lean) * L.torso, H[1] - Math.cos(lean) * L.torso * (1 + br)];
    const rot = (x, y) => [neck[0] + x * Math.cos(lean) - y * Math.sin(lean), neck[1] + x * Math.sin(lean) + y * Math.cos(lean)];
    const shoulderW = (b.shoulders || 1);
    const SF = rot(10 * shoulderW, 34), SB = rot(-22 * shoulderW, 28);
    let EF, HF, EB, HB;
    if (p.handF) { [EF[0], EF[1]] = [0, 0]; }
    const armF = (sx, sy, up, fo) => { const e = P(sx, sy, up, L.upper); const hnd = P(e[0], e[1], fo, L.fore); return [e, hnd]; };
    if (p.handF) { const r = ik(SF[0], SF[1], SF[0] + p.handF[0], SF[1] + p.handF[1], L.upper, L.fore, p.bendF || -1); EF = [r[0], r[1]]; HF = [r[2], r[3]]; }
    else [EF, HF] = armF(SF[0], SF[1], p.shF, p.elF);
    if (p.handB) { const r = ik(SB[0], SB[1], SB[0] + p.handB[0], SB[1] + p.handB[1], L.upper, L.fore, p.bendB || 1); EB = [r[0], r[1]]; HB = [r[2], r[3]]; }
    else [EB, HB] = armF(SB[0], SB[1], p.shB, p.elB);
    const headC = rot(14 + Math.sin(p.head) * 10, -L.neck - L.head * 0.92);
    return { H, KF, AF, KB, AB, neck, SF, SB, EF, HF, EB, HB, headC, lean, L, b, crouch };
  }

  // bow drawing: compute the draw hand from the bow hand
  applyBow(sk) {
    const p = this.pose;
    if (!(this.item === 'bow' || this.itemB === 'bow')) return;
    const d = clamp(p.draw || 0, 0, 1);
    // bow is held in the back hand (extended forward); the front hand draws the string to the cheek
    const grip = sk.HB;
    const anchor = [sk.headC[0] + 30, sk.headC[1] + sk.L.head * 0.75];
    const stringX = lerp(grip[0] - 26, anchor[0], d), stringY = lerp(grip[1], anchor[1], d);
    const r = ik(sk.SF[0], sk.SF[1], stringX, stringY, sk.L.upper, sk.L.fore, -1);
    sk.EF = [r[0], r[1]]; sk.HF = [r[2], r[3]];
    sk.draw = d; sk.grip = grip; sk.nock = [stringX, stringY];
  }

  draw(g, opts = {}) {
    if (!this.visible) return;
    const s = this.spec, sk = this.skeleton();
    this.applyBow(sk);
    this.lastSk = sk;
    g.save();
    g.globalAlpha = this.alpha;
    g.translate(this.x, this.y);
    g.scale(this.scale * this.facing, this.scale);
    if (!opts.noShadow) {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 260);
      gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.scale(1, 0.18); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 260, 0, TAU); g.fill(); g.restore();
    }
    const skin = s.skin, ol = rgba('#000000', 0.35);
    const top = s.top || {}, pants = s.pants || '#334', shoes = s.shoes || '#2a1a10';
    const girth = (s.build && s.build.girth) || 1;
    const sleeveCol = top.sleeve === 'none' ? skin : (top.color2 && top.kind === 'vest' ? top.shirt || '#ddd' : top.color);
    const longSleeve = !['tee', 'tank', 'corset'].includes(top.kind) || top.sleeve === 'long';
    const armW = 31 * Math.sqrt(girth) * (s.build?.arms || 1);

    // ---- back arm & item behind
    this.drawArm(g, sk.SB, sk.EB, sk.HB, armW * 0.95, skin, sleeveCol, longSleeve && top.kind !== 'tank', true, ol, s);
    if (this.itemB !== 'none') this.drawItem(g, this.itemB, sk.HB, sk.EB, sk, true);
    // ---- back leg and pelvis
    this.drawLeg(g, sk.H, sk.KB, sk.AB, pants, shoes, girth, true, ol, s);
    this.drawPelvis(g, sk, pants, girth);
    // ---- cape / long back hair
    if (s.cape) this.drawCape(g, sk, s.cape);
    // ---- torso
    this.drawTorso(g, sk, s, girth, ol);
    // ---- front leg
    this.drawLeg(g, sk.H, sk.KF, sk.AF, pants, shoes, girth, false, ol, s);
    if (s.skirt) this.drawSkirt(g, sk, s.skirt, girth);
    this.drawBelt(g, sk, s, girth);
    // ---- head
    this.drawHead(g, sk, s);
    // ---- front arm and item
    if (this.item === 'bow') this.drawItem(g, 'bowstring', sk.HF, sk.EF, sk, false);
    this.drawArm(g, sk.SF, sk.EF, sk.HF, armW, skin, sleeveCol, longSleeve && top.kind !== 'tank', false, ol, s);
    if (this.item !== 'none' && this.item !== 'bow') this.drawItem(g, this.item, sk.HF, sk.EF, sk, false);
    g.restore();
  }

  drawArm(g, S, E, Hd, w, skin, sleeve, long, back, ol, s) {
    const col = back ? shade(sleeve, -0.12) : sleeve, sk = back ? shade(skin, -0.12) : skin;
    // deltoid cap so the arm grows out of the shoulder
    const capCol = s.top?.kind === 'tank' ? sk : col;
    const cg = g.createRadialGradient(S[0] - w * 0.4, S[1] - w * 0.5, w * 0.2, S[0], S[1], w * 1.35);
    cg.addColorStop(0, shade(capCol, 0.15)); cg.addColorStop(1, shade(capCol, -0.25));
    g.fillStyle = cg; g.beginPath(); g.arc(S[0], S[1] + w * 0.1, w * 1.25, 0, TAU); g.fill();
    if (long) {
      limb(g, S[0], S[1], E[0], E[1], w * 1.12, w * 0.95, col, ol);
      limb(g, E[0], E[1], Hd[0], Hd[1], w * 0.92, w * 0.72, col, ol);
      // cuff
      const a = Math.atan2(Hd[1] - E[1], Hd[0] - E[0]);
      const cx = Hd[0] - Math.cos(a) * 18, cy = Hd[1] - Math.sin(a) * 18;
      g.save(); g.translate(cx, cy); g.rotate(a);
      g.fillStyle = shade(col, -0.2); g.fillRect(-8, -w * 0.78, 16, w * 1.56); g.restore();
      // elbow fold
      g.strokeStyle = rgba(shade(col, -0.5), 0.5); g.lineWidth = 3;
      g.beginPath(); g.arc(E[0], E[1], w * 0.6, a + 0.6, a + 1.6); g.stroke();
    } else {
      // short sleeve over upper arm
      const mx = lerp(S[0], E[0], 0.45), my = lerp(S[1], E[1], 0.45);
      limb(g, S[0], S[1], E[0], E[1], w * 0.95, w * 0.85, sk, ol);
      limb(g, E[0], E[1], Hd[0], Hd[1], w * 0.85, w * 0.66, sk, ol);
      if (s.top?.kind !== 'tank') limb(g, S[0], S[1], mx, my, w * 1.18, w * 1.08, col, ol);
      if (s.tattoo && !back) { g.fillStyle = rgba(s.tattoo, 0.55); g.beginPath(); g.ellipse(lerp(S[0], E[0], 0.7), lerp(S[1], E[1], 0.7), w * 0.45, w * 0.3, Math.atan2(E[1] - S[1], E[0] - S[0]), 0, TAU); g.fill(); }
      // muscle highlight
      g.strokeStyle = rgba('#ffffff', 0.12); g.lineWidth = 4;
      g.beginPath(); g.moveTo(lerp(E[0], Hd[0], 0.15), lerp(E[1], Hd[1], 0.15) - 6); g.lineTo(lerp(E[0], Hd[0], 0.7), lerp(E[1], Hd[1], 0.7) - 6); g.stroke();
    }
    if (s.gloves) this.drawHand(g, E, Hd, w, shade(s.gloves, back ? -0.15 : 0), ol);
    else this.drawHand(g, E, Hd, w, sk, ol);
  }
  drawHand(g, E, Hd, w, col, ol) {
    const a = Math.atan2(Hd[1] - E[1], Hd[0] - E[0]);
    g.save(); g.translate(Hd[0], Hd[1]); g.rotate(a);
    const gr = g.createRadialGradient(-4, -6, 2, 0, 0, w * 1.3);
    gr.addColorStop(0, shade(col, 0.15)); gr.addColorStop(1, shade(col, -0.2));
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(w * 0.45, 0, w * 0.95, w * 0.78, 0, 0, TAU); g.fill();
    g.strokeStyle = ol; g.lineWidth = 2.5; g.stroke();
    // knuckles
    g.strokeStyle = rgba(shade(col, -0.5), 0.6); g.lineWidth = 2;
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(w * 1.0, i * w * 0.38, w * 0.3, -0.9, 0.9); g.stroke(); }
    // thumb
    g.fillStyle = col; g.beginPath(); g.ellipse(w * 0.55, -w * 0.72, w * 0.42, w * 0.24, -0.5, 0, TAU); g.fill(); g.strokeStyle = ol; g.stroke();
    g.restore();
  }
  drawLeg(g, Hp, K, A, pants, shoes, girth, back, ol, s) {
    const col = back ? shade(pants, -0.15) : pants;
    const off = back ? -10 : 14;
    const hx = Hp[0] + off, hy = Hp[1];
    const w = 46 * Math.sqrt(girth) * (s.build?.legs || 1);
    if (s.skirt && s.skirt.long) { /* skirt hides thighs */ }
    limb(g, hx, hy, K[0], K[1], w, w * 0.8, col, ol);
    limb(g, K[0], K[1], A[0], A[1], w * 0.8, w * 0.6, s.socks && !s.skirt?.long ? s.socks : col, ol);
    // seam + knee crease
    g.strokeStyle = rgba(shade(col, -0.45), 0.55); g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(hx + 6, hy + 10); g.lineTo(K[0] + 6, K[1]); g.lineTo(A[0] + 5, A[1] - 10); g.stroke();
    g.strokeStyle = rgba('#000', 0.18); g.lineWidth = 3;
    g.beginPath(); g.arc(K[0], K[1], w * 0.55, -0.5, 0.6); g.stroke();
    // boot
    const bc = back ? shade(shoes, -0.15) : shoes;
    g.save(); g.translate(A[0], A[1]);
    const boot = s.bootStyle || 'boot';
    g.fillStyle = bc;
    g.beginPath();
    if (boot === 'sneaker') {
      g.moveTo(-w * 0.6, -18); g.quadraticCurveTo(-w * 0.7, 30, -w * 0.5, 34); g.lineTo(w * 2.3, 34); g.quadraticCurveTo(w * 2.4, 6, w * 1.4, 0); g.lineTo(w * 0.5, -22); g.closePath();
    } else {
      g.moveTo(-w * 0.7, -46); g.lineTo(-w * 0.72, 34); g.lineTo(w * 2.1, 36); g.quadraticCurveTo(w * 2.25, 10, w * 1.3, 2); g.lineTo(w * 0.7, -46); g.closePath();
    }
    const bg = g.createLinearGradient(0, -40, 0, 36); bg.addColorStop(0, shade(bc, 0.15)); bg.addColorStop(1, shade(bc, -0.3));
    g.fillStyle = bg; g.fill(); g.strokeStyle = ol; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = boot === 'sneaker' ? '#f2f2f2' : shade(bc, -0.55); g.fillRect(-w * 0.74, 28, w * 2.95, 10);
    g.fillStyle = rgba('#ffffff', 0.25); g.beginPath(); g.ellipse(w * 1.3, 10, w * 0.5, 6, -0.2, 0, TAU); g.fill();
    if (boot === 'boot') { g.strokeStyle = rgba('#000', 0.4); g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(w * 0.1, -36 + i * 12); g.lineTo(w * 0.6, -32 + i * 12); g.stroke(); } }
    g.restore();
  }
  drawPelvis(g, sk, pants, girth) {
    if (this.spec.skirt?.long) return;
    g.save(); g.translate(sk.H[0], sk.H[1]); g.rotate(sk.lean * 0.6);
    const W = 118 * girth;
    g.beginPath(); g.moveTo(-W * 0.5, -30); g.lineTo(W * 0.46, -34); g.quadraticCurveTo(W * 0.58, 30, W * 0.36, 78); g.lineTo(-W * 0.42, 74); g.quadraticCurveTo(-W * 0.6, 20, -W * 0.5, -30); g.closePath();
    const gr = g.createLinearGradient(-W * 0.6, 0, W * 0.6, 0); gr.addColorStop(0, shade(pants, -0.35)); gr.addColorStop(0.6, pants); gr.addColorStop(1, shade(pants, -0.15));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = rgba(shade(pants, -0.5), 0.6); g.lineWidth = 2.5; g.beginPath(); g.moveTo(W * 0.3, -20); g.quadraticCurveTo(W * 0.34, 30, W * 0.18, 64); g.stroke();
    g.restore();
  }
  drawCape(g, sk, cape) {
    const sway = Math.sin(this.t * 1.7) * 12;
    g.save();
    g.beginPath();
    g.moveTo(sk.SB[0] - 10, sk.SB[1] - 6);
    g.quadraticCurveTo(sk.H[0] - 130 + sway, sk.H[1] - 40, sk.H[0] - 150 + sway * 1.6, -40);
    g.lineTo(sk.H[0] - 10 + sway, -30);
    g.quadraticCurveTo(sk.H[0] + 20, sk.H[1], sk.SF[0], sk.SF[1]);
    g.closePath();
    const gr = g.createLinearGradient(sk.H[0] - 150, 0, sk.H[0], 0);
    gr.addColorStop(0, shade(cape, -0.5)); gr.addColorStop(1, shade(cape, 0.05));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = rgba('#000', 0.3); g.lineWidth = 3; g.stroke();
    g.strokeStyle = rgba(shade(cape, -0.6), 0.6); g.lineWidth = 4;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(sk.H[0] - 40 - i * 30, sk.H[1] - 150); g.quadraticCurveTo(sk.H[0] - 60 - i * 35 + sway, sk.H[1], sk.H[0] - 70 - i * 30 + sway * 1.3, -50); g.stroke(); }
    g.restore();
  }
  drawTorso(g, sk, s, girth, ol) {
    const top = s.top || { kind: 'tee', color: '#888' };
    const lean = sk.lean;
    const W = 122 * girth, belly = (s.build?.belly || 0) * 56, chest = (s.build?.chest || 0) * 26;
    const sw = (s.build?.shoulders || 1);
    g.save();
    g.translate(sk.H[0], sk.H[1]); g.rotate(lean);
    const T = sk.L.torso;
    // body path (local: hip at 0,0; neck at 0,-T)
    const path = () => {
      g.beginPath();
      g.moveTo(-W * 0.62 * sw, -T + 26);
      g.quadraticCurveTo(-W * 0.2, -T - 12, W * 0.38 * sw, -T + 18);     // shoulders
      g.quadraticCurveTo(W * 0.66 + chest, -T * 0.72, W * 0.6 + chest * 0.6, -T * 0.52); // chest
      g.quadraticCurveTo(W * 0.62 + belly, -T * 0.28, W * 0.52 + belly * 0.7, -T * 0.08); // belly
      g.quadraticCurveTo(W * 0.48, 22, W * 0.35, 34);
      g.lineTo(-W * 0.5, 34);
      g.quadraticCurveTo(-W * 0.62, -T * 0.2, -W * 0.56, -T * 0.45); // back
      g.quadraticCurveTo(-W * 0.66 * sw, -T * 0.8, -W * 0.62 * sw, -T + 26);
      g.closePath();
    };
    // shirt underneath for vests/jackets
    const baseCol = top.kind === 'vest' || top.kind === 'jacket' || top.kind === 'suit' || top.kind === 'apron' ? (top.shirt || '#e9e4d8') : top.color;
    path();
    const gr = g.createLinearGradient(-W, 0, W, 0);
    gr.addColorStop(0, shade(baseCol, -0.38)); gr.addColorStop(0.55, baseCol); gr.addColorStop(0.85, shade(baseCol, 0.12)); gr.addColorStop(1, shade(baseCol, -0.1));
    g.fillStyle = gr; g.fill();
    g.save(); path(); g.clip();
    // patterns
    if (top.pattern === 'plaid' && !['vest', 'jacket', 'suit'].includes(top.kind)) {
      g.globalAlpha = 0.45; g.strokeStyle = top.color2 || '#222'; g.lineWidth = 14;
      for (let x = -W * 1.5; x < W * 1.5; x += 46) { g.beginPath(); g.moveTo(x, -T - 20); g.lineTo(x, 50); g.stroke(); }
      for (let y = -T; y < 50; y += 46) { g.beginPath(); g.moveTo(-W * 2, y); g.lineTo(W * 2, y); g.stroke(); }
      g.globalAlpha = 0.25; g.lineWidth = 3; g.strokeStyle = '#fff';
      for (let x = -W * 1.5 + 23; x < W * 1.5; x += 46) { g.beginPath(); g.moveTo(x, -T - 20); g.lineTo(x, 50); g.stroke(); }
      g.globalAlpha = 1;
    } else if (top.pattern === 'stripes') {
      g.fillStyle = rgba(top.color2 || '#fff', 0.85);
      for (let y = -T; y < 50; y += 40) g.fillRect(-W * 2, y, W * 4, 18);
    } else if (top.pattern === 'dots') {
      g.fillStyle = rgba(top.color2 || '#fff', 0.85);
      for (let y = -T; y < 50; y += 34) for (let x = -W; x < W; x += 34) { g.beginPath(); g.arc(x + (y / 34 % 2) * 17, y, 6, 0, TAU); g.fill(); }
    }
    // jacket / vest overlay
    if (['vest', 'jacket', 'suit'].includes(top.kind)) {
      const jc = top.color;
      g.beginPath();
      g.moveTo(-W * 1.2, -T - 20); g.lineTo(W * 0.15, -T - 10);
      g.lineTo(W * 0.32, -T * 0.55); g.lineTo(W * 0.42, 40); g.lineTo(-W * 1.2, 40); g.closePath();
      const jg = g.createLinearGradient(-W, 0, W * 0.5, 0);
      jg.addColorStop(0, shade(jc, -0.4)); jg.addColorStop(0.7, jc); jg.addColorStop(1, shade(jc, 0.15));
      g.fillStyle = jg; g.fill();
      if (top.pattern === 'plaid') {
        g.save(); g.clip(); g.globalAlpha = 0.35; g.strokeStyle = top.color2 || '#222'; g.lineWidth = 10;
        for (let x = -W * 1.5; x < W; x += 36) { g.beginPath(); g.moveTo(x, -T - 20); g.lineTo(x, 50); g.stroke(); }
        for (let y = -T; y < 50; y += 36) { g.beginPath(); g.moveTo(-W * 2, y); g.lineTo(W * 2, y); g.stroke(); }
        g.restore();
      }
      // front edge of the open jacket at chest side
      g.beginPath(); g.moveTo(W * 0.7, -T + 10); g.lineTo(W * 0.48, -T * 0.6); g.lineTo(W * 0.62, 40); g.lineTo(W * 1.2, 40); g.lineTo(W * 1.2, -T); g.closePath();
      g.fillStyle = shade(jc, 0.05); g.fill();
      // lapels
      g.fillStyle = shade(jc, -0.25);
      g.beginPath(); g.moveTo(W * 0.15, -T - 8); g.lineTo(W * 0.4, -T * 0.62); g.lineTo(W * 0.05, -T * 0.78); g.closePath(); g.fill();
      if (top.kind === 'suit' && top.tie) {
        g.fillStyle = top.tie; g.beginPath(); g.moveTo(W * 0.38, -T + 6); g.lineTo(W * 0.48, -T * 0.5); g.lineTo(W * 0.42, -T * 0.42); g.lineTo(W * 0.34, -T * 0.5); g.closePath(); g.fill();
      }
      // buttons
      g.fillStyle = top.buttons || shade(jc, 0.5);
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(W * 0.52, -T * 0.5 + i * 52, 5.5, 0, TAU); g.fill(); }
    }
    if (top.kind === 'apron') {
      g.fillStyle = top.color; g.beginPath(); g.moveTo(-W * 0.1, -T * 0.6); g.lineTo(W * 0.62 + chest, -T * 0.6); g.lineTo(W * 0.62 + belly, 40); g.lineTo(-W * 0.2, 40); g.closePath(); g.fill();
      g.strokeStyle = shade(top.color, -0.4); g.lineWidth = 3; g.stroke();
      g.beginPath(); g.moveTo(W * 0.1, -T * 0.6); g.lineTo(W * 0.0, -T + 10); g.stroke();
    }
    if (top.kind === 'corset') {
      g.fillStyle = top.color2 || '#222';
      g.beginPath(); g.moveTo(-W, -T * 0.55); g.lineTo(W * 1.2, -T * 0.6); g.lineTo(W * 1.2, 40); g.lineTo(-W, 40); g.closePath(); g.fill();
      g.strokeStyle = top.trim || '#e6c25a'; g.lineWidth = 3;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(W * 0.35, -T * 0.5 + i * 30); g.lineTo(W * 0.55, -T * 0.45 + i * 30); g.stroke(); }
    }
    if (top.kind === 'armor') {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = shade(top.color, (i % 2) * 0.08 - 0.05);
        rrectPath(g, -W * 1.1, -T + 40 + i * 34, W * 2.4, 30, 8); g.fill();
        g.strokeStyle = rgba('#000', 0.35); g.lineWidth = 2; g.stroke();
        g.fillStyle = top.trim || '#c9a55a';
        for (let x = -W * 0.8; x < W; x += 40) { g.beginPath(); g.arc(x, -T + 55 + i * 34, 3.5, 0, TAU); g.fill(); }
      }
    }
    if (top.kind === 'fur') {
      // fur mantle across shoulders
      g.fillStyle = top.color2 || '#8a6a48';
      g.beginPath(); g.moveTo(-W * 1.2, -T - 30);
      for (let x = -W * 1.2; x <= W * 1.2; x += 18) g.lineTo(x, -T + 60 + Math.sin(x * 0.3) * 14 + (x % 36 ? 10 : 0));
      g.lineTo(W * 1.2, -T - 30); g.closePath(); g.fill();
      g.strokeStyle = rgba(shade(top.color2 || '#8a6a48', 0.4), 0.6); g.lineWidth = 2;
      for (let i = 0; i < 30; i++) { const x = -W + i * W / 15; g.beginPath(); g.moveTo(x, -T); g.lineTo(x + 6, -T + 50); g.stroke(); }
    }
    if (top.kind === 'hoodie') {
      g.strokeStyle = rgba('#000', 0.25); g.lineWidth = 3;
      g.beginPath(); g.moveTo(-W * 0.2, -T * 0.35); g.quadraticCurveTo(W * 0.25, -T * 0.25, W * 0.55, -T * 0.35); g.stroke(); // pocket
      g.strokeStyle = '#f0f0f0'; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.25, -T + 20); g.lineTo(W * 0.28, -T * 0.68); g.stroke();
    }
    if (top.logo) {
      g.fillStyle = rgba(top.logo, 0.9); g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
      g.fillText(top.logoText || '★', W * 0.18, -T * 0.55);
    }
    // cloth folds & shading
    g.strokeStyle = rgba('#000', 0.18); g.lineWidth = 4;
    g.beginPath(); g.moveTo(W * 0.1, -T * 0.3); g.quadraticCurveTo(W * 0.3, -T * 0.2, W * 0.45, -T * 0.28); g.stroke();
    g.beginPath(); g.moveTo(-W * 0.3, -T * 0.6); g.quadraticCurveTo(-W * 0.1, -T * 0.5, W * 0.05, -T * 0.58); g.stroke();
    const sh = g.createLinearGradient(0, -T, 0, 30); sh.addColorStop(0, 'rgba(255,255,255,0.08)'); sh.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = sh; g.fillRect(-W * 2, -T - 30, W * 4, T + 70);
    g.restore();
    g.save(); path(); g.clip(); g.strokeStyle = 'rgba(255,240,215,0.22)'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(W * 0.4 * sw, -T + 22); g.quadraticCurveTo(W * 0.66 + chest, -T * 0.72, W * 0.6 + chest * 0.6, -T * 0.5); g.stroke(); g.restore();
    path(); g.strokeStyle = ol; g.lineWidth = 3; g.stroke();
    // collar / neck opening
    g.fillStyle = shade(baseCol, -0.25);
    if (top.kind === 'tee' || top.kind === 'tank' || top.kind === 'hoodie') { g.beginPath(); g.ellipse(W * 0.1, -T + 10, 34, 13, 0.1, 0, TAU); g.fill(); }
    else if (top.collar !== false) {
      g.fillStyle = top.kind === 'flannel' ? shade(top.color, -0.15) : (top.shirt || '#eee');
      g.beginPath(); g.moveTo(-14, -T + 2); g.lineTo(W * 0.32, -T + 4); g.lineTo(W * 0.2, -T + 40); g.closePath(); g.fill();
      g.strokeStyle = rgba('#000', 0.3); g.lineWidth = 2; g.stroke();
    }
    if (top.kind === 'flannel') { g.fillStyle = '#eee'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(W * 0.42 + i * 3, -T * 0.8 + i * 55, 4.5, 0, TAU); g.fill(); } }
    if (s.necklace) { g.strokeStyle = s.necklace; g.lineWidth = 4; g.beginPath(); g.arc(W * 0.12, -T + 2, 40, 0.3, 2.6); g.stroke(); g.fillStyle = s.necklace; g.beginPath(); g.arc(W * 0.12 - 4, -T + 42, 8, 0, TAU); g.fill(); }
    if (s.scarf) {
      g.fillStyle = s.scarf; g.beginPath(); g.ellipse(W * 0.08, -T + 4, 52, 22, 0.1, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(W * 0.3, -T + 10); g.lineTo(W * 0.48, -T + 120 + Math.sin(this.t * 2) * 6); g.lineTo(W * 0.26, -T + 118); g.closePath(); g.fill();
      g.strokeStyle = rgba(shade(s.scarf, -0.5), 0.6); g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-30 + i * 22, -T - 10); g.lineTo(-24 + i * 22, -T + 22); g.stroke(); }
    }
    if (s.quiver) {
      g.save(); g.translate(-W * 0.5, -T * 0.55); g.rotate(-0.45);
      g.fillStyle = s.quiver; rrectPath(g, -24, -120, 48, 220, 14); g.fill(); g.strokeStyle = rgba('#000', 0.4); g.lineWidth = 3; g.stroke();
      for (let i = 0; i < 4; i++) { g.fillStyle = ['#d33', '#eee', '#d33', '#3a3'][i]; g.beginPath(); g.moveTo(-16 + i * 11, -120); g.lineTo(-20 + i * 11, -170); g.lineTo(-10 + i * 11, -165); g.closePath(); g.fill(); }
      g.restore();
    }
    g.restore();
  }
  drawSkirt(g, sk, skirt, girth) {
    g.save(); g.translate(sk.H[0], sk.H[1]); g.rotate(sk.lean * 0.5);
    const W = 104 * girth, len = skirt.long ? 400 : 190;
    const sw = Math.sin(this.t * 2.1) * 6;
    g.beginPath(); g.moveTo(-W * 0.55, -10); g.lineTo(W * 0.55, -10);
    g.quadraticCurveTo(W * 0.9 + sw, len * 0.6, W * 1.0 + sw, len);
    for (let i = 0; i <= 8; i++) g.lineTo(W * 1.0 - (i / 8) * W * 2.1 + sw, len + (i % 2 ? 14 : 0));
    g.quadraticCurveTo(-W * 0.9 + sw, len * 0.6, -W * 0.55, -10); g.closePath();
    const gr = g.createLinearGradient(-W, 0, W, 0); gr.addColorStop(0, shade(skirt.color, -0.35)); gr.addColorStop(0.6, skirt.color); gr.addColorStop(1, shade(skirt.color, -0.1));
    g.fillStyle = gr; g.fill(); g.strokeStyle = rgba('#000', 0.35); g.lineWidth = 3; g.stroke();
    g.strokeStyle = rgba(shade(skirt.color, -0.5), 0.5);
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * W * 0.2, 0); g.lineTo(i * W * 0.42 + sw, len); g.stroke(); }
    g.restore();
  }
  drawBelt(g, sk, s, girth) {
    if (s.skirt) return;
    g.save(); g.translate(sk.H[0], sk.H[1]); g.rotate(sk.lean);
    const W = 122 * girth, belly = (s.build?.belly || 0) * 34;
    g.fillStyle = s.belt || '#3a2616';
    g.beginPath(); g.moveTo(-W * 0.52, -6); g.lineTo(W * 0.5 + belly, -14); g.lineTo(W * 0.52 + belly, 14); g.lineTo(-W * 0.52, 18); g.closePath(); g.fill();
    g.fillStyle = s.buckle || '#d8b15a'; rrectPath(g, W * 0.22 + belly * 0.6, -14, 30, 28, 5); g.fill();
    g.fillStyle = s.belt || '#3a2616'; rrectPath(g, W * 0.22 + belly * 0.6 + 7, -7, 16, 14, 3); g.fill();
    g.restore();
  }

  drawHead(g, sk, s) {
    const [hx, hy] = sk.headC, r = sk.L.head;
    const p = this.pose;
    g.save();
    g.translate(hx, hy); g.rotate(p.head * 0.6 + sk.lean * 0.3);
    // neck
    const ng = g.createLinearGradient(0, r * 0.5, 0, r * 1.4); ng.addColorStop(0, shade(s.skin, -0.42)); ng.addColorStop(0.5, shade(s.skin, -0.18)); ng.addColorStop(1, shade(s.skin, -0.08));
    g.fillStyle = ng;
    g.beginPath(); g.moveTo(-r * 0.3, r * 0.45); g.quadraticCurveTo(-r * 0.22, r * 0.95, -r * 0.4, r * 1.4); g.lineTo(r * 0.36, r * 1.4); g.quadraticCurveTo(r * 0.2, r * 0.95, r * 0.26, r * 0.62); g.closePath(); g.fill();
    g.strokeStyle = rgba(shade(s.skin, -0.5), 0.35); g.lineWidth = 2.5; g.beginPath(); g.moveTo(r * 0.18, r * 0.8); g.quadraticCurveTo(r * 0.12, r * 1.05, r * 0.2, r * 1.3); g.stroke();
    g.fillStyle = rgba('#000', 0.2); g.beginPath(); g.ellipse(0, r * 0.82, r * 0.42, r * 0.16, 0, 0, TAU); g.fill();
    // back hair (long)
    drawHairBack(g, s, r, this.t);
    // head shape
    const face = () => {
      g.beginPath();
      g.moveTo(-r * 0.05, -r * 1.02);
      g.bezierCurveTo(-r * 0.75, -r * 1.0, -r * 1.02, -r * 0.45, -r * 0.92, r * 0.1);
      g.bezierCurveTo(-r * 0.86, r * 0.5, -r * 0.62, r * 0.78, -r * 0.3, r * 0.92);
      g.bezierCurveTo(-r * 0.05, r * (1.05 + (s.jaw || 0) * 0.1), r * 0.38, r * 1.08, r * 0.55, r * 0.98);
      g.bezierCurveTo(r * 0.7, r * 0.9, r * 0.74, r * 0.72, r * 0.76, r * 0.6);
      g.lineTo(r * 0.8, r * 0.42);
      g.bezierCurveTo(r * 0.98, r * 0.36, r * 1.04, r * 0.3, r * 1.02, r * 0.24); // nose tip region
      g.lineTo(r * 0.86, -r * 0.08);
      g.bezierCurveTo(r * 0.86, -r * 0.3, r * 0.84, -r * 0.5, r * 0.75, -r * 0.62);
      g.bezierCurveTo(r * 0.6, -r * 0.95, r * 0.3, -r * 1.04, -r * 0.05, -r * 1.02);
      g.closePath();
    };
    face();
    const sg = g.createRadialGradient(r * 0.35, -r * 0.25, r * 0.1, r * 0.1, r * 0.1, r * 1.25);
    sg.addColorStop(0, shade(s.skin, 0.12)); sg.addColorStop(0.55, s.skin); sg.addColorStop(1, shade(s.skin, -0.3));
    g.fillStyle = sg; g.fill();
    g.save(); face(); g.clip();
    // jaw shadow / back of head shading
    g.fillStyle = rgba(shade(s.skin, -0.5), 0.28); g.beginPath(); g.ellipse(-r * 0.55, r * 0.2, r * 0.45, r * 0.9, 0.2, 0, TAU); g.fill();
    // cheek blush
    g.fillStyle = rgba('#e0605a', s.blush ?? 0.16); g.beginPath(); g.ellipse(r * 0.42, r * 0.35, r * 0.2, r * 0.13, 0, 0, TAU); g.fill();
    // stubble / beard shadow
    if (s.beard === 'stubble' || s.beard === 'full' || s.beard === 'viking' || s.beard === 'goatee') {
      const rr = rng(this.seed);
      g.fillStyle = rgba(shade(s.hairColor || '#333', -0.2), s.beard === 'stubble' ? 0.35 : 0.25);
      for (let i = 0; i < 260; i++) { const a = rr() * Math.PI * 0.95 + 0.1, d = r * (0.62 + rr() * 0.42); const x = Math.cos(a) * d * 0.9 + r * 0.12, y = Math.sin(a) * d * 0.95 + r * 0.1; if (y > r * 0.3) g.fillRect(x, y, 2.2, 2.2); }
    }
    if (s.freckles) { const rr = rng(this.seed + 3); g.fillStyle = rgba('#8a4a2a', 0.45); for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(r * (0.3 + rr() * 0.45), r * (0.12 + rr() * 0.25), 2, 0, TAU); g.fill(); } }
    if (s.scar) { g.strokeStyle = rgba('#7a2a2a', 0.65); g.lineWidth = 4; g.beginPath(); g.moveTo(r * 0.25, -r * 0.32); g.lineTo(r * 0.5, r * 0.25); g.stroke(); g.lineWidth = 2; for (let i = 0; i < 4; i++) { const t = i / 3; g.beginPath(); g.moveTo(r * (0.27 + t * 0.22) - 7, -r * 0.3 + t * r * 0.55); g.lineTo(r * (0.27 + t * 0.22) + 7, -r * 0.3 + t * r * 0.55 - 3); g.stroke(); } }
    if (s.facePaint) { g.fillStyle = rgba(s.facePaint, 0.7); g.fillRect(r * 0.1, -r * 0.08, r * 1.0, r * 0.12); }
    g.restore();
    face(); g.strokeStyle = rgba('#000', 0.38); g.lineWidth = 3; g.stroke();
    // ear
    g.save(); g.translate(-r * 0.22, r * 0.12);
    g.fillStyle = shade(s.skin, -0.05); g.beginPath(); g.ellipse(0, 0, r * 0.17, r * 0.27, 0.15, 0, TAU); g.fill();
    g.strokeStyle = rgba('#000', 0.3); g.lineWidth = 2.5; g.stroke();
    g.strokeStyle = rgba(shade(s.skin, -0.45), 0.7); g.lineWidth = 3; g.beginPath(); g.arc(r * 0.02, -r * 0.02, r * 0.09, -1.8, 1.4); g.stroke();
    if (s.earring) { g.fillStyle = s.earring; g.beginPath(); g.arc(r * 0.02, r * 0.3, 6, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(r * 0.0, r * 0.27, 2, 2); }
    g.restore();
    this.drawFace(g, s, r);
    drawFacialHair(g, s, r, this.talk > 0 ? Math.abs(Math.sin(this.t * 18)) : 0);
    drawHairFront(g, s, r, this.t);
    drawHat(g, s, r, this.t);
    // eyewear
    if (s.glasses) {
      g.strokeStyle = s.glasses; g.lineWidth = 4;
      g.beginPath(); g.ellipse(r * 0.38, -r * 0.02, r * 0.2, r * 0.16, 0, 0, TAU); g.stroke();
      g.beginPath(); g.ellipse(r * 0.8, -r * 0.03, r * 0.09, r * 0.15, 0, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(r * 0.58, -r * 0.05); g.lineTo(r * 0.71, -r * 0.05); g.moveTo(r * 0.18, -r * 0.04); g.lineTo(-r * 0.22, -r * 0.02); g.stroke();
      g.fillStyle = rgba('#bfe6ff', 0.18); g.beginPath(); g.ellipse(r * 0.38, -r * 0.02, r * 0.19, r * 0.15, 0, 0, TAU); g.fill();
    }
    if (s.eyepatch) {
      g.strokeStyle = '#111'; g.lineWidth = 5; g.beginPath(); g.moveTo(-r * 0.85, -r * 0.4); g.lineTo(r * 0.85, r * 0.05); g.stroke();
      g.fillStyle = '#151515'; g.beginPath(); g.ellipse(r * 0.38, -r * 0.0, r * 0.2, r * 0.17, 0.1, 0, TAU); g.fill();
    }
    if (s.monocle) { g.strokeStyle = '#d8b15a'; g.lineWidth = 4; g.beginPath(); g.arc(r * 0.38, -r * 0.02, r * 0.19, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(r * 0.38, r * 0.17); g.quadraticCurveTo(r * 0.2, r * 0.8, r * 0.1, r * 1.3); g.stroke(); }
    g.restore();
  }

  drawFace(g, s, r) {
    const ex = this.expr;
    const blink = this.blink > 0 || ex === 'happy' && Math.sin(this.t * 0.7) > 0.98;
    const lid = blink ? 1 : ({ squint: 0.45, angry: 0.3, sad: 0.25, smug: 0.4, focus: 0.35, happy: 0.15, shock: -0.15 }[ex] ?? 0.08);
    const look = clamp(this.look, -1, 1) * r * 0.035;
    const eyeCol = s.eyes || '#4a6a3a';
    // near eye and far eye
    const eye = (cx, cy, w, h, isFar) => {
      if (s.eyepatch && !isFar) return;
      g.save(); g.translate(cx, cy);
      // socket shadow
      g.fillStyle = rgba(shade(s.skin, -0.5), 0.22); g.beginPath(); g.ellipse(0, -h * 0.2, w * 1.25, h * 1.25, 0, 0, TAU); g.fill();
      if (s.eyeshadow) { g.fillStyle = rgba(s.eyeshadow, 0.55); g.beginPath(); g.ellipse(0, -h * 0.55, w * 1.15, h * 0.8, 0, Math.PI, TAU); g.fill(); }
      g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, TAU); g.fillStyle = '#fbf7f0'; g.fill();
      g.save(); g.clip();
      const ir = h * 0.95;
      const ig = g.createRadialGradient(look + w * 0.2, -ir * 0.2, 1, look + w * 0.2, 0, ir);
      ig.addColorStop(0, shade(eyeCol, 0.35)); ig.addColorStop(0.7, eyeCol); ig.addColorStop(1, shade(eyeCol, -0.5));
      g.fillStyle = ig; g.beginPath(); g.arc(look + w * 0.25, 0, ir, 0, TAU); g.fill();
      g.fillStyle = '#0b0b0b'; g.beginPath(); g.arc(look + w * 0.25, 0, ir * (ex === 'shock' ? 0.35 : 0.5), 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(look + w * 0.1, -ir * 0.35, ir * 0.22, 0, TAU); g.fill();
      g.fillStyle = rgba('#fff', 0.5); g.beginPath(); g.arc(look + w * 0.42, ir * 0.3, ir * 0.1, 0, TAU); g.fill();
      // eyelid
      if (lid > 0) { g.fillStyle = shade(s.skin, -0.08); g.fillRect(-w * 1.2, -h * 1.2, w * 2.4, h * 2.2 * lid); }
      g.restore();
      // lid line and lashes
      g.strokeStyle = '#2a1a14'; g.lineWidth = isFar ? 3 : 4;
      const ly = -h + h * 2 * Math.max(0, lid);
      g.beginPath(); g.ellipse(0, 0, w * 1.02, h * 1.02, 0, Math.PI * 1.08, Math.PI * 1.95); g.stroke();
      if (lid > 0) { g.beginPath(); g.moveTo(-w, ly); g.lineTo(w, ly); g.stroke(); }
      if (s.lashes) { g.lineWidth = 2.5; for (let i = 0; i < 3; i++) { const a = Math.PI * (1.6 + i * 0.13); g.beginPath(); g.moveTo(Math.cos(a) * w, Math.sin(a) * h + Math.max(0, lid) * h); g.lineTo(Math.cos(a) * w * 1.35 + 4, Math.sin(a) * h * 1.6 + Math.max(0, lid) * h); g.stroke(); } }
      g.strokeStyle = rgba('#000', 0.15); g.lineWidth = 2; g.beginPath(); g.ellipse(0, h * 0.2, w * 0.9, h * 1.0, 0, 0.2, Math.PI - 0.2); g.stroke();
      g.restore();
    };
    eye(r * 0.38, -r * 0.02, r * 0.16, r * 0.105, false);
    eye(r * 0.79, -r * 0.03, r * 0.075, r * 0.1, true);
    // eyebrows
    const browA = { angry: 0.35, focus: 0.18, sad: -0.3, shock: -0.15, happy: -0.08, smug: 0.1, squint: 0.15 }[ex] || 0;
    const browY = ex === 'shock' ? -r * 0.32 : -r * 0.24;
    g.strokeStyle = shade(s.browColor || s.hairColor || '#3a2a1a', -0.1); g.lineCap = 'round';
    g.lineWidth = r * 0.075 * (s.bushyBrows ? 1.5 : 1);
    g.beginPath(); g.moveTo(r * 0.2, browY - browA * r * 0.12); g.quadraticCurveTo(r * 0.36, browY - r * 0.08, r * 0.56, browY + browA * r * 0.14); g.stroke();
    g.lineWidth = r * 0.06 * (s.bushyBrows ? 1.5 : 1);
    g.beginPath(); g.moveTo(r * 0.7, browY + browA * r * 0.12); g.quadraticCurveTo(r * 0.8, browY - r * 0.07, r * 0.88, browY - browA * r * 0.06); g.stroke();
    g.lineCap = 'butt';
    // nose (profile line + nostril)
    g.strokeStyle = rgba(shade(s.skin, -0.5), 0.6); g.lineWidth = 3;
    g.beginPath(); g.moveTo(r * 0.72, r * 0.02); g.quadraticCurveTo(r * 0.78, r * 0.22, r * 0.72, r * 0.34); g.stroke();
    g.fillStyle = rgba(shade(s.skin, -0.55), 0.55); g.beginPath(); g.ellipse(r * 0.82, r * 0.33, r * 0.06, r * 0.03, 0.2, 0, TAU); g.fill();
    g.fillStyle = rgba('#fff', 0.25); g.beginPath(); g.ellipse(r * 0.94, r * 0.18, r * 0.04, r * 0.07, 0.3, 0, TAU); g.fill();
    // mouth
    const talk = this.talk > 0 ? Math.abs(Math.sin(this.t * 17)) : 0;
    const mx = r * 0.58, my = r * 0.6;
    const lip = s.lips || shade(s.skin, -0.32);
    g.save(); g.translate(mx, my);
    g.lineCap = 'round';
    const open = Math.max(talk * 0.5, { shock: 0.7, cheer: 0.6, happy: 0.2, grin: 0.25 }[ex] || 0);
    if (open > 0.05) {
      g.fillStyle = '#4a1414';
      g.beginPath(); g.ellipse(0, r * 0.02, r * 0.2, r * 0.05 + open * r * 0.18, 0, 0, TAU); g.fill();
      g.fillStyle = '#f4f1ea'; g.fillRect(-r * 0.17, -r * 0.03, r * 0.34, r * 0.06);
      g.fillStyle = '#c0504f'; g.beginPath(); g.ellipse(0, r * 0.02 + open * r * 0.12, r * 0.1, r * 0.04, 0, 0, TAU); g.fill();
      g.strokeStyle = lip; g.lineWidth = 4; g.beginPath(); g.ellipse(0, r * 0.02, r * 0.2, r * 0.05 + open * r * 0.18, 0, 0, TAU); g.stroke();
    } else {
      const curve = { happy: 0.12, smug: 0.07, grin: 0.14, sad: -0.08, angry: -0.05, focus: 0, neutral: 0.03, squint: 0.02 }[ex] ?? 0.03;
      g.strokeStyle = shade(lip, -0.3); g.lineWidth = 4.5;
      g.beginPath(); g.moveTo(-r * 0.2, -curve * r * 0.4); g.quadraticCurveTo(0, curve * r * 0.9, r * 0.17, -curve * r * 0.2 - (ex === 'smug' ? r * 0.06 : 0)); g.stroke();
      if (s.lips) { g.fillStyle = s.lips; g.beginPath(); g.ellipse(-r * 0.01, r * 0.035, r * 0.15, r * 0.035, 0, 0, Math.PI); g.fill(); }
      g.strokeStyle = rgba('#000', 0.15); g.lineWidth = 2; g.beginPath(); g.moveTo(-r * 0.06, r * 0.12); g.quadraticCurveTo(0, r * 0.15, r * 0.08, r * 0.12); g.stroke();
    }
    g.restore();
  }

  drawItem(g, kind, Hd, E, sk, back) {
    const a = Math.atan2(Hd[1] - E[1], Hd[0] - E[0]);
    g.save();
    if (kind === 'bow' || kind === 'bowstring') {
      const gx = sk.grip ? sk.grip[0] : Hd[0], gy = sk.grip ? sk.grip[1] : Hd[1];
      const d = sk.draw || 0, len = 300;
      const top = [gx - 10 - d * 34, gy - len / 2], bot = [gx - 10 - d * 34, gy + len / 2];
      if (kind === 'bow') {
        g.strokeStyle = '#5a3418'; g.lineWidth = 14; g.lineCap = 'round';
        g.beginPath(); g.moveTo(top[0], top[1]); g.bezierCurveTo(gx + 70 - d * 10, gy - len * 0.35, gx + 70 - d * 10, gy + len * 0.35, bot[0], bot[1]); g.stroke();
        g.strokeStyle = '#a8703a'; g.lineWidth = 6;
        g.beginPath(); g.moveTo(top[0], top[1]); g.bezierCurveTo(gx + 68 - d * 10, gy - len * 0.35, gx + 68 - d * 10, gy + len * 0.35, bot[0], bot[1]); g.stroke();
        g.fillStyle = '#2b1a0c'; rrectPath(g, gx + 26, gy - 26, 26, 52, 8); g.fill();
      } else {
        const n = sk.nock || [gx - 26, gy];
        g.strokeStyle = 'rgba(240,240,230,0.9)'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(n[0], n[1]); g.lineTo(bot[0], bot[1]); g.stroke();
        if (this.held && this.held.arrow !== false && this.pose.draw > 0.02) {
          g.save(); g.translate(n[0], n[1]); g.rotate(Math.atan2(gy - n[1], gx + 60 - n[0]));
          drawProjectile(g, 'arrow', 0, 0, 0, 1, { length: 360 + 0, nockAtOrigin: true, ...(this.held || {}) });
          g.restore();
        }
      }
      g.restore(); return;
    }
    g.translate(Hd[0], Hd[1]); g.rotate(a);
    const o = this.held || {};
    if (kind === 'dart') { g.rotate(-a - 0.12); drawProjectile(g, 'dart', 10, -14, 0, 1, { size: 1.6, ...o }); }
    else if (kind === 'knife') { g.rotate(-a - 0.5); drawProjectile(g, 'knife', 34, -10, 0, 1, { size: 1.3, ...o }); }
    else if (kind === 'axe') { g.rotate(-Math.PI / 2 + 0.2); drawProjectile(g, 'axe', 20, -40, 0, 1, { size: 1.25, ...o }); }
    else if (kind === 'ball') { drawProjectile(g, 'ball', 26, 0, 0, 1, { size: 1.4, ...o }); }
    else if (kind === 'mug') { g.rotate(-a); drawMug(g); }
    g.restore();
  }
}

function rrectPath(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function drawMug(g) {
  g.fillStyle = 'rgba(230,200,120,0.9)'; rrectPath(g, -10, -60, 60, 80, 8); g.fill();
  g.fillStyle = '#fff8e8'; g.beginPath(); g.ellipse(20, -60, 34, 12, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3; g.beginPath(); g.arc(56, -20, 18, -1.2, 1.2); g.stroke();
}

// --- hair ------------------------------------------------------------------------------
function strands(g, col, pts, n, seed, len = 1) {
  const r = rng(seed);
  g.strokeStyle = rgba(shade(col, -0.45), 0.55); g.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const [x, y, dx, dy] = pts(r());
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.5 + (r() - 0.5) * 10, y + dy * 0.5, x + dx * len, y + dy * len); g.stroke();
  }
  g.strokeStyle = rgba(shade(col, 0.5), 0.35); g.lineWidth = 1.5;
  for (let i = 0; i < n / 3; i++) {
    const [x, y, dx, dy] = pts(r());
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.5, y + dy * 0.5, x + dx * 0.8, y + dy * 0.8); g.stroke();
  }
}
function hairFill(g, col, x0, y0, x1, y1) {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  gr.addColorStop(0, shade(col, 0.25)); gr.addColorStop(0.5, col); gr.addColorStop(1, shade(col, -0.35));
  return gr;
}
function drawHairBack(g, s, r, t) {
  const st = s.hair, col = s.hairColor || '#3a2a1a';
  if (st === 'long' || st === 'wavy' || st === 'braids') {
    g.fillStyle = hairFill(g, col, 0, -r, 0, r * 2.4);
    const sway = Math.sin(t * 1.4) * 6;
    g.beginPath(); g.moveTo(-r * 0.2, -r * 1.0);
    g.bezierCurveTo(-r * 1.2, -r * 0.9, -r * 1.25, r * 0.6, -r * 1.05 + sway, r * (st === 'wavy' ? 2.0 : 2.3));
    g.lineTo(-r * 0.15 + sway, r * 2.2); g.bezierCurveTo(-r * 0.2, r * 1.2, -r * 0.1, r * 0.5, -r * 0.05, 0); g.closePath(); g.fill();
    strands(g, col, (u) => [-r * (0.3 + u * 0.8), -r * 0.6 + u * 40, -10 + sway, r * 2.4], 26, 7);
    if (st === 'braids') {
      for (let k = 0; k < 2; k++) {
        const bx = -r * (0.5 + k * 0.35) + sway;
        for (let i = 0; i < 9; i++) { g.fillStyle = shade(col, i % 2 ? -0.15 : 0.1); g.beginPath(); g.ellipse(bx + Math.sin(i) * 4, r * (0.8 + i * 0.22), r * 0.14, r * 0.12, 0.4 * (i % 2 ? 1 : -1), 0, TAU); g.fill(); }
        g.fillStyle = s.ribbon || '#c33'; g.beginPath(); g.arc(bx, r * 2.8, r * 0.08, 0, TAU); g.fill();
      }
    }
  }
  if (st === 'ponytail') {
    const sway = Math.sin(t * 2) * 10;
    g.fillStyle = hairFill(g, col, -r, -r, -r * 2, r);
    g.beginPath(); g.moveTo(-r * 0.7, -r * 0.5); g.bezierCurveTo(-r * 1.6 + sway, -r * 0.4, -r * 1.5 + sway, r * 1.1, -r * 1.1 + sway * 1.5, r * 1.6);
    g.bezierCurveTo(-r * 1.0, r * 0.8, -r * 1.0, 0, -r * 0.75, -r * 0.15); g.closePath(); g.fill();
    strands(g, col, (u) => [-r * (0.9 + u * 0.3), -r * 0.4, -r * 0.4 + sway, r * 1.8], 14, 9);
    g.fillStyle = s.ribbon || '#d33'; g.beginPath(); g.ellipse(-r * 0.82, -r * 0.4, r * 0.1, r * 0.14, 0.5, 0, TAU); g.fill();
  }
  if (st === 'bun') {
    g.fillStyle = hairFill(g, col, -r, -r * 1.4, -r * 0.4, -r * 0.6);
    g.beginPath(); g.arc(-r * 0.55, -r * 0.95, r * 0.36, 0, TAU); g.fill();
    strands(g, col, (u) => { const a = u * TAU; return [-r * 0.55 + Math.cos(a) * r * 0.1, -r * 0.95 + Math.sin(a) * r * 0.1, Math.cos(a) * r * 0.26, Math.sin(a) * r * 0.26]; }, 18, 11);
  }
}
function drawHairFront(g, s, r, t) {
  const st = s.hair, col = s.hairColor || '#3a2a1a';
  if (!st || st === 'bald') {
    g.fillStyle = rgba('#fff', 0.18); g.beginPath(); g.ellipse(r * 0.05, -r * 0.75, r * 0.4, r * 0.15, -0.2, 0, TAU); g.fill();
    if (st === 'bald' && s.hairColor) { g.fillStyle = rgba(col, 0.35); g.beginPath(); g.ellipse(-r * 0.6, r * 0.0, r * 0.3, r * 0.35, 0, 0, TAU); g.fill(); }
    return;
  }
  g.fillStyle = hairFill(g, col, r * 0.4, -r * 1.2, -r * 0.6, r * 0.2);
  g.beginPath();
  switch (st) {
    case 'short': case 'buzz':
      g.moveTo(-r * 0.92, r * 0.1); g.bezierCurveTo(-r * 1.05, -r * 0.8, -r * 0.4, -r * 1.12, r * 0.25, -r * 1.06);
      g.bezierCurveTo(r * 0.7, -r * 0.98, r * 0.82, -r * 0.7, r * 0.8, -r * 0.5); g.quadraticCurveTo(r * 0.5, -r * 0.72, r * 0.1, -r * 0.66);
      g.quadraticCurveTo(-r * 0.2, -r * 0.4, -r * 0.42, -r * 0.1); g.quadraticCurveTo(-r * 0.55, r * 0.15, -r * 0.92, r * 0.1); break;
    case 'quiff': case 'slick':
      g.moveTo(-r * 0.92, r * 0.1); g.bezierCurveTo(-r * 1.05, -r * 0.9, -r * 0.3, -r * 1.3, r * 0.45, -r * 1.28);
      g.bezierCurveTo(r * 1.02, -r * 1.25, r * 1.05, -r * 0.85, r * 0.78, -r * 0.6); g.quadraticCurveTo(r * 0.4, -r * 0.76, r * 0.05, -r * 0.66);
      g.quadraticCurveTo(-r * 0.25, -r * 0.4, -r * 0.42, -r * 0.08); g.quadraticCurveTo(-r * 0.6, r * 0.15, -r * 0.92, r * 0.1); break;
    case 'mohawk':
      g.moveTo(-r * 0.7, -r * 0.6); for (let i = 0; i <= 6; i++) { const a = Math.PI * (1.15 + i * 0.12); g.lineTo(Math.cos(a) * r * 1.55 + r * 0.1, Math.sin(a) * r * 1.55); g.lineTo(Math.cos(a + 0.06) * r * 0.95 + r * 0.1, Math.sin(a + 0.06) * r * 0.95); }
      g.lineTo(r * 0.6, -r * 0.7); break;
    case 'curly': case 'afro': {
      const big = st === 'afro' ? 1.35 : 1.08;
      g.moveTo(-r * 0.9, r * 0.2);
      for (let i = 0; i <= 14; i++) { const a = Math.PI * (0.95 + i * 0.075); const rr = r * big * (1 + (i % 2) * 0.07); g.quadraticCurveTo(Math.cos(a - 0.04) * rr * 1.15, Math.sin(a - 0.04) * rr * 1.15 - r * 0.05, Math.cos(a) * rr, Math.sin(a) * rr - r * 0.05); }
      g.quadraticCurveTo(r * 0.55, -r * 0.62, r * 0.1, -r * 0.6); g.quadraticCurveTo(-r * 0.3, -r * 0.3, -r * 0.45, r * 0.0); g.closePath(); break;
    }
    case 'bob': case 'long': case 'wavy': case 'braids': case 'ponytail': case 'bun':
      g.moveTo(-r * 0.95, r * (st === 'bob' ? 0.75 : 0.3)); g.bezierCurveTo(-r * 1.12, -r * 0.9, -r * 0.3, -r * 1.2, r * 0.35, -r * 1.12);
      g.bezierCurveTo(r * 0.9, -r * 1.02, r * 0.98, -r * 0.6, r * 0.88, -r * 0.35);
      g.quadraticCurveTo(r * 0.6, -r * 0.7, r * 0.15, -r * 0.62); g.quadraticCurveTo(-r * 0.2, -r * 0.5, -r * 0.3, -r * 0.1);
      g.quadraticCurveTo(-r * 0.35, r * 0.5, -r * 0.55, r * (st === 'bob' ? 0.8 : 0.4)); g.closePath(); break;
    default:
      g.moveTo(-r * 0.9, 0); g.bezierCurveTo(-r, -r, r * 0.6, -r * 1.2, r * 0.8, -r * 0.5); g.quadraticCurveTo(0, -r * 0.6, -r * 0.4, 0); g.closePath();
  }
  g.fill();
  g.strokeStyle = rgba('#000', 0.3); g.lineWidth = 2.5; g.stroke();
  g.save(); g.clip();
  strands(g, col, (u) => [-r * 0.8 + u * r * 1.4, -r * 1.05 + Math.abs(u - 0.4) * r * 0.3, r * 0.35, r * 0.5], 34, hashStr(st));
  // sheen
  g.strokeStyle = rgba('#ffffff', 0.22); g.lineWidth = r * 0.08;
  g.beginPath(); g.arc(-r * 0.05, -r * 0.2, r * 0.82, -2.3, -1.4); g.stroke();
  g.restore();
  if (s.headband) { g.strokeStyle = s.headband; g.lineWidth = r * 0.14; g.beginPath(); g.arc(0, -r * 0.05, r * 0.98, -2.9, -0.5); g.stroke(); }
}
function drawFacialHair(g, s, r, talk) {
  const col = s.beardColor || s.hairColor || '#3a2a1a';
  const b = s.beard;
  if (!b || b === 'none' || b === 'stubble') { if (s.mustache) mustache(); return; }
  g.save();
  g.fillStyle = hairFill(g, col, 0, r * 0.2, 0, r * 1.6);
  if (b === 'full' || b === 'viking') {
    const long = b === 'viking' ? 1.9 : 1.25;
    g.beginPath(); g.moveTo(-r * 0.32, r * 0.28);
    g.bezierCurveTo(-r * 0.4, r * 0.9, -r * 0.1, r * long, r * 0.4, r * long);
    g.bezierCurveTo(r * 0.75, r * long * 0.92, r * 0.85, r * 0.7, r * 0.8, r * 0.5);
    g.quadraticCurveTo(r * 0.58, r * (0.68 + talk * 0.1), r * 0.42, r * 0.5); g.quadraticCurveTo(r * 0.2, r * 0.5, -r * 0.1, r * 0.3); g.closePath(); g.fill();
    g.save(); g.clip(); strands(g, col, (u) => [-r * 0.3 + u * r, r * 0.4, (u - 0.5) * 10, r * (long - 0.4)], 40, 21); g.restore();
    if (b === 'viking') {
      for (const bx of [r * 0.15, r * 0.55]) for (let i = 0; i < 4; i++) { g.fillStyle = shade(col, i % 2 ? -0.2 : 0.1); g.beginPath(); g.ellipse(bx, r * (1.5 + i * 0.18), r * 0.1, r * 0.1, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#c9a55a'; g.fillRect(r * 0.08, r * 1.42, r * 0.14, r * 0.06); g.fillRect(r * 0.48, r * 1.42, r * 0.14, r * 0.06);
    }
    // mouth gap
    g.fillStyle = '#3a1010'; g.beginPath(); g.ellipse(r * 0.58, r * 0.62, r * 0.14, r * (0.02 + talk * 0.08), 0, 0, TAU); g.fill();
  } else if (b === 'goatee') {
    g.beginPath(); g.moveTo(r * 0.38, r * 0.7); g.quadraticCurveTo(r * 0.5, r * 1.25, r * 0.66, r * 0.72); g.closePath(); g.fill();
  }
  g.restore();
  mustache();
  function mustache() {
    if (!s.mustache && b !== 'full' && b !== 'viking') return;
    const st = s.mustache || 'plain';
    g.fillStyle = hairFill(g, col, 0, r * 0.4, 0, r * 0.6);
    g.beginPath();
    if (st === 'handlebar') {
      g.moveTo(r * 0.6, r * 0.48); g.bezierCurveTo(r * 0.4, r * 0.4, r * 0.2, r * 0.6, r * 0.05, r * 0.38); g.quadraticCurveTo(r * 0.2, r * 0.68, r * 0.62, r * 0.56);
      g.bezierCurveTo(r * 0.8, r * 0.62, r * 0.95, r * 0.6, r * 1.0, r * 0.4); g.quadraticCurveTo(r * 0.85, r * 0.42, r * 0.6, r * 0.48);
    } else {
      g.moveTo(r * 0.3, r * 0.56); g.quadraticCurveTo(r * 0.55, r * 0.36, r * 0.86, r * 0.44); g.quadraticCurveTo(r * 0.82, r * 0.6, r * 0.62, r * 0.56); g.quadraticCurveTo(r * 0.45, r * 0.62, r * 0.3, r * 0.56);
    }
    g.fill();
  }
}
function drawHat(g, s, r, t) {
  const h = s.hat;
  if (!h || h === 'none') return;
  const c = s.hatColor || '#333';
  g.save();
  const fillG = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, shade(c, 0.2)); gr.addColorStop(1, shade(c, -0.35)); return gr; };
  if (h === 'cap') {
    g.fillStyle = fillG(0, -r * 1.2, 0, -r * 0.4);
    g.beginPath(); g.moveTo(-r * 0.95, -r * 0.25); g.bezierCurveTo(-r * 1.0, -r * 1.25, r * 0.8, -r * 1.25, r * 0.85, -r * 0.45); g.lineTo(-r * 0.95, -r * 0.25); g.fill();
    g.fillStyle = shade(c, -0.25); g.beginPath(); g.moveTo(r * 0.6, -r * 0.5); g.quadraticCurveTo(r * 1.3, -r * 0.62, r * 1.45, -r * 0.38); g.quadraticCurveTo(r * 1.0, -r * 0.3, r * 0.6, -r * 0.38); g.closePath(); g.fill();
    if (s.hatLogo) { g.fillStyle = s.hatLogo; g.beginPath(); g.arc(r * 0.25, -r * 0.82, r * 0.15, 0, TAU); g.fill(); }
  } else if (h === 'tophat') {
    g.fillStyle = shade(c, -0.2); g.beginPath(); g.ellipse(0, -r * 0.72, r * 1.25, r * 0.2, -0.08, 0, TAU); g.fill();
    g.fillStyle = fillG(-r, 0, r, 0); rrectPath(g, -r * 0.72, -r * 2.0, r * 1.4, r * 1.3, r * 0.1); g.fill();
    g.fillStyle = s.hatBand || '#8a1c1c'; g.fillRect(-r * 0.72, -r * 0.98, r * 1.4, r * 0.22);
    g.fillStyle = rgba('#fff', 0.12); g.fillRect(-r * 0.4, -r * 1.95, r * 0.18, r * 1.2);
  } else if (h === 'cowboy') {
    g.fillStyle = fillG(0, -r * 1.6, 0, -r * 0.5);
    g.beginPath(); g.moveTo(-r * 1.6, -r * 0.55); g.quadraticCurveTo(-r * 1.3, -r * 0.85, -r * 0.7, -r * 0.8); g.bezierCurveTo(-r * 0.8, -r * 1.7, r * 0.7, -r * 1.7, r * 0.75, -r * 0.82);
    g.quadraticCurveTo(r * 1.4, -r * 0.88, r * 1.7, -r * 0.6); g.quadraticCurveTo(0, -r * 0.45, -r * 1.6, -r * 0.55); g.fill();
    g.fillStyle = s.hatBand || '#3a2210'; g.fillRect(-r * 0.72, -r * 0.98, r * 1.46, r * 0.14);
  } else if (h === 'viking') {
    g.fillStyle = '#ece2c6';
    for (const sx of [-1, 1]) {
      g.beginPath(); g.moveTo(sx * r * 0.55, -r * 0.75); g.bezierCurveTo(sx * r * 1.4, -r * 0.9, sx * r * 1.5, -r * 1.6, sx * r * 1.25, -r * 2.0); g.bezierCurveTo(sx * r * 1.15, -r * 1.5, sx * r * 0.9, -r * 1.1, sx * r * 0.5, -r * 1.05); g.fill();
      g.strokeStyle = rgba('#7a6a50', 0.6); g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(sx * r * (0.75 + i * 0.12), -r * (0.95 + i * 0.22), r * 0.14, 0, Math.PI); g.stroke(); }
    }
    const hg = g.createRadialGradient(r * 0.2, -r * 1.0, 4, 0, -r * 0.6, r * 1.1); hg.addColorStop(0, '#e8eef2'); hg.addColorStop(0.5, '#8d98a3'); hg.addColorStop(1, '#3c444c');
    g.fillStyle = hg; g.beginPath(); g.moveTo(-r * 0.98, -r * 0.3); g.bezierCurveTo(-r * 1.0, -r * 1.35, r * 0.95, -r * 1.35, r * 0.92, -r * 0.35); g.closePath(); g.fill();
    g.fillStyle = '#8a6a3a'; g.fillRect(-r * 0.99, -r * 0.42, r * 1.92, r * 0.16);
    g.fillStyle = '#5a646e'; g.fillRect(r * 0.12, -r * 1.2, r * 0.1, r * 0.95);
    g.fillStyle = '#d8b15a'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(-r * 0.85 + i * r * 0.28, -r * 0.34, 4, 0, TAU); g.fill(); }
  } else if (h === 'beret') {
    g.fillStyle = fillG(0, -r * 1.3, 0, -r * 0.6); g.beginPath(); g.ellipse(-r * 0.1, -r * 0.85, r * 1.05, r * 0.38, -0.18, 0, TAU); g.fill();
    g.fillStyle = shade(c, -0.3); g.fillRect(-r * 0.05, -r * 1.3, 6, 16);
  } else if (h === 'beanie') {
    g.fillStyle = fillG(0, -r * 1.3, 0, -r * 0.4); g.beginPath(); g.moveTo(-r * 0.98, -r * 0.3); g.bezierCurveTo(-r * 1.05, -r * 1.4, r * 0.95, -r * 1.4, r * 0.9, -r * 0.4); g.closePath(); g.fill();
    g.fillStyle = shade(c, -0.15); g.fillRect(-r * 1.0, -r * 0.5, r * 1.92, r * 0.24);
    g.strokeStyle = rgba('#000', 0.2); g.lineWidth = 2; for (let x = -r * 0.9; x < r * 0.9; x += 12) { g.beginPath(); g.moveTo(x, -r * 0.5); g.lineTo(x, -r * 0.27); g.stroke(); }
    g.fillStyle = s.hatBand || '#eee'; g.beginPath(); g.arc(-r * 0.05, -r * 1.3, r * 0.2, 0, TAU); g.fill();
  } else if (h === 'feather' || h === 'ranger') {
    g.fillStyle = fillG(0, -r * 1.5, 0, -r * 0.5);
    g.beginPath(); g.moveTo(-r * 1.25, -r * 0.5); g.quadraticCurveTo(-r * 0.6, -r * 1.65, r * 0.5, -r * 1.25); g.quadraticCurveTo(r * 1.4, -r * 1.0, r * 1.6, -r * 0.45); g.quadraticCurveTo(r * 0.2, -r * 0.65, -r * 1.25, -r * 0.5); g.fill();
    g.save(); g.translate(-r * 0.3, -r * 1.2); g.rotate(-0.9 + Math.sin(t * 2) * 0.05);
    g.fillStyle = s.feather || '#c83a2a'; g.beginPath(); g.ellipse(0, -r * 0.6, r * 0.16, r * 0.75, 0, 0, TAU); g.fill();
    g.strokeStyle = shade(s.feather || '#c83a2a', -0.4); g.lineWidth = 2; g.beginPath(); g.moveTo(0, r * 0.1); g.lineTo(0, -r * 1.3); g.stroke();
    for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(0, -r * 0.1 - i * r * 0.14); g.lineTo(r * 0.14, -r * 0.2 - i * r * 0.14); g.moveTo(0, -r * 0.1 - i * r * 0.14); g.lineTo(-r * 0.14, -r * 0.2 - i * r * 0.14); g.stroke(); }
    g.restore();
  } else if (h === 'crown') {
    g.fillStyle = fillG(0, -r * 1.6, 0, -r * 0.8);
    g.beginPath(); g.moveTo(-r * 0.75, -r * 0.8); g.lineTo(-r * 0.85, -r * 1.5); g.lineTo(-r * 0.45, -r * 1.15); g.lineTo(-r * 0.05, -r * 1.6); g.lineTo(r * 0.35, -r * 1.15); g.lineTo(r * 0.75, -r * 1.5); g.lineTo(r * 0.7, -r * 0.8); g.closePath(); g.fill();
    ['#d22', '#2a6ad2', '#2ad26a'].forEach((cc, i) => { g.fillStyle = cc; g.beginPath(); g.arc(-r * 0.45 + i * r * 0.42, -r * 0.95, r * 0.08, 0, TAU); g.fill(); });
  } else if (h === 'bandana') {
    g.fillStyle = fillG(0, -r * 1.1, 0, -r * 0.4); g.beginPath(); g.moveTo(-r * 0.98, -r * 0.2); g.bezierCurveTo(-r * 1.0, -r * 1.2, r * 0.9, -r * 1.2, r * 0.88, -r * 0.5); g.quadraticCurveTo(0, -r * 0.62, -r * 0.98, -r * 0.2); g.fill();
    g.fillStyle = rgba('#fff', 0.7); for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(-r * 0.6 + i * r * 0.27, -r * 0.8 + (i % 2) * 14, 4, 0, TAU); g.fill(); }
    g.fillStyle = c; g.beginPath(); g.moveTo(-r * 0.95, -r * 0.4); g.lineTo(-r * 1.4, -r * 0.1 + Math.sin(t * 3) * 6); g.lineTo(-r * 1.2, r * 0.1); g.closePath(); g.fill();
  } else if (h === 'hood') {
    g.fillStyle = fillG(-r, 0, r, 0); g.beginPath(); g.moveTo(r * 0.75, -r * 0.6); g.bezierCurveTo(r * 0.5, -r * 1.5, -r * 1.5, -r * 1.4, -r * 1.3, r * 0.4); g.lineTo(-r * 0.9, r * 1.4); g.lineTo(-r * 0.5, r * 0.6); g.bezierCurveTo(-r * 0.7, -r * 0.4, -r * 0.2, -r * 0.9, r * 0.75, -r * 0.6); g.fill();
  }
  g.restore();
}

// Draw a portrait (head and shoulders) into a rectangle.
export function drawPortrait(g, actor, x, y, w, h, bg) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (bg) { const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); g.fillStyle = gr; g.fillRect(x, y, w, h); }
  const sc = h / 480;
  const save = { x: actor.x, y: actor.y, scale: actor.scale, facing: actor.facing, item: actor.item, itemB: actor.itemB };
  actor.x = x + w * 0.42; actor.y = y + h * 1.95; actor.scale = sc * 1.0; actor.item = 'none'; actor.itemB = 'none';
  actor.draw(g, { noShadow: true });
  Object.assign(actor, save);
  g.restore();
}
