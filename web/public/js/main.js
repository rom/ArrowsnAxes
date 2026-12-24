// ArrowsnAxes client entry: render loop, scenes, campaign flow, demo mode
// and the arcade launcher bridge.
import { t, setLang, setFallbackLang } from './core/i18n.js';
import { clamp, R as RND, rng } from './core/util.js';
import { settings, progress, saveProgress, server, loadServerConfig, diffById, newRun, xpForRank, THEMES } from './core/store.js';
import { pollInput, endFrame, bindPointer, onAction, activity, touchActivity, pressed } from './core/input.js';
import { initAudio, playMusic, stopMusic, sfx, musicStyleForVenue, applyVolumes } from './core/audio.js';
import { Actor } from './art/character.js';
import { CAST, OPPONENT_POOL, playerSpec } from './art/cast.js';
import { VENUES, venueStatic, venueAnimated } from './art/venues.js';
import { drawDartboard, drawAxeTarget, drawArcheryTarget, drawLogTarget, drawProjectile } from './art/props.js';
import { LEVELS, getLevel, BOSS_INTROS } from './game/levels.js';
import { Match } from './game/match.js';
import { Cutscene } from './game/cinematic.js';
import * as UI from './ui/ui.js';

const canvas = document.getElementById('game');
const g = canvas.getContext('2d', { alpha: false });
export const framed = (() => { try { return window.parent !== window; } catch { return true; } })() || new URLSearchParams(location.search).has('arcade');

export const app = {
  scene: 'splash', match: null, cut: null, menu: null, paused: false, demo: false, demoQueue: [],
  cw: 0, ch: 0, dpr: 1,
  start, playLevel, startDemo, stopDemo, freePlay, quitToMenu, exitToArcade, submitScore, fetchScores, applyTheme, setPaused, newCampaign, continueCampaign,
};

// ------------------------------------------------------------------ canvas sizing
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, settings.quality === 'low' ? 1 : 2.5);
  let w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  const max = settings.quality === 'low' ? 1920 : 3840;
  const k = Math.min(1, max / Math.max(w, h));
  w = Math.round(w * k); h = Math.round(h * k);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  app.cw = w; app.ch = h; app.dpr = w / innerWidth;
  document.documentElement.style.setProperty('--vh', `${innerHeight / 100}px`);
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));

// ------------------------------------------------------------------ menu backdrop
class MenuScene {
  constructor() {
    this.t = 0; this.venues = ['pub', 'tivoli', 'barn', 'club', 'range', 'park']; this.vi = Math.floor(RND() * 6); this.vt = 0;
    this.mk();
  }
  mk() {
    const r = rng(Date.now());
    const ids = OPPONENT_POOL.slice().sort(() => r() - 0.5);
    this.a = new Actor(playerSpec(settings.look, settings.playerName)); this.a.setBase('dart_aim'); this.a.item = 'dart';
    this.b = new Actor(CAST[ids[0]]); this.b.setBase('hips');
    this.c = new Actor(CAST[['bjorn', 'lame', 'ingrid', 'marshal'][Math.floor(r() * 4)]]); this.c.setBase('idle');
    this.throwT = 2;
  }
  update(dt) {
    this.t += dt; this.vt += dt;
    if (this.vt > 10) { this.vt = 0; this.vi = (this.vi + 1) % this.venues.length; if (this.vi % 2 === 0) this.mk(); }
    for (const a of [this.a, this.b, this.c]) a.update(dt);
    this.throwT -= dt;
    if (this.throwT < 0) {
      this.throwT = 3 + RND() * 3;
      const k = ['dart', 'knife', 'axe', 'ball'][Math.floor(RND() * 4)];
      this.a.item = k; this.a.setBase(`${k}_aim`);
      this.a.play([[`${k}_wind`, 0.35], [`${k}_release`, 0.1, undefined, () => { this.a.item = 'none'; }], [`${k}_follow`, 0.3], ['cheer', 0.5], ['cheer', 0.8], [`${k}_aim`, 0.4, undefined, () => { this.a.item = k; }]]);
      this.b.play([['clap', 0.3], ['clap', 0.15], ['clap', 0.15], ['hips', 0.4]]);
    }
  }
  draw(g, cw, ch) {
    const portrait = ch > cw;
    const L = { view: '3d', tx: cw / 2, ty: ch * 0.36, R: Math.min(cw * 0.14, ch * 0.2), floorY: ch * 0.63, wind: 0.6 };
    const v = this.venues[this.vi];
    g.drawImage(venueStatic(v, cw, ch, L), 0, 0);
    venueAnimated(v, g, cw, ch, this.t, L, settings.quality !== 'low');
    if (v === 'pub' || v === 'club') drawDartboard(g, L.tx, L.ty, L.R, {});
    else if (v === 'barn') drawAxeTarget(g, L.tx, L.ty, L.R, {});
    else if (v === 'range') drawArcheryTarget(g, L.tx, L.ty, L.R * 0.8, {});
    else drawLogTarget(g, L.tx, L.ty, L.R, {});
    const sc = (portrait ? cw * 0.5 : ch * 0.55) / 1000;
    this.a.x = cw * (portrait ? 0.18 : 0.14); this.a.y = ch; this.a.scale = sc; this.a.facing = 1;
    this.b.x = cw * (portrait ? 0.84 : 0.88); this.b.y = ch; this.b.scale = sc * 0.95; this.b.facing = -1;
    this.c.x = cw * (portrait ? 0.62 : 0.74); this.c.y = ch * 0.985; this.c.scale = sc * 0.88; this.c.facing = -1;
    this.c.draw(g); this.b.draw(g); this.a.draw(g);
    const fade = Math.min(1, this.vt * 2, (10 - this.vt) * 2);
    if (fade < 1) { g.fillStyle = `rgba(0,0,0,${1 - fade})`; g.fillRect(0, 0, cw, ch); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, cw, ch);
    void drawProjectile;
  }
}

