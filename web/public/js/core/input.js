// Unified input: keyboard (rebindable actions), mouse, touch and gamepad.
import { t } from './i18n.js';
import { settings } from './store.js';

const down = new Set();          // physical key codes held
const pressedQ = new Set();      // actions pressed this frame
const releasedQ = new Set();
const listeners = new Set();
export const pointer = { x: 0, y: 0, down: false, moved: false, type: 'mouse', dx: 0, dy: 0, inside: false };
export const pad = { connected: false, axes: [0, 0], buttons: {}, prev: {} };
let lastActivity = performance.now();
let capture = null; // key-capture callback for rebinding

export const activity = () => lastActivity;
export function touchActivity() { lastActivity = performance.now(); }

function actionsFor(code) {
  const out = [];
  for (const [act, codes] of Object.entries(settings.keys)) if (codes.includes(code)) out.push(act);
  return out;
}
export function held(action) {
  const codes = settings.keys[action] || [];
  for (const c of codes) if (down.has(c)) return true;
  if (pad.connected) {
    const b = pad.buttons;
    if (action === 'throw' && (b[0] || b[7])) return true;
    if (action === 'fine' && (b[4] || b[6])) return true;
    if (action === 'up' && (b[12] || pad.axes[1] < -0.5)) return true;
    if (action === 'down' && (b[13] || pad.axes[1] > 0.5)) return true;
    if (action === 'left' && (b[14] || pad.axes[0] < -0.5)) return true;
    if (action === 'right' && (b[15] || pad.axes[0] > 0.5)) return true;
  }
  return false;
}
export const pressed = (a) => pressedQ.has(a);
export const released = (a) => releasedQ.has(a);
export function onAction(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(a, isDown, ev) { for (const l of [...listeners]) l(a, isDown, ev); }

export function captureNextKey(cb) { capture = cb; }

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

window.addEventListener('keydown', (e) => {
  lastActivity = performance.now();
  if (capture) { e.preventDefault(); const c = capture; capture = null; c(e.code); return; }
  if (isTyping(e)) return;
  const acts = actionsFor(e.code);
  if (acts.length && !['Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'Tab' && acts.length) e.preventDefault();
  if (down.has(e.code)) return; // auto-repeat
  down.add(e.code);
  for (const a of acts) { pressedQ.add(a); emit(a, true, e); }
  emit('any', true, e);
});
window.addEventListener('keyup', (e) => {
  down.delete(e.code);
  if (isTyping(e)) return;
  for (const a of actionsFor(e.code)) { releasedQ.add(a); emit(a, false, e); }
});
window.addEventListener('blur', () => { for (const c of down) for (const a of actionsFor(c)) releasedQ.add(a); down.clear(); });

export function bindPointer(el) {
  const pos = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  el.addEventListener('pointerdown', (e) => {
    lastActivity = performance.now();
    pointer.type = e.pointerType; [pointer.x, pointer.y] = pos(e);
    pointer.down = true; pointer.dx = pointer.dy = 0;
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    emit('pointer', true, e); emit('any', true, e);
  });
  el.addEventListener('pointermove', (e) => {
    const [x, y] = pos(e);
    if (pointer.down) { pointer.dx += x - pointer.x; pointer.dy += y - pointer.y; }
    pointer.x = x; pointer.y = y; pointer.moved = true; pointer.type = e.pointerType; pointer.inside = true;
    if (e.pointerType === 'mouse') lastActivity = performance.now();
  });
  const up = (e) => { if (!pointer.down) return; pointer.down = false; emit('pointer', false, e); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', () => { pointer.inside = false; });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Called once per frame before the game update.
export function pollInput() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (const p of pads) if (p && p.connected) { gp = p; break; }
  pad.connected = !!gp;
  if (!gp) return;
  pad.prev = pad.buttons; pad.buttons = {};
  gp.buttons.forEach((b, i) => { pad.buttons[i] = b.pressed || b.value > 0.5; });
  pad.axes = [gp.axes[0] || 0, gp.axes[1] || 0, gp.axes[2] || 0, gp.axes[3] || 0];
  const edge = (i) => pad.buttons[i] && !pad.prev[i];
  const fall = (i) => !pad.buttons[i] && pad.prev[i];
  const map = [[0, 'throw'], [7, 'throw'], [2, 'special'], [9, 'pause'], [1, 'pause'], [3, 'skip'], [5, 'view'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];
  let any = false;
  for (const [i, a] of map) {
    if (edge(i)) { pressedQ.add(a); emit(a, true, null); any = true; }
    if (fall(i)) { releasedQ.add(a); emit(a, false, null); }
  }
  if (any || Math.abs(pad.axes[0]) > 0.3 || Math.abs(pad.axes[1]) > 0.3) lastActivity = performance.now();
  if (any) emit('any', true, null);
}
export function endFrame() { pressedQ.clear(); releasedQ.clear(); pointer.dx = pointer.dy = 0; pointer.moved = false; }

export function keyLabel(code) {
  if (!code) return '—';
  return t(code.replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', '').replace('Left', ' L').replace('Right', ' R')
    .replace(/^ L$/, 'Left').replace(/^ R$/, 'Right').replace('Escape', 'Esc'));
}
export const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