// ------------------------------------------------------------------ main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  pollInput();
  try { tick(dt); } catch (e) { console.error(e); }
  endFrame();
  requestAnimationFrame(frame);
}
function tick(dt) {
  const { cw, ch } = app;
  if (app.scene === 'match' && app.match) {
    if (!app.paused) {
      if (pressed('pause') && !app.demo && !app.justResumed) { setPaused(true); }
      else app.match.update(dt);
    }
    app.match.draw(g, cw, ch, app.dpr);
    app.justResumed = false;
  } else if (app.scene === 'cutscene' && app.cut) {
    app.cut.update(dt); app.cut.draw(g, cw, ch);
  } else {
    if (!app.menu) app.menu = new MenuScene();
    app.menu.update(dt); app.menu.draw(g, cw, ch);
    // attract mode
    if (app.scene === 'menu' && server.attractTimeout > 0 && UI.current() === 'title' && performance.now() - activity() > server.attractTimeout * 1000) startDemo();
  }
  if (app.demo) {
    g.save(); g.font = `800 ${Math.min(cw, ch) * 0.03}px system-ui`; g.fillStyle = `rgba(255,210,60,${0.6 + 0.4 * Math.sin(performance.now() / 300)})`; g.textAlign = 'right';
    g.fillText(t('DEMO · press any key'), cw - 20 * app.dpr, ch - 24 * app.dpr); g.restore();
  }
}

// ------------------------------------------------------------------ flows
function start() {
  initAudio(); applyVolumes();
  app.scene = 'menu';
  playMusic('title', 1);
  if (server.demo) startDemo();
  else UI.show('title');
}
function setPaused(p) {
  app.paused = p;
  if (p) { UI.show('pause'); sfx('click'); } else { UI.hide(); app.justResumed = true; }
}
function newCampaign(difficulty) {
  progress.run = newRun(difficulty || settings.difficulty);
  const sl = clamp(server.startLevel || 1, 1, 40);
  progress.run.unlocked = Math.max(1, sl); progress.run.level = sl;
  saveProgress();
  if (!progress.seenIntro) { progress.seenIntro = true; saveProgress(); return storyIntro(() => UI.show('map')); }
  UI.show('map');
}
function continueCampaign() { if (!progress.run) return newCampaign(); UI.show('map'); }

function storyIntro(done) {
  const p = playerSpec(settings.look, settings.playerName);
  app.scene = 'cutscene'; UI.hide();
  playMusic('title', 7);
  app.cut = new Cutscene({
    venue: 'pub', prop: 'dartboard', kind: 'story', title: t('ARROWS \'N AXES'), kicker: t('A THROWING TALE'), subtitle: t('Forty challenges. Four bosses. One champion.'),
    cast: [{ spec: p, side: 'l', speaker: 'YOU' }, { spec: CAST.tom, side: 'r', enter: true }],
    lines: [
      { text: '*A rainy night at The Rusty Anchor. The darts thud, the fire crackles, and an old poster flutters on the wall: THE GRAND THROWING CHAMPIONSHIP.*' },
      { who: 'OLD', text: 'Ye fancy yourself a thrower, eh? Darts, axes, knives, arrows, balls... the Championship wants ALL of it.' },
      { who: 'OLD', text: 'Forty challenges stand between you and the Grand Marshal von Bullseye. Never lost a match, that one.' },
      { who: 'YOU', text: 'Then it\'s time somebody beat him.', pose: 'fist' },
      { who: 'OLD', text: 'Ha! Every win makes you stronger, steadier and wiser. Lose too often and it\'s back to the pub quiz for you.' },
      { who: 'OLD', text: 'Beware the Barnstormer, Madame Lamé and Ingrid Ironeye. Now: step up to the oche!', pose: 'point' },
    ].map((L) => ({ ...L, text: t(L.text) })),
    onDone: () => { app.cut = null; app.scene = 'menu'; playMusic('title', 1); done(); },
  });
}

function playLevel(n, opts = {}) {
  const level = opts.level || getLevel(n);
  UI.hide();
  const go = () => beginMatch(level, opts);
  if (level.boss && !opts.skipIntro && (!app.demo || RND() < 0.5)) {
    const opp = CAST[level.opp], intro = BOSS_INTROS[level.opp];
    app.scene = 'cutscene';
    playMusic(level.boss === 'mega' ? 'mega' : 'boss', level.n * 3 + 1);
    const prop = { axes: 'axe', knives: 'wheel', archery: 'archery', darts: 'dartboard' }[level.discipline] || 'dartboard';
    app.cut = new Cutscene({
      venue: level.venue, prop, kind: 'boss', title: t(intro.title), kicker: level.boss === 'mega' ? t('MEGABOSS · LEVEL 40') : t('BOSS · LEVEL {n}', { n: level.n }), subtitle: opp.name, auto: app.demo,
      cast: [{ spec: opts.playerSpec || playerSpec(settings.look, settings.playerName), side: 'l', speaker: 'YOU', pose: 'idle' }, { spec: opp, side: 'r', enter: true, pose: 'hips' }],
      lines: intro.lines.map((ln) => { const m = ln.match(/^([A-ZÅØÉÆ. ]+): (.*)$/); return m ? { who: m[1].trim().split(' ')[0] === 'THE' ? 'GRAND' : m[1].trim().split(' ')[0], text: t(m[2]), pose: /!/.test(m[2]) ? 'point' : null } : { text: t(ln.replace(/^\*|\*$/g, '')), fx: /Trumpets|burst|drumroll/i.test(ln) ? 'flash' : null }; }),
      onDone: () => { app.cut = null; go(); },
    });
    // speaker names: bosses' first word
    app.cut.actors[1].speaker = { bjorn: 'BJØRN', lame: 'MADAME', ingrid: 'INGRID', marshal: 'GRAND' }[level.opp] || app.cut.actors[1].speaker;
    return;
  }
  go();
}
function beginMatch(level, opts) {
  const run = progress.run;
  app.scene = 'match'; app.paused = false;
  playMusic(musicStyleForVenue(level.venue, level.boss), level.n * 13 + (opts.free ? 5 : 0));
  app.match = new Match({
    level, demo: app.demo, difficulty: opts.difficulty || run?.difficulty || settings.difficulty,
    stats: opts.free || app.demo ? { stamina: 40, strength: 40 } : { stamina: run.stamina, strength: run.strength },
    playerSpec: opts.playerSpec,
    onHud: (h) => UI.hud(h),
    onEnd: (res) => onMatchEnd(level, res, opts),
  });
  UI.showHud(true);
}
function onMatchEnd(level, res, opts) {
  UI.showHud(false);
  progress.stats.matches++; saveProgress();
  if (app.demo) return demoNext();
  if (opts.free) { UI.show('freeResult', { level, res }); playMusic('calm', 3); return; }
  const run = progress.run, d = diffById(run.difficulty);
  const gains = { xp: 0, stamina: 0, strength: 0, score: 0, rankUp: false, life: 0 };
  const perf = Math.max(0, Math.round(res.perf[0]));
  gains.score = Math.round((Math.min(perf, 1200) + (res.win ? 500 + level.n * 100 : 0)) * d.mult);
  run.score += gains.score;
  if (res.win) {
    const boss = !!level.boss;
    gains.xp = Math.round((100 + level.n * 25) * (boss ? 2 : 1) * d.mult);
    gains.stamina = boss ? 5 : 2; gains.strength = boss ? 5 : 2;
    run.xp += gains.xp; run.stamina = Math.min(100, run.stamina + gains.stamina); run.strength = Math.min(100, run.strength + gains.strength);
    while (run.xp >= xpForRank(run.rank)) { run.rank++; gains.rankUp = true; }
    if (boss) { run.lives++; gains.life = 1; }
    run.wins++;
    run.best[level.n] = Math.max(run.best[level.n] || 0, perf);
    if (level.n >= run.unlocked) run.unlocked = Math.min(40, level.n + 1);
    run.level = Math.min(40, level.n + 1);
  } else {
    run.losses++;
    if (!res.draw) { run.lives--; gains.life = -1; }
  }
  saveProgress();
  playMusic('calm', level.n);
  if (res.win && level.n === 40) return ending(() => UI.show('nameEntry', { reason: 'champion', run }));
  if (run.lives <= 0) { sfx('defeat'); return UI.show('nameEntry', { reason: 'gameover', run, level }); }
  UI.show('result', { level, res, gains, run });
}
function ending(done) {
  const p = playerSpec(settings.look, settings.playerName);
  app.scene = 'cutscene'; UI.hide();
  playMusic('park', 40);
  app.cut = new Cutscene({
    venue: 'arena', prop: null, kind: 'ending', title: t('CHAMPION!'), kicker: t('THE GRAND CHAMPIONSHIP'), subtitle: `${settings.playerName || t('You')} · ${t('Master of every throw')}`,
    cast: [{ spec: p, side: 'l', speaker: 'YOU', pose: 'cheer' }, { spec: CAST.marshal, side: 'r', pose: 'sad' }],
    lines: [
      { text: '*The arena explodes. Confetti rains from the rafters. Somewhere, Old Tom spills his pint in joy.*', fx: 'cheer' },
      { who: 'GRAND', text: 'Impossible... beaten. By a pub thrower. I... I salute you, champion.', pose: 'clap' },
      { who: 'YOU', text: 'Darts, axes, knives, arrows and balls. Same game: aim true and keep breathing.', pose: 'cheer' },
      { who: 'GRAND', text: 'The crown is yours. Wear it well... and I demand a rematch next season!', fx: 'fanfare' },
      { text: '*THE END · Thank you for playing ArrowsnAxes. Your name goes up on the Top 10 board.*' },
    ].map((L) => ({ ...L, text: t(L.text) })),
    onDone: () => { app.cut = null; app.scene = 'menu'; playMusic('title', 1); done(); },
  });
}
function freePlay(level, difficulty) { playLevel(level.n, { level, free: true, difficulty, skipIntro: true }); }
function quitToMenu() {
  app.match = null; app.cut = null; app.paused = false; app.scene = 'menu'; UI.showHud(false);
  if (app.demo) stopDemo(); else { playMusic('title', 1); UI.show(progress.run ? 'map' : 'title'); }
}

// ------------------------------------------------------------------ demo / attract
function startDemo() {
  if (app.demo) return;
  initAudio();
  app.demo = true; UI.hide(); UI.showHud(false);
  app.demoQueue = [1, 3, 5, 10, 7, 13, 6, 17, 11, 20, 2, 16, 24, 30, 15, 22, 34, 40].map((n) => getLevel(n));
  app.demoQueue.sort(() => RND() - 0.5);
  demoNext();
}
function demoNext() {
  if (!app.demo) return;
  const lv = app.demoQueue.shift() || getLevel(1 + Math.floor(RND() * 40));
  app.demoQueue.push(lv);
  const spec = CAST[OPPONENT_POOL.filter((x) => x !== lv.opp)[Math.floor(RND() * 15)]];
  settings.view = ['3d', '3d', 'fpv', '2d'][Math.floor(RND() * 4)];
  playLevel(lv.n, { level: lv, playerSpec: { ...spec, id: 'demo' }, difficulty: 'normal' });
  if (app.match) app.match.names[0] = spec.name;
}
function stopDemo() {
  app.demo = false; app.match = null; app.cut = null; app.scene = 'menu'; UI.showHud(false);
  settings.view = UI.savedView ?? settings.view;
  playMusic('title', 1); UI.show('title'); touchActivity();
}
onAction((a, down) => {
  if (!down || !app.demo) return;
  if (a === 'any' || a === 'pointer') setTimeout(() => { if (app.demo) stopDemo(); }, 0);
});

// ------------------------------------------------------------------ scores & arcade
async function fetchScores(difficulty = 'all') {
  try {
    const r = await fetch(`api/scores?difficulty=${encodeURIComponent(difficulty)}&limit=${server.maxScores || 10}`, { cache: 'no-store' });
    if (r.ok) return (await r.json()).entries || [];
  } catch { /* offline */ }
  const local = JSON.parse(localStorage.getItem('arrowsnaxes.localscores') || '[]');
  return local.filter((e) => difficulty === 'all' || e.difficulty === difficulty).sort((a, b) => b.score - a.score).slice(0, 10);
}
async function submitScore(name, run, discipline) {
  const body = { name: name.slice(0, 16), score: Math.max(0, Math.round(run.score)), level: clamp(run.level, 1, 40), difficulty: run.difficulty, discipline: discipline || 'mixed' };
  const local = JSON.parse(localStorage.getItem('arrowsnaxes.localscores') || '[]');
  local.push({ ...body, date: new Date().toISOString() }); localStorage.setItem('arrowsnaxes.localscores', JSON.stringify(local.sort((a, b) => b.score - a.score).slice(0, 50)));
  try {
    const r = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return await r.json();
    return { accepted: false, error: r.status === 429 ? t('Too many submissions, try again in a minute.') : t('Server said {n}', { n: r.status }) };
  } catch { return { accepted: false, error: t('Offline: saved locally') }; }
}
function exitToArcade() {
  stopMusic(0.2);
  try { window.parent.postMessage({ source: 'arcade-bridge', type: 'exit', game: 'arrowsnaxes' }, '*'); } catch { /* not framed */ }
  if (!framed) UI.toast(t('Not running inside the arcade launcher'));
}
function applyTheme() {
  const th = THEMES[settings.theme] || THEMES.oak, r = document.documentElement.style;
  for (const [k, v] of Object.entries(th)) if (k !== 'name') r.setProperty(`--${k}`, v);
  document.documentElement.classList.toggle('reduced-motion', !!settings.reducedMotion);
}

// ------------------------------------------------------------------ boot
async function boot() {
  resize(); bindPointer(canvas);
  await loadServerConfig();
  setFallbackLang(server.language);
  setLang(settings.lang);
  applyTheme();
  document.title = server.title || 'ArrowsnAxes';
  UI.init(app, { framed });
  if (framed) document.documentElement.classList.add('framed');
  requestAnimationFrame(frame);
  if (new URLSearchParams(location.search).has('debug')) window.__aa = { app, UI, settings, progress, LEVELS, getLevel, CAST, setLang };
  UI.show('splash');
  // In the arcade (or demo flag) there is no need to wait for a click for visuals, but audio needs a gesture.
  if (server.demo) { app.scene = 'menu'; startDemo(); }
  window.addEventListener('visibilitychange', () => { if (document.hidden && app.scene === 'match' && !app.paused && !app.demo) setPaused(true); });
}
boot();
export { LEVELS };
